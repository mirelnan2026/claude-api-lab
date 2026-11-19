import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 2-prompt-evaluation/02-eval-workflow/index.ts
// Eval workflow steps 1-3: draft a prompt, build a dataset, feed it through Claude.
//
// Call order:
//
//   run('v1', buildPromptV1)
//        │
//        ▼
//   run('v2', buildPromptV2)
//        │
//        ▼
//   averageLength(v1.results), averageLength(v2.results)   print both and the total cost
//
//   run(label, buildPrompt)            for each question, one after another:
//      ├─► buildPrompt(question)
//      └─► chat(...)                   the answer
//        │
//        ▼
//   on error: describeError(error)

const MAX_TOKENS = 300;

const dataset = ["What's 2+2?", 'How do I make oatmeal?', 'How far away is the Moon?'];

type Result = { question: string; answer: string };

// Two versions of the same template. Only the last line differs, so its effect is measurable.
function buildPromptV1(question: string): string {
  return `Please answer the user's question:

${question}`;
}

function buildPromptV2(question: string): string {
  return `Please answer the user's question:

${question}

Answer the question with ample detail`;
}

async function run(label: string, buildPrompt: (question: string) => string): Promise<{ results: Result[]; cost: number }> {
  const results: Result[] = [];
  let cost = 0;

  for (const question of dataset) {
    const { text, usage } = await chat([{ role: 'user', content: buildPrompt(question) }], { maxTokens: MAX_TOKENS });
    results.push({ question, answer: text });
    cost += costUsd(usage);
    console.log(`[${label}] ${question}\n${text}\n`);
  }

  return { results, cost };
}

function averageLength(results: Result[]): number {
  let totalLength = 0;
  for (const result of results) totalLength += result.answer.length;
  return Math.round(totalLength / results.length);
}

try {
  const v1 = await run('v1', buildPromptV1);
  const v2 = await run('v2', buildPromptV2);

  console.log(`Average answer length: v1 ${averageLength(v1.results)} chars, v2 ${averageLength(v2.results)} chars`);
  console.log(`Total cost: $${(v1.cost + v2.cost).toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
