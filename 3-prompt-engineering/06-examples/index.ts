import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 3-prompt-engineering/06-examples/index.ts
// Same eval as 05-xml-tags. The prompt adds one example (one-shot): a sample input, its ideal output and why it is good.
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

// The example athlete is the one from the course, not one from dataset.json, so no test case sees its own answer.
const SAMPLE_INPUT = `
- Height: 180
- Weight: 75
- Goal: Maintain weight and improve power
- Dietary restrictions: Lactose intolerant
`;

// The best of three plans from the 05-xml-tags prompt (score 7.5), with the target and the totals corrected
// to the real sum of the meals. An example with wrong totals would teach wrong totals.
const IDEAL_OUTPUT = `
# One-Day Meal Plan for 75kg Athlete

**Daily Target: 2,500 calories | 141g protein | 81g fat | 299g carbs**

## BREAKFAST (7:00 AM)
**Oatmeal Power Bowl**
- Oats: 80g
- Banana: 150g
- Almond butter: 30g
- Almond milk: 250ml
- Honey: 20g

*Calories: 520 | Protein: 15g | Fat: 18g | Carbs: 75g*

## MID-MORNING SNACK (10:00 AM)
**Fruit & Nuts**
- Apple: 180g
- Almonds: 25g

*Calories: 265 | Protein: 7g | Fat: 10g | Carbs: 38g*

## LUNCH (1:00 PM)
**Grilled Chicken & Rice**
- Chicken breast: 200g
- Brown rice: 150g (cooked)
- Olive oil: 15ml
- Broccoli: 100g

*Calories: 650 | Protein: 50g | Fat: 15g | Carbs: 65g*

## PRE-WORKOUT SNACK (3:30 PM)
**Rice Cakes with Jam**
- Rice cakes: 50g
- Strawberry jam: 40g

*Calories: 185 | Protein: 2g | Fat: 1g | Carbs: 46g*

## DINNER (7:00 PM)
**Salmon with Sweet Potato**
- Salmon fillet: 180g
- Sweet potato: 250g
- Asparagus: 120g
- Olive oil: 15ml

*Calories: 580 | Protein: 42g | Fat: 25g | Carbs: 50g*

## EVENING SNACK (9:30 PM)
**Protein Smoothie**
- Plant-based protein powder: 30g
- Oat milk: 300ml
- Blueberries: 100g
- Coconut oil: 10ml

*Calories: 300 | Protein: 25g | Fat: 12g | Carbs: 25g*

**DAILY TOTALS: 2,500 calories | 141g protein | 81g fat | 299g carbs**
`;

// Same first line, athlete tag and guidelines as 05-xml-tags. The example comes after the guidelines, in its own
// tags, and ends with the reason it is ideal, so Claude learns what makes it good and not only its format.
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

Here is an example input with an ideal response:

<sample_input>
${SAMPLE_INPUT}
</sample_input>

<ideal_output>
${IDEAL_OUTPUT}
</ideal_output>

This example is well-structured, gives exact foods, portions and timing for every meal, uses only lactose-free foods,
and its daily totals are the exact sum of the meals.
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
