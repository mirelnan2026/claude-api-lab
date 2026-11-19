import Anthropic from '@anthropic-ai/sdk';
import { client, costUsd, describeError, extractText, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 4-tool-use/06-tool-results/index.ts
// The full tool use flow with one tool: Claude asks for get_current_datetime, our code runs it,
// sends the result back, and Claude answers with it.
//
// Call order:
//
//   client.messages.create(question, tools)        request 1: stop_reason tool_use
//        │
//        ▼
//   messages.push(assistant, message.content)      the whole content, tool_use block included
//        │
//        ▼
//   findToolUse(message)                           the tool_use block, found by type, not by position
//        │
//        ▼
//   runTool(toolUse)                               getCurrentDatetime(input.date_format)
//        │                                         an error becomes content + is_error: true
//        ▼
//   messages.push(user, [tool_result])             tool_use_id = the id of the tool_use block
//        │
//        ▼
//   client.messages.create(messages, tools)        request 2: stop_reason end_turn, the final answer
//        │
//        ▼
//   print the answer and the total cost
//        │
//        ▼
//   on error: describeError(error)

const MAX_TOKENS = 300;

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

// The course reads content[1], assuming a text block comes first. That block is optional
// (in 05-message-blocks there was none), so the tool_use block is found by its type.
function findToolUse(message: Anthropic.Message): Anthropic.ToolUseBlock {
  for (const block of message.content) {
    if (block.type === 'tool_use') return block;
  }
  throw new Error(`Expected a tool_use block, got stop_reason ${message.stop_reason}`);
}

// Runs the function Claude asked for and wraps the outcome in a tool_result block.
// A tool error is not thrown: it goes back to Claude with is_error, so Claude can retry or explain.
function runTool(toolUse: Anthropic.ToolUseBlock): Anthropic.ToolResultBlockParam {
  // input is typed unknown: the SDK cannot know the shape, the schema only describes it to Claude.
  const input = toolUse.input as { date_format?: string };

  try {
    return {
      type: 'tool_result',
      tool_use_id: toolUse.id,
      content: getCurrentDatetime(input.date_format),
      is_error: false,
    };
  } catch (error) {
    return { type: 'tool_result', tool_use_id: toolUse.id, content: describeError(error), is_error: true };
  }
}

const messages: Anthropic.MessageParam[] = [
  { role: 'user', content: 'What is the exact time, formatted as HH:MM:SS?' },
];

try {
  const first = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    messages,
    tools: [getCurrentDatetimeSchema],
  });
  console.log(`request 1: stop_reason ${first.stop_reason}`);
  messages.push({ role: 'assistant', content: first.content });

  const toolUse = findToolUse(first);
  const toolResult = runTool(toolUse);
  console.log(`tool: ${toolUse.name}(${JSON.stringify(toolUse.input)}) -> ${JSON.stringify(toolResult.content)}`);
  messages.push({ role: 'user', content: [toolResult] });

  // The schema is sent again: Claude needs it to understand the tool blocks in the history.
  const second = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    messages,
    tools: [getCurrentDatetimeSchema],
  });
  console.log(`request 2: stop_reason ${second.stop_reason}\n`);
  console.log(extractText(second));

  console.log(`\ntotal cost: $${(costUsd(first.usage) + costUsd(second.usage)).toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
