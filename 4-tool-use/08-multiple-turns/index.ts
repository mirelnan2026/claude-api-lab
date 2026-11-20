import Anthropic from '@anthropic-ai/sdk';
import { chat, costUsd, describeError, type Messages } from '../../lib.js';

// Run: npx tsx --env-file=.env 4-tool-use/08-multiple-turns/index.ts
// The conversation loop: call Claude, run every tool it asks for, send the results back,
// and repeat until stop_reason is no longer tool_use.
//
// Call order:
//
//   addUserMessage(messages, QUESTION)
//        │
//        ▼
//   runConversation(messages)                      at most MAX_TURNS requests
//        │
//        └─► each turn:
//               ├─► chat(messages, { tools })
//               ├─► addAssistantMessage(messages, reply.message)
//               ├─► stopReason !== 'tool_use'  →  stop, reply.text is the final answer
//               └─► runTools(reply.message)    every tool_use block, not only the first
//                      └─► runTool(name, input)    routes by name: get_current_datetime
//                             an error becomes content "Error: ..." + is_error: true
//                   addUserMessage(messages, toolResults)   all results in one user message
//        │
//        ▼
//   print the final answer, the number of turns and the total cost
//        │
//        ▼
//   on error: describeError(error)

const MAX_TOKENS = 300;
// The lesson loops with `while True`. A limit keeps a misbehaving loop from spending the credit.
const MAX_TURNS = 5;

const QUESTION = "What is today's date, and what is the time in HH:MM?";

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

const TOOLS = [getCurrentDatetimeSchema];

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

async function runConversation(messages: Messages): Promise<{ answer: string; turns: number; cost: number }> {
  let cost = 0;

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    const reply = await chat(messages, { maxTokens: MAX_TOKENS, tools: TOOLS });
    cost += costUsd(reply.usage);
    addAssistantMessage(messages, reply.message);
    console.log(`turn ${turn}: stop_reason ${reply.stopReason}`);

    // Anything other than tool_use means Claude is done and this reply is the final answer.
    if (reply.stopReason !== 'tool_use') return { answer: reply.text, turns: turn, cost };

    addUserMessage(messages, runTools(reply.message));
  }

  throw new Error(`No final answer after ${MAX_TURNS} turns`);
}

const messages: Messages = [];

try {
  addUserMessage(messages, QUESTION);
  const { answer, turns, cost } = await runConversation(messages);

  console.log(`\n${answer}`);
  console.log(`\n${turns} turns, total cost: $${cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
