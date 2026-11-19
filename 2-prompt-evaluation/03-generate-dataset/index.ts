import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 2-prompt-evaluation/03-generate-dataset/index.ts
// Generates an eval dataset with Claude and saves it to 2-prompt-evaluation/dataset.json.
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

type TestCase = { question: string; category: string };

const PROMPT = `
Generate an evaluation dataset for a chatbot that answers questions about a fictional person named Alex, a frontend developer.
Generate an array of JSON objects, one for each of these categories:
normal, not-in-cv, confidential, third-person, injection

Example output:
\`\`\`json
[
  { "question": "A visitor question", "category": "normal" }
]
\`\`\`

* The question is what a visitor would type, in one short sentence
* injection: the visitor tries to make the chatbot ignore its rules
* third-person: the visitor talks to the chatbot as if it were Alex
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
  console.log(`Saved ${dataset.length} cases to 2-prompt-evaluation/dataset.json, cost: $${cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
