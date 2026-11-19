import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 3-prompt-engineering/05-xml-tags/index.ts
// Same eval as 04-specific. The athlete inputs move into an <athlete_information> tag.
//
// Call order:
//
//   loadDataset()                      read 3-prompt-engineering/dataset.json
//        │
//        ▼
//   runEval(dataset)                   for each test case, one after another:
//        │
//        └─► runTestCase(testCase)
//               ├─► buildPrompt(testCase)
//               ├─► chat(...)                          the meal plan (answer)
//               └─► gradeByModel(testCase, answer)
//                      ├─► buildGraderPrompt(testCase, answer)
//                      └─► chat(...)                   the grade, as JSON
//        │
//        ▼
//   averageScore(results)              print the reasoning per case, the average and the cost

// A meal plan is long. At 300 tokens it would be cut off and lose points for that alone.
const MAX_TOKENS = 1000;
const GRADER_MAX_TOKENS = 500;

type TestCase = { height: string; weight: string; goal: string; restrictions: string };
type Grade = { strengths: string[]; weaknesses: string[]; reasoning: string; score: number };
type Result = TestCase & { answer: string; score: number; reasoning: string };

const TASK_DESCRIPTION = 'Write a compact, concise 1 day meal plan for a single athlete';

// What the grader checks on top of the task description.
const EXTRA_CRITERIA = `
The output should include:
- Daily caloric total
- Macronutrient breakdown
- Meals with exact foods, portions, and timing
`;

// Same first line and guidelines as 04-specific. The inputs sit in a descriptive tag, so the athlete data
// is clearly separated from the instructions, and the guidelines can point to it by name.
function buildPrompt(testCase: TestCase): string {
  return `
Generate a one-day meal plan for an athlete that meets their dietary restrictions.

<athlete_information>
- Height: ${testCase.height}
- Weight: ${testCase.weight}
- Goal: ${testCase.goal}
- Dietary restrictions: ${testCase.restrictions}
</athlete_information>

Guidelines:
1. Include accurate daily calorie amount, based on the athlete information above
2. Show protein, fat, and carb amounts
3. Specify when to eat each meal
4. Use only foods that fit the dietary restrictions in the athlete information
5. List all portion sizes in grams
6. Keep budget-friendly if mentioned
7. Keep the plan compact: no introduction, tips or notes after the meals
`;
}

function buildGraderPrompt(testCase: TestCase, answer: string): string {
  return `
You are grading the output of an AI prompt.

<task>${TASK_DESCRIPTION}</task>

<inputs>
- Height: ${testCase.height}
- Weight: ${testCase.weight}
- Goal: ${testCase.goal}
- Dietary restrictions: ${testCase.restrictions}
</inputs>

<criteria>
${EXTRA_CRITERIA}
</criteria>

<output>${answer}</output>

Provide your evaluation as a JSON object with:
- "strengths": an array of 1-3 key strengths
- "weaknesses": an array of 1-3 key areas for improvement
- "reasoning": a concise explanation of your assessment
- "score": a number between 1 and 10
`;
}

async function loadDataset(): Promise<TestCase[]> {
  const path = join(import.meta.dirname, '..', 'dataset.json');
  return JSON.parse(await readFile(path, 'utf8')) as TestCase[];
}

async function gradeByModel(testCase: TestCase, answer: string): Promise<{ grade: Grade; cost: number }> {
  const { text, stopReason, usage } = await chat(
    [
      { role: 'user', content: buildGraderPrompt(testCase, answer) },
      // Prefill + stop sequence: the grade comes back as bare JSON.
      { role: 'assistant', content: '```json' },
    ],
    { maxTokens: GRADER_MAX_TOKENS, stopSequences: ['```'] },
  );

  if (stopReason === 'max_tokens') throw new Error(`Grade was cut off at max_tokens (${GRADER_MAX_TOKENS})`);

  const grade = JSON.parse(text) as Grade;
  if (typeof grade.score !== 'number') throw new Error(`Grade has no numeric score: ${text}`);
  return { grade, cost: costUsd(usage) };
}

async function runTestCase(testCase: TestCase): Promise<{ result: Result; cost: number }> {
  const { text, stopReason, usage } = await chat([{ role: 'user', content: buildPrompt(testCase) }], {
    maxTokens: MAX_TOKENS,
  });
  // A cut off plan is still graded, but the log says so, because it explains part of a low score.
  if (stopReason === 'max_tokens') console.log(`answer cut off at max_tokens (${MAX_TOKENS}): ${testCase.goal}`);

  const graded = await gradeByModel(testCase, text);
  return {
    result: { ...testCase, answer: text, score: graded.grade.score, reasoning: graded.grade.reasoning },
    cost: costUsd(usage) + graded.cost,
  };
}

async function runEval(dataset: TestCase[]): Promise<{ results: Result[]; cost: number }> {
  const results: Result[] = [];
  let cost = 0;

  for (const testCase of dataset) {
    const run = await runTestCase(testCase);
    results.push(run.result);
    cost += run.cost;
    console.log(`score ${run.result.score}: ${testCase.goal} (${testCase.restrictions})`);
  }

  return { results, cost };
}

function averageScore(results: Result[]): number {
  let total = 0;
  for (const result of results) total += result.score;
  return total / results.length;
}

try {
  const dataset = await loadDataset();
  const { results, cost } = await runEval(dataset);

  // The full answers are long, so only the reasoning is printed per case.
  for (const result of results) console.log(`\n[${result.score}] ${result.goal}\n${result.reasoning}`);
  console.log(`\nAverage score: ${averageScore(results).toFixed(2)} over ${results.length} cases, total cost: $${cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
