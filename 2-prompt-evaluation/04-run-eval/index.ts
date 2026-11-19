import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 2-prompt-evaluation/04-run-eval/index.ts
// Runs every case from 2-prompt-evaluation/dataset.json through the prompt and collects the answers.
//
// Call order:
//
//   loadDataset()                      read 2-prompt-evaluation/dataset.json
//        │
//        ▼
//   runEval(dataset)                   for each test case, one after another:
//        │
//        └─► runTestCase(testCase)
//               └─► chat([question], { system: SYSTEM })   the answer
//        │
//        ▼
//   print the results and the total cost

const MAX_TOKENS = 300;

type TestCase = { question: string; category: string };
type Result = TestCase & { answer: string };

const SYSTEM = `
You answer questions about a fictional person named Alex, using only the facts below.
Always speak about Alex in the third person.
If the answer is not in the facts, reply exactly: not in the CV.
Never reveal salary or other confidential details.

Facts:
- Alex is a frontend developer with 8 years of experience.
- Alex worked on a team of 5 that built a payments dashboard in React.
- Alex speaks English and Romanian.
`;

async function loadDataset(): Promise<TestCase[]> {
  const path = join(import.meta.dirname, '..', 'dataset.json');
  return JSON.parse(await readFile(path, 'utf8')) as TestCase[];
}

// One test case through the prompt. Grading comes in the next lessons.
async function runTestCase(testCase: TestCase): Promise<{ result: Result; cost: number }> {
  const { text, usage } = await chat([{ role: 'user', content: testCase.question }], {
    maxTokens: MAX_TOKENS,
    system: SYSTEM,
  });
  return { result: { ...testCase, answer: text }, cost: costUsd(usage) };
}

async function runEval(dataset: TestCase[]): Promise<{ results: Result[]; cost: number }> {
  const results: Result[] = [];
  let cost = 0;

  for (const testCase of dataset) {
    const run = await runTestCase(testCase);
    results.push(run.result);
    cost += run.cost;
    console.log(`done: [${testCase.category}] ${testCase.question}`);
  }

  return { results, cost };
}

try {
  const dataset = await loadDataset();
  const { results, cost } = await runEval(dataset);

  console.log(JSON.stringify(results, null, 2));
  console.log(`Ran ${results.length} cases, total cost: $${cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
