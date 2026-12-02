import Anthropic from '@anthropic-ai/sdk';
import { client, costUsd, describeError, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 6-features/01-thinking/index.ts
// Extended thinking: the reply holds a thinking block (the reasoning, with a signature) before the text block.
// A second request sends the test trigger string, which should return a redacted_thinking block instead.
//
// Call order:
//
//   ask(GUIDE_PROMPT)
//      ├─► client.messages.create({ thinking })
//      ├─► printBlocks(message)                      thinking / redacted_thinking / text
//      └─► print usage and cost
//        │
//        ▼
//   ask(REDACTED_TRIGGER)                            same steps, redacted block expected
//        │
//        ▼
//   on error: describeError(error)

// The minimum budget the API accepts.
const THINKING_BUDGET = 1024;

// max_tokens covers the thinking and the answer, and must be greater than the budget.
const MAX_TOKENS = THINKING_BUDGET + 1000;

const GUIDE_PROMPT = 'Write a short guide on recursion.';

// Test string from the Anthropic docs: it makes the API return a redacted_thinking block,
// so the code that reads the reply can be checked against it.
const REDACTED_TRIGGER =
  'ANTHROPIC_MAGIC_STRING_TRIGGER_REDACTED_THINKING_46C9A13E193C177646C7398A98432ECCCE4C1253D5E2D82641AC0E52CC2876CB';

// The signature and the redacted data are long opaque strings, so only their start is printed.
const PREVIEW_LENGTH = 20;

function printBlocks(message: Anthropic.Message): void {
  for (const block of message.content) {
    switch (block.type) {
      case 'thinking':
        console.log(`[thinking] signature: ${block.signature.slice(0, PREVIEW_LENGTH)}...`);
        console.log(block.thinking);
        break;
      case 'redacted_thinking':
        // Encrypted reasoning: it cannot be read, only sent back unchanged in the history.
        console.log(`[redacted_thinking] data: ${block.data.slice(0, PREVIEW_LENGTH)}...`);
        break;
      case 'text':
        console.log('[text]');
        console.log(block.text);
        break;
      default:
        console.log(`[${block.type}]`);
    }
    // Blank line between blocks.
    console.log();
  }
}

async function ask(prompt: string): Promise<void> {
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    thinking: { type: 'enabled', budget_tokens: THINKING_BUDGET },
    messages: [{ role: 'user', content: prompt }],
  });

  console.log(`stop_reason: ${message.stop_reason}\n`);
  printBlocks(message);

  // output_tokens includes the thinking tokens.
  const { input_tokens, output_tokens } = message.usage;
  console.log(`usage: ${input_tokens} in / ${output_tokens} out, cost $${costUsd(message.usage).toFixed(6)}`);
}

try {
  console.log('=== thinking\n');
  await ask(GUIDE_PROMPT);

  console.log('\n=== redacted thinking\n');
  await ask(REDACTED_TRIGGER);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
