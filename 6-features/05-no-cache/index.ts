import { readFileSync } from 'node:fs';
import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 6-features/05-no-cache/index.ts
// Baseline without prompt caching: the same long document goes out in two separate requests,
// with a different question each time. Both requests pay for the whole document again.
// The numbers are compared with caching later in this module.
//
// Call order:
//
//   ask(QUESTIONS[0])
//      ├─► chat([{ document text + question }])     timed with performance.now()
//      └─► print input, cache write, cache read tokens, duration and cost
//        │
//        ▼
//   ask(QUESTIONS[1])                                 same document, different question
//        │
//        ▼
//   on error: describeError(error)

// Short answers: the input side is what this exercise measures.
const MAX_TOKENS = 150;

// The plain text of earth.pdf, extracted in 04-citations (about 3,300 tokens).
const ARTICLE = readFileSync(new URL('../04-citations/earth.txt', import.meta.url), 'utf-8');

const QUESTIONS = [
  "In two sentences, how did Earth's atmosphere and oceans form?",
  "In two sentences, what protects Earth's surface from solar wind?",
];

async function ask(question: string): Promise<void> {
  const prompt = `<article>\n${ARTICLE}\n</article>\n\n${question}`;

  const start = performance.now();
  const reply = await chat([{ role: 'user', content: prompt }], { maxTokens: MAX_TOKENS });
  const seconds = (performance.now() - start) / 1000;

  const { input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens } = reply.usage;
  console.log(reply.text);
  console.log(
    `\ninput ${input_tokens}, cache write ${cache_creation_input_tokens}, cache read ${cache_read_input_tokens}, ` +
      `output ${output_tokens}, ${seconds.toFixed(2)}s, cost $${costUsd(reply.usage).toFixed(6)}`,
  );
}

try {
  for (const [index, question] of QUESTIONS.entries()) {
    console.log(`=== request ${index + 1}: ${question}\n`);
    await ask(question);
    console.log();
  }
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
