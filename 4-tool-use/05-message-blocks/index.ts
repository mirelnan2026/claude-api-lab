import Anthropic from '@anthropic-ai/sdk';
import { client, costUsd, describeError, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 4-tool-use/05-message-blocks/index.ts
// Sends a question with the get_current_datetime schema and prints the multi-block reply.
// The tool is not run yet: sending its result back comes in the next lesson.
//
// Call order:
//
//   client.messages.create({ tools: [getCurrentDatetimeSchema] })
//        │
//        ▼
//   printBlocks(message)               stop_reason, then each block: text or tool_use (id, name, input)
//        │
//        ▼
//   messages.push({ role: 'assistant', content: message.content })   the whole content, every block
//        │
//        ▼
//   print the history and the cost
//        │
//        ▼
//   on error: describeError(error)

const MAX_TOKENS = 300;

// Copied from 04-tool-schemas. Not called yet in this lesson.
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

function printBlocks(message: Anthropic.Message): void {
  // tool_use means Claude stopped to wait for a tool result, not because it finished.
  console.log(`stop_reason: ${message.stop_reason}\n`);

  for (const block of message.content) {
    switch (block.type) {
      case 'text':
        console.log(`[text] ${block.text}`);
        break;
      case 'tool_use':
        // The id links this call to its result. input holds the arguments Claude chose.
        console.log(`[tool_use] id=${block.id} name=${block.name} input=${JSON.stringify(block.input)}`);
        break;
      default:
        console.log(`[${block.type}]`);
    }
  }
}

const messages: Anthropic.MessageParam[] = [
  { role: 'user', content: 'What is the exact time, formatted as HH:MM:SS?' },
];

try {
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    messages,
    tools: [getCurrentDatetimeSchema],
  });

  printBlocks(message);

  // The whole content goes into the history. Keeping only the text would drop the tool_use block,
  // and the next request would have no call to attach the tool result to.
  messages.push({ role: 'assistant', content: message.content });

  console.log(`\nHistory:\n${JSON.stringify(messages, null, 2)}`);
  console.log(`\ncost: $${costUsd(message.usage).toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
