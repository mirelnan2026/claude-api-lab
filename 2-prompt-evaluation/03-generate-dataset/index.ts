import Anthropic from '@anthropic-ai/sdk';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { client, describeError, extractText, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 2-prompt-evaluation/03-generate-dataset/index.ts
// Generates an eval dataset with Claude and saves it to 2-prompt-evaluation/dataset.json.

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

async function generateDataset(): Promise<TestCase[]> {
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    messages: [
      { role: 'user', content: PROMPT },
      // Prefill + stop sequence: the answer starts inside the code block and ends before the closing fence.
      { role: 'assistant', content: '```json' },
    ],
    stop_sequences: ['```'],
  });

  const dataset: unknown = JSON.parse(extractText(message).trim());
  if (!Array.isArray(dataset)) throw new Error('Expected a JSON array');
  return dataset as TestCase[];
}

try {
  const dataset = await generateDataset();
  console.log(dataset);

  const path = join(import.meta.dirname, '..', 'dataset.json');
  await writeFile(path, JSON.stringify(dataset, null, 2) + '\n');
  console.log(`Saved ${dataset.length} cases to 2-prompt-evaluation/dataset.json`);
} catch (error) {
  // API errors get the typed description; anything else (for example a JSON.parse failure) shows its message.
  console.error(error instanceof Anthropic.APIError ? describeError(error) : (error as Error).message);
  process.exitCode = 1;
}
