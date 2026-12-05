import Anthropic from '@anthropic-ai/sdk';
import { chat, costUsd, describeError, type Messages } from '../../lib.js';

// Run: npx tsx --env-file=.env 9-agents-and-workflows/05-agents-tools/index.ts
// An agent: a set of tools and a goal, with no fixed steps. The loop and the three datetime tools are copied
// from 4-tool-use/09-multiple-tools. The same agent gets three of the lesson's tasks, each in a new
// conversation, and the chain of tools Claude picked is printed for each one.
//
// Call order:
//
//   for each task in TASKS, with a new history:
//      addUserMessage(messages, task)
//        │
//        ▼
//      runConversation(messages)                    at most MAX_TURNS requests
//        │
//        └─► each turn:
//               ├─► chat(messages, { tools })
//               ├─► addAssistantMessage(messages, reply.message)
//               ├─► stopReason !== 'tool_use'  →  stop, reply.text is the final answer
//               └─► runTools(reply.message)    every tool_use block, its name added to the chain
//                      └─► runTool(name, input)    routes by name:
//                             ├─ get_current_datetime     ─► getCurrentDatetime(date_format)
//                             ├─ add_duration_to_datetime ─► addDurationToDatetime(datetime, duration, unit)
//                             └─ set_reminder             ─► setReminder(content, timestamp)
//                             an error becomes content "Error: ..." + is_error: true
//                   addUserMessage(messages, toolResults)   all results in one user message
//        │
//        ▼
//      print the tool chain, the final answer, the turns and the cost
//        │
//        ▼
//   print the total cost; on error: describeError(error)

// Tool calls and short answers fit; the final answers here are one or two sentences.
const MAX_TOKENS = 200;
// A limit keeps a misbehaving loop from spending the credit.
const MAX_TURNS = 5;

// Three tasks from the lesson: two tools chained, possibly all three, and one that needs more information.
const TASKS = [
  'What day of the week is it in 11 days?',
  'Set a reminder to go to the gym next Wednesday.',
  'When does my 90-day warranty expire?',
];

function getCurrentDatetime(dateFormat = '%Y-%m-%d %H:%M:%S'): string {
  if (!dateFormat) throw new Error('date_format cannot be empty');

  const now = new Date();
  return dateFormat
    .replaceAll('%Y', String(now.getFullYear()))
    .replaceAll('%m', String(now.getMonth() + 1).padStart(2, '0'))
    .replaceAll('%d', String(now.getDate()).padStart(2, '0'))
    .replaceAll('%H', String(now.getHours()).padStart(2, '0'))
    .replaceAll('%M', String(now.getMinutes()).padStart(2, '0'))
    .replaceAll('%S', String(now.getSeconds()).padStart(2, '0'));
}

const getCurrentDatetimeSchema: Anthropic.Tool = {
  name: 'get_current_datetime',
  description:
    'Returns the current local date and time as a string, formatted with the given format. ' +
    'Use it whenever you need the current date or time, for example to answer "what time is it" ' +
    'or before calculating a date relative to now. ' +
    'You do not know the current time yourself, so call this tool instead of guessing.',
  input_schema: {
    type: 'object',
    properties: {
      date_format: {
        type: 'string',
        description:
          'Format of the returned datetime. Supported codes: %Y (4-digit year), %m (month, 01-12), ' +
          '%d (day, 01-31), %H (hour, 00-23), %M (minute, 00-59), %S (second, 00-59). ' +
          'Any other text is returned as is. Must not be empty.',
        default: '%Y-%m-%d %H:%M:%S',
      },
    },
    required: [],
  },
};

type DurationUnit = 'minutes' | 'hours' | 'days' | 'weeks' | 'months' | 'years';
const DURATION_UNITS = ['minutes', 'hours', 'days', 'weeks', 'months', 'years'];

// Accepts "2050-01-01" or "2050-01-01T09:30:00". The time is read and written as is (no time zone),
// so UTC methods are used for the arithmetic: a daylight saving change cannot shift the result.
function parseDatetime(datetime: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/.test(datetime)) {
    throw new Error(`datetime must look like 2050-01-01 or 2050-01-01T09:30:00, got "${datetime}"`);
  }
  const date = new Date(datetime.includes('T') ? `${datetime}Z` : `${datetime}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`datetime "${datetime}" is not a real date`);
  return date;
}

function formatDatetime(date: Date): string {
  // toISOString gives 2050-06-27T00:00:00.000Z; the first 19 characters drop milliseconds and the Z.
  return date.toISOString().slice(0, 19);
}

// Adds months by hand, because setUTCMonth overflows: Jan 31 + 1 month would become Mar 3.
// The day is capped at the last day of the target month instead (Jan 31 + 1 month = Feb 28).
function addMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  // Day 0 of the next month is the last day of this month.
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

function addDurationToDatetime(datetime: string, duration: number, unit: DurationUnit = 'days'): string {
  if (!Number.isInteger(duration)) throw new Error(`duration must be a whole number, got ${duration}`);
  if (!DURATION_UNITS.includes(unit)) throw new Error(`unit must be one of ${DURATION_UNITS.join(', ')}, got "${unit}"`);

  const start = parseDatetime(datetime);
  const minute = 60 * 1000;

  switch (unit) {
    case 'minutes':
      return formatDatetime(new Date(start.getTime() + duration * minute));
    case 'hours':
      return formatDatetime(new Date(start.getTime() + duration * 60 * minute));
    case 'days':
      return formatDatetime(new Date(start.getTime() + duration * 24 * 60 * minute));
    case 'weeks':
      return formatDatetime(new Date(start.getTime() + duration * 7 * 24 * 60 * minute));
    case 'months':
      return formatDatetime(addMonths(start, duration));
    case 'years':
      return formatDatetime(addMonths(start, duration * 12));
  }
}

const addDurationToDatetimeSchema: Anthropic.Tool = {
  name: 'add_duration_to_datetime',
  description:
    'Adds a duration to a date and time and returns the resulting datetime as YYYY-MM-DDTHH:MM:SS. ' +
    'Use it for any date calculation, such as "in 3 weeks" or "177 days after Jan 1st, 2050", ' +
    'instead of calculating dates yourself. ' +
    'Months and years keep the day of the month, capped at the last day of the target month.',
  input_schema: {
    type: 'object',
    properties: {
      datetime: {
        type: 'string',
        description: 'The starting date, as YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS. For "now", get it from get_current_datetime first.',
      },
      duration: {
        type: 'integer',
        description: 'How many units to add. Use a negative number to go back in time.',
      },
      unit: {
        type: 'string',
        enum: DURATION_UNITS,
        description: 'The unit of the duration.',
        default: 'days',
      },
    },
    required: ['datetime', 'duration'],
  },
};

// The course only prints the reminder. A real app would store it and notify the user later.
function setReminder(content: string, timestamp: string): string {
  if (!content) throw new Error('content cannot be empty');
  const when = formatDatetime(parseDatetime(timestamp));
  console.log(`  >>> Setting the following reminder for ${when}: ${content}`);
  return `Reminder set for ${when}: ${content}`;
}

const setReminderSchema: Anthropic.Tool = {
  name: 'set_reminder',
  description:
    'Sets a reminder that will notify the user at the given date and time. ' +
    'Use it when the user asks to be reminded of something. ' +
    'Calculate the exact timestamp with the other tools first; this tool does no date arithmetic. ' +
    'Returns a confirmation with the reminder text and time.',
  input_schema: {
    type: 'object',
    properties: {
      content: {
        type: 'string',
        description: 'What to remind the user about, for example "Doctor\'s appointment". Must not be empty.',
      },
      timestamp: {
        type: 'string',
        description: 'When to send the reminder, as YYYY-MM-DD or YYYY-MM-DDTHH:MM:SS.',
      },
    },
    required: ['content', 'timestamp'],
  },
};

const TOOLS = [getCurrentDatetimeSchema, addDurationToDatetimeSchema, setReminderSchema];

type MessageContent = string | Anthropic.ContentBlockParam[] | Anthropic.Message;

function toContent(content: MessageContent): string | Anthropic.ContentBlockParam[] {
  if (typeof content === 'string' || Array.isArray(content)) return content;
  return content.content;
}

function addUserMessage(messages: Messages, content: MessageContent): void {
  messages.push({ role: 'user', content: toContent(content) });
}

function addAssistantMessage(messages: Messages, content: MessageContent): void {
  messages.push({ role: 'assistant', content: toContent(content) });
}

// Routes a tool call to its function. A new tool is one more case; the loop does not change.
// An unknown name throws, and runTools sends that error back to Claude.
function runTool(name: string, input: unknown): string {
  switch (name) {
    case 'get_current_datetime': {
      const args = input as { date_format?: string };
      return getCurrentDatetime(args.date_format);
    }
    case 'add_duration_to_datetime': {
      const args = input as { datetime: string; duration: number; unit?: DurationUnit };
      return addDurationToDatetime(args.datetime, args.duration, args.unit);
    }
    case 'set_reminder': {
      const args = input as { content: string; timestamp: string };
      return setReminder(args.content, args.timestamp);
    }
    default:
      throw new Error(`Unknown tool "${name}"`);
  }
}

// One tool_result per tool_use block, matched by id. Every block gets an answer, even when its tool fails.
function runTools(message: Anthropic.Message): Anthropic.ToolResultBlockParam[] {
  const results: Anthropic.ToolResultBlockParam[] = [];

  for (const block of message.content) {
    if (block.type !== 'tool_use') continue;
    console.log(`  tool: ${block.name}(${JSON.stringify(block.input)})`);

    try {
      // JSON.stringify, as json.dumps in the course: a tool may also return an object, and content is a string.
      const output = JSON.stringify(runTool(block.name, block.input));
      console.log(`     -> ${output}`);
      results.push({ type: 'tool_result', tool_use_id: block.id, content: output, is_error: false });
    } catch (error) {
      console.log(`     -> error: ${describeError(error)}`);
      results.push({ type: 'tool_result', tool_use_id: block.id, content: `Error: ${describeError(error)}`, is_error: true });
    }
  }

  return results;
}

type Run = { answer: string; chain: string[]; turns: number; cost: number };

async function runConversation(messages: Messages): Promise<Run> {
  let cost = 0;
  // The names of the tools Claude called, in order: the plan it made, seen from outside.
  const chain: string[] = [];

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const reply = await chat(messages, { maxTokens: MAX_TOKENS, tools: TOOLS });
    cost += costUsd(reply.usage);
    addAssistantMessage(messages, reply.message);
    console.log(`turn ${turn}: stop_reason ${reply.stopReason}`);

    // Anything other than tool_use means Claude is done and this reply is the final answer.
    if (reply.stopReason !== 'tool_use') return { answer: reply.text, chain, turns: turn, cost };

    for (const block of reply.message.content) {
      if (block.type === 'tool_use') chain.push(block.name);
    }
    addUserMessage(messages, runTools(reply.message));
  }

  throw new Error(`No final answer after ${MAX_TURNS} turns`);
}

try {
  let totalCost = 0;

  for (const task of TASKS) {
    console.log(`=== ${task}`);
    // A new history per task: the agent starts each one from the goal alone.
    const messages: Messages = [];
    addUserMessage(messages, task);
    const run = await runConversation(messages);
    totalCost += run.cost;

    const chain = run.chain.length > 0 ? run.chain.join(' -> ') : 'no tools';
    console.log(`chain: ${chain}`);
    console.log(`answer: ${run.answer}`);
    console.log(`${run.turns} turns, cost $${run.cost.toFixed(6)}\n`);
  }

  console.log(`total cost: $${totalCost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
