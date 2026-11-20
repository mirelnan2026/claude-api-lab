import Anthropic from '@anthropic-ai/sdk';
import { chat, costUsd, describeError, type Messages } from '../../lib.js';

// Run: npx tsx --env-file=.env 4-tool-use/07-multi-turn-tools/index.ts
// The flow from 06-tool-results, rewritten with the refactored helpers: chat() takes tools and returns
// the whole message, and the add*Message helpers accept a string, a list of blocks or a Message.
// Still one tool and no loop: the loop comes in the next lesson.
//
// Call order:
//
//   addUserMessage(messages, question)                  a string
//        │
//        ▼
//   chat(messages, { tools })                           request 1: stop_reason tool_use
//        │
//        ▼
//   addAssistantMessage(messages, reply.message)        a Message: its whole content goes in
//        │
//        ▼
//   findToolUse(reply.message) ─► runTool(toolUse)      getCurrentDatetime(input.date_format)
//        │
//        ▼
//   addUserMessage(messages, [toolResult])              a list of blocks
//        │
//        ▼
//   chat(messages, { tools })                           request 2: stop_reason end_turn
//        │
//        ▼
//   print reply.text and the total cost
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

// What a message can be built from: plain text, a list of blocks (tool results), or a whole Message.
type MessageContent = string | Anthropic.ContentBlockParam[] | Anthropic.Message;

// A Message is the API's reply object; the history only needs its content, with every block.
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

function findToolUse(message: Anthropic.Message): Anthropic.ToolUseBlock {
  for (const block of message.content) {
    if (block.type === 'tool_use') return block;
  }
  throw new Error(`Expected a tool_use block, got stop_reason ${message.stop_reason}`);
}

function runTool(toolUse: Anthropic.ToolUseBlock): Anthropic.ToolResultBlockParam {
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

const messages: Messages = [];
const tools = [getCurrentDatetimeSchema];

try {
  addUserMessage(messages, 'What is the exact time, formatted as HH:MM:SS?');

  const first = await chat(messages, { maxTokens: MAX_TOKENS, tools });
  console.log(`request 1: stop_reason ${first.stopReason}`);
  addAssistantMessage(messages, first.message);

  const toolUse = findToolUse(first.message);
  const toolResult = runTool(toolUse);
  console.log(`tool: ${toolUse.name}(${JSON.stringify(toolUse.input)}) -> ${JSON.stringify(toolResult.content)}`);
  addUserMessage(messages, [toolResult]);

  const second = await chat(messages, { maxTokens: MAX_TOKENS, tools });
  console.log(`request 2: stop_reason ${second.stopReason}\n`);
  console.log(second.text);

  console.log(`\ntotal cost: $${(costUsd(first.usage) + costUsd(second.usage)).toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
