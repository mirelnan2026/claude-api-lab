import Anthropic from '@anthropic-ai/sdk';
import { client, describeError, extractText, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 1-api/06-structured-data/index.ts [experiment]
// No argument runs plain, prefill and prefill-stop in order.
//
// Call order:
//
//   for each name (default: plain, prefill, prefill-stop):
//      └─► experiments[name]()
//             ├─ plain        ─► ask()
//             ├─ prefill      ─► ask({ messages: [userMessage, prefill] })
//             ├─ prefill-stop ─► ask({ messages: [userMessage, prefill], stop_sequences })
//             └─ haiku-5-5    ─► ask({ model: 'claude-haiku-5-5', ... })
//
//   ask(overrides)
//      ├─► client.messages.create(...)
//      ├─► print text, stop_reason, stop_sequence
//      └─► JSON.parse(text)             a failure is printed, not thrown
//        │
//        ▼
//   on error: describeError(error)

const MAX_TOKENS = 300;

const PROMPT = 'Generate a very short EventBridge rule as JSON';

const userMessage: Anthropic.MessageParam = { role: 'user', content: PROMPT };
// A prefilled assistant message: Claude continues from here, as if it had already opened the code block.
const prefill: Anthropic.MessageParam = { role: 'assistant', content: '```json' };
const stopSequences = ['```'];

async function ask(overrides: Partial<Anthropic.MessageCreateParamsNonStreaming> = {}): Promise<void> {
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    messages: [userMessage],
    ...overrides,
  });

  const text = extractText(message);
  console.log('text:', text);
  console.log('stop_reason:', message.stop_reason, '| stop_sequence:', message.stop_sequence);

  // A parse failure is an expected result of the plain and prefill experiments, so it is printed, not thrown.
  try {
    console.log('parsed:', JSON.parse(text));
  } catch (error) {
    console.log('JSON.parse failed:', describeError(error));
  }
}

const experiments: Record<string, () => Promise<void>> = {
  // No tricks: fences and commentary around the JSON.
  plain: () => ask(),
  // Prefill only: the JSON starts clean, but the closing fence and anything after it come back too.
  prefill: () => ask({ messages: [userMessage, prefill] }),
  // Prefill + stop sequence: generation ends at the closing fence, leaving only the JSON.
  'prefill-stop': () => ask({ messages: [userMessage, prefill], stop_sequences: stopSequences }),
  // The lesson's warning: newer models reject a request that ends with an assistant message.
  'haiku-5-5': () => ask({ model: 'claude-haiku-5-5', messages: [userMessage, prefill], stop_sequences: stopSequences }),
};

const name = process.argv[2];
// Without an argument, run the three steps of the lesson in order.
const names = name ? [name] : ['plain', 'prefill', 'prefill-stop'];

try {
  for (const current of names) {
    const experiment = experiments[current];
    if (!experiment) throw new Error(`Unknown experiment "${current}". Options: ${Object.keys(experiments).join(', ')}`);
    console.log(`\n--- ${current}`);
    await experiment();
  }
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
