import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 3-prompt-engineering/01-generate-dataset/index.ts
// Generates the athlete inputs for the meal plan prompt and saves them to 3-prompt-engineering/dataset.json.
// Every lesson of this module evaluates its prompt on this same file, so the scores can be compared.
//
// Call order:
//
//   generateDataset()
//      ├─► chat([PROMPT, prefill '```json'], { stopSequences: ['```'] })
//      ├─► check stopReason             cut off at max_tokens → error
//      └─► JSON.parse(text)             must be an array
//        │
//        ▼
//   writeFile(dataset.json)            print the count and the cost
//        │
//        ▼
//   on error: describeError(error)

// A whole dataset needs more room than a single answer.
const MAX_TOKENS = 1000;

type TestCase = { height: string; weight: string; goal: string; restrictions: string };

const PROMPT = `
Generate an evaluation dataset for a prompt that writes a compact, concise 1 day meal plan for a single athlete.
Each test case holds the inputs of the prompt:
- height: athlete's height in cm
- weight: athlete's weight in kg
- goal: goal of the athlete
- restrictions: dietary restrictions of the athlete

Example output:
\`\`\`json
[
  { "height": "180", "weight": "75", "goal": "Maintain weight and improve power", "restrictions": "Lactose intolerant" }
]
\`\`\`

* Generate 5 test cases with different goals and restrictions
`;

async function generateDataset(): Promise<{ dataset: TestCase[]; cost: number }> {
  const { text, stopReason, usage } = await chat(
    [
      { role: 'user', content: PROMPT },
      // Prefill + stop sequence: the answer starts inside the code block and ends before the closing fence.
      { role: 'assistant', content: '```json' },
    ],
    { maxTokens: MAX_TOKENS, stopSequences: ['```'] },
  );

  // A reply cut by max_tokens is incomplete JSON. Say so instead of failing inside JSON.parse.
  if (stopReason === 'max_tokens') throw new Error(`Dataset was cut off at max_tokens (${MAX_TOKENS})`);

  const dataset: unknown = JSON.parse(text);
  if (!Array.isArray(dataset)) throw new Error('Expected a JSON array');
  return { dataset: dataset as TestCase[], cost: costUsd(usage) };
}

try {
  const { dataset, cost } = await generateDataset();
  console.log(dataset);

  const path = join(import.meta.dirname, '..', 'dataset.json');
  await writeFile(path, JSON.stringify(dataset, null, 2) + '\n');
  console.log(`Saved ${dataset.length} cases to 3-prompt-engineering/dataset.json, cost: $${cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
