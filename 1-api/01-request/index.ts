import Anthropic from '@anthropic-ai/sdk';
import { client, costUsd, describeError, extractText, MODEL } from '../../lib.js';

const MAX_TOKENS = 300;

const PROMPT = 'What is quantum computing? Answer in one sentence';

async function ask(overrides: Partial<Anthropic.MessageCreateParamsNonStreaming> = {}) {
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

// Break it on purpose: npx tsx --env-file=.env 1-api/01-request/index.ts <experiment>
const experiments: Record<string, () => Promise<void>> = {
  'max-tokens': () => ask({ max_tokens: 20 }),
  'bad-key': async () => {
    await new Anthropic({ apiKey: 'invalid' }).messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      messages: [{ role: 'user', content: PROMPT }],
    });
  },
  'bad-model': () => ask({ model: 'claude-does-not-exist' }),
  // messages is required, but Partial<> lets us send undefined so the API rejects it at runtime
  'no-messages': () => ask({ messages: undefined }),
};

const experiment = process.argv[2];

try {
  if (!experiment) {
    await ask();
  } else if (experiments[experiment]) {
    await experiments[experiment]();
  } else {
    console.error(`Unknown experiment "${experiment}". Options: ${Object.keys(experiments).join(', ')}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
