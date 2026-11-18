import Anthropic from '@anthropic-ai/sdk';
import { client, describeError, extractText, MODEL } from '../../lib.js';

const MAX_TOKENS = 100;

const PROMPT = 'Give me one movie idea in one sentence.';

// SDK 1.x sends anthropic-version 2026-10-21, which rejects `temperature`.
// Overriding the version for this call is the only way to test temperature on claude-haiku-4-5.
const LEGACY_VERSION = { headers: { 'anthropic-version': '2023-06-01' } };

const base: Anthropic.MessageCreateParamsNonStreaming = {
  model: MODEL,
  max_tokens: MAX_TOKENS,
  messages: [{ role: 'user', content: PROMPT }],
};

// The SDK types have no `temperature` field, so the body is asserted back to the SDK type.
async function idea(temperature: number, options?: Anthropic.RequestOptions): Promise<string> {
  const message = await client.messages.create({ ...base, temperature } as typeof base, options);
  return extractText(message);
}

for (const temperature of [0, 1]) {
  console.log(`temperature ${temperature}`);
  for (let run = 1; run <= 3; run++) {
    console.log(`  ${run}. ${await idea(temperature, LEGACY_VERSION)}`);
  }
}

// Without the version override the API rejects the parameter.
try {
  await idea(0);
} catch (error) {
  console.log(`\nwithout override: ${describeError(error)}`);
}
