import Anthropic from '@anthropic-ai/sdk';
import { client, describeError, extractText, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 1-api/04-temperature/index.ts
// Three answers at temperature 0 and three at 1, then the same request without the version override.
//
// Call order:
//
//   for temperature 0, then 1:
//      └─► idea(temperature, LEGACY_VERSION) ×3
//             └─► client.messages.create({ ...request, temperature }, headers)
//        │
//        ▼
//   idea(0)                            no override: the API rejects temperature
//        │
//        ▼
//   describeError(error)               printed as the expected result

const MAX_TOKENS = 100;

const PROMPT = 'Give me one movie idea in one sentence.';

// SDK 1.x sends anthropic-version 2026-10-21, which rejects `temperature`.
// Overriding the version for this call is the only way to test temperature on claude-haiku-4-5.
const LEGACY_VERSION: Anthropic.RequestOptions = { headers: { 'anthropic-version': '2023-06-01' } };

const request: Anthropic.MessageCreateParamsNonStreaming = {
  model: MODEL,
  max_tokens: MAX_TOKENS,
  messages: [{ role: 'user', content: PROMPT }],
};

// The SDK types have no `temperature` field, so the body is asserted back to the SDK type.
async function idea(temperature: number, options?: Anthropic.RequestOptions): Promise<string> {
  const message = await client.messages.create({ ...request, temperature } as typeof request, options);
  return extractText(message);
}

try {
  for (const temperature of [0, 1]) {
    console.log(`temperature ${temperature}`);
    for (let run = 1; run <= 3; run++) {
      console.log(`  ${run}. ${await idea(temperature, LEGACY_VERSION)}`);
    }
  }
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}

// Without the version override the API rejects the parameter. Here the error is the expected result.
try {
  await idea(0);
  console.log('\nwithout override: accepted');
} catch (error) {
  console.log(`\nwithout override: ${describeError(error)}`);
}
