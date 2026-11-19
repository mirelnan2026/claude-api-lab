import Anthropic from '@anthropic-ai/sdk';
import { client, costUsd, describeError, extractText, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 1-api/01-request/index.ts [experiment]
// No argument sends one normal request. An experiment breaks it on purpose.
//
// Call order:
//
//   no argument ──► ask()                              print text, block types, stop_reason, usage, cost
//
//   [experiment] ──► experiments[name]()
//                       ├─ max-tokens  ─► ask({ max_tokens: 20 })
//                       ├─ bad-key     ─► badClient.messages.create(...)
//                       ├─ bad-model   ─► ask({ model: 'claude-does-not-exist' })
//                       └─ no-messages ─► ask({ messages: undefined })
//        │
//        ▼
//   on error: describeError(error)                     one line, exit code 1

const MAX_TOKENS = 300;

const PROMPT = 'What is quantum computing? Answer in one sentence';

async function ask(overrides: Partial<Anthropic.MessageCreateParamsNonStreaming> = {}): Promise<void> {
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    messages: [{ role: 'user', content: PROMPT }],
    ...overrides,
  });

  console.log('text:       ', extractText(message));
  console.log('block types:', message.content.map((block) => block.type).join(', '));
  console.log('stop_reason:', message.stop_reason);
  console.log('usage:      ', `${message.usage.input_tokens} in / ${message.usage.output_tokens} out`);
  console.log('cost:       ', `$${costUsd(message.usage).toFixed(6)}`);
}

const experiments: Record<string, () => Promise<void>> = {
  'max-tokens': () => ask({ max_tokens: 20 }),
  'bad-key': async () => {
    const badClient = new Anthropic({ apiKey: 'invalid' });
    await badClient.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      messages: [{ role: 'user', content: PROMPT }],
    });
  },
  'bad-model': () => ask({ model: 'claude-does-not-exist' }),
  // messages is required, but Partial<> lets us send undefined so the API rejects it at runtime.
  'no-messages': () => ask({ messages: undefined }),
};

const name = process.argv[2];

try {
  if (!name) {
    await ask();
  } else {
    const experiment = experiments[name];
    if (!experiment) throw new Error(`Unknown experiment "${name}". Options: ${Object.keys(experiments).join(', ')}`);
    await experiment();
  }
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
