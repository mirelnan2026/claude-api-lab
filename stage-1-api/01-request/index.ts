import Anthropic from '@anthropic-ai/sdk';

const MODEL = 'claude-haiku-4-5';
const MAX_TOKENS = 1000;
const PROMPT = 'What is quantum computing? Answer in one sentence';

// USD per 1M tokens (values from the SDK reference, 2026-11-03; check the Console).
const PRICING = { input: 1, output: 5 };

// Reads ANTHROPIC_API_KEY from the environment (run with --env-file=.env).
const client = new Anthropic();

function costUsd(usage: Anthropic.Usage): number {
  return (usage.input_tokens * PRICING.input + usage.output_tokens * PRICING.output) / 1_000_000;
}

// content is a list of blocks (text, thinking, tool_use...), not a string.
function extractText(message: Anthropic.Message): string {
  return message.content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('');
}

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

// Errors are thrown, not returned. Check the most specific class first.
function describeError(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) return `AuthenticationError ${error.status}: ${error.message}`;
  if (error instanceof Anthropic.NotFoundError) return `NotFoundError ${error.status}: ${error.message}`;
  if (error instanceof Anthropic.BadRequestError) return `BadRequestError ${error.status}: ${error.message}`;
  if (error instanceof Anthropic.APIError) return `APIError ${error.status}: ${error.message}`;
  throw error;
}

// Break it on purpose: npx tsx --env-file=.env stage-1-api/01-request/index.ts <experiment>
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
