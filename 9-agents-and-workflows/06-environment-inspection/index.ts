import Anthropic from '@anthropic-ai/sdk';
import { chat, costUsd, describeError, type Messages } from '../../lib.js';

// Run: npx tsx --env-file=.env 9-agents-and-workflows/06-environment-inspection/index.ts
// Environment inspection on the agent of 05-agents-tools, where the gym reminder landed on a Friday because
// no tool showed the day of the week. Here every tool result ends with the weekday, so the agent can see
// what its actions produced, and the system prompt tells it to check each result against the request
// before setting the reminder and after.
//
// Call order:
//
//   addUserMessage(messages, TASK)
//        │
//        ▼
//   runConversation(messages)                       at most MAX_TURNS requests
//        │
//        └─► each turn:
//               ├─► chat(messages, { system: SYSTEM, tools })
//               ├─► addAssistantMessage(messages, reply.message)
//               ├─► stopReason !== 'tool_use'  →  stop, reply.text is the final answer
//               └─► runTools(reply.message)    every tool_use block, its name added to the chain
//                      └─► runTool(name, input)    routes by name:
//                             ├─ get_current_datetime     ─► getCurrentDatetime(date_format)       + weekday
//                             ├─ add_duration_to_datetime ─► addDurationToDatetime(datetime, ...)  + weekday
//                             └─ set_reminder             ─► setReminder(content, timestamp)       + weekday
//                             an error becomes content "Error: ..." + is_error: true
//                   addUserMessage(messages, toolResults)   all results in one user message
//        │
//        ▼
//   print the tool chain, the final answer, the turns and the cost
//        │
//        ▼
//   on error: describeError(error)

// Tool calls and short answers fit; the final answers here are one or two sentences.
const MAX_TOKENS = 200;
// A limit keeps a misbehaving loop from spending the credit.
const MAX_TURNS = 5;

// The task that went wrong in 05-agents-tools.
const TASK = 'Set a reminder to go to the gym next Wednesday.';

// Inspection instructions: look at each result and compare it with the request before going on.
const SYSTEM = `Every tool result ends with the day of the week in parentheses, for example "2026-12-11T00:00:00 (Friday)".
After each tool call, check the result against the user's request before you continue:
- If a date does not fall on the day the user asked for, calculate it again before setting a reminder.
- After set_reminder, check the date and the day of the week in its confirmation.
Pass dates to the tools without the day in parentheses.`;

// Weekday of a date read as UTC, the way parseDatetime reads it.
function weekdayOf(date: Date): string {
  return date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
}

function getCurrentDatetime(dateFormat = '%Y-%m-%d %H:%M:%S'): string {
  if (!dateFormat) throw new Error('date_format cannot be empty');

  const now = new Date();
  // Local time, like the codes below.
  const weekday = now.toLocaleDateString('en-US', { weekday: 'long' });
  const formatted = dateFormat
    .replaceAll('%Y', String(now.getFullYear()))
    .replaceAll('%m', String(now.getMonth() + 1).padStart(2, '0'))
    .replaceAll('%d', String(now.getDate()).padStart(2, '0'))
    .replaceAll('%H', String(now.getHours()).padStart(2, '0'))
    .replaceAll('%M', String(now.getMinutes()).padStart(2, '0'))
    .replaceAll('%S', String(now.getSeconds()).padStart(2, '0'));
  return `${formatted} (${weekday})`;
}

const getCurrentDatetimeSchema: Anthropic.Tool = {
  name: 'get_current_datetime',
  description:
    'Returns the current local date and time as a string, formatted with the given format, ' +
    'followed by the day of the week in parentheses. ' +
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
  let result: Date;

  switch (unit) {
    case 'minutes':
      result = new Date(start.getTime() + duration * minute);
      break;
    case 'hours':
      result = new Date(start.getTime() + duration * 60 * minute);
      break;
    case 'days':
      result = new Date(start.getTime() + duration * 24 * 60 * minute);
      break;
    case 'weeks':
      result = new Date(start.getTime() + duration * 7 * 24 * 60 * minute);
      break;
    case 'months':
      result = addMonths(start, duration);
      break;
    case 'years':
      result = addMonths(start, duration * 12);
      break;
  }

  // The weekday lets the agent see whether the date it calculated is the day the user meant.
  return `${formatDatetime(result)} (${weekdayOf(result)})`;
}

const addDurationToDatetimeSchema: Anthropic.Tool = {
  name: 'add_duration_to_datetime',
  description:
    'Adds a duration to a date and time and returns the resulting datetime as YYYY-MM-DDTHH:MM:SS, ' +
    'followed by the day of the week in parentheses. ' +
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
  const date = parseDatetime(timestamp);
  const when = `${formatDatetime(date)} (${weekdayOf(date)})`;
  console.log(`  >>> Setting the following reminder for ${when}: ${content}`);
  return `Reminder set for ${when}: ${content}`;
}

const setReminderSchema: Anthropic.Tool = {
  name: 'set_reminder',
  description:
    'Sets a reminder that will notify the user at the given date and time. ' +
    'Use it when the user asks to be reminded of something. ' +
    'Calculate the exact timestamp with the other tools first; this tool does no date arithmetic. ' +
    'Returns a confirmation with the reminder text, the time and the day of the week.',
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
    const reply = await chat(messages, { maxTokens: MAX_TOKENS, system: SYSTEM, tools: TOOLS });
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

const messages: Messages = [];

try {
  addUserMessage(messages, TASK);
  const run = await runConversation(messages);

  console.log(`\nchain: ${run.chain.length > 0 ? run.chain.join(' -> ') : 'no tools'}`);
  console.log(`answer: ${run.answer}`);
  console.log(`${run.turns} turns, total cost: $${run.cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
