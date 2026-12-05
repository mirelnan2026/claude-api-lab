import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 9-agents-and-workflows/01-evaluator-optimizer/index.ts
// The evaluator-optimizer pattern: a producer call writes a tagline, a grader call checks it against fixed
// criteria, and the grader's feedback goes back to the producer until the tagline is accepted or the
// iterations run out. The producer never sees the criteria, only the task and the last feedback.
//
// Call order:
//
//   for each iteration, up to MAX_ITERATIONS:
//      ├─► produce(TASK, feedback)          chat(): the tagline, with the last feedback if there is one
//      └─► grade(tagline)                   chat() with prefill + stop sequence: { accepted, feedback }
//             └─► accepted? stop the loop
//        │
//        ▼
//   print the final tagline and the total cost
//        │
//        ▼
//   on error: describeError(error)

// A tagline and a short JSON verdict are both well under this.
const MAX_TOKENS = 100;

// Upper bound on producer + grader rounds, so the loop (and its cost) always ends.
const MAX_ITERATIONS = 3;

const TASK = 'a reusable water bottle that keeps drinks cold for 24 hours';

const CRITERIA = `- At most 8 words.
- Names one concrete benefit of the product.
- No exclamation marks.`;

type Verdict = { accepted: boolean; feedback: string };

async function produce(task: string, feedback: string | null): Promise<{ tagline: string; cost: number }> {
  let prompt = `Write one marketing tagline for ${task}. Reply with the tagline only.`;
  if (feedback) prompt += `\n\nYour previous tagline was rejected. Fix it using this feedback:\n${feedback}`;

  const { text, usage } = await chat([{ role: 'user', content: prompt }], { maxTokens: MAX_TOKENS });
  return { tagline: text.trim(), cost: costUsd(usage) };
}

async function grade(tagline: string): Promise<{ verdict: Verdict; cost: number }> {
  const prompt = `You grade marketing taglines against these criteria:
${CRITERIA}

<tagline>${tagline}</tagline>

Reply with a JSON object: "accepted" (true only if every criterion is met) and "feedback"
(one sentence on what to change, or an empty string when accepted).`;

  const { text, stopReason, usage } = await chat(
    [
      { role: 'user', content: prompt },
      // Prefill + stop sequence: the verdict comes back as bare JSON.
      { role: 'assistant', content: '```json' },
    ],
    { maxTokens: MAX_TOKENS, stopSequences: ['```'] },
  );

  if (stopReason === 'max_tokens') throw new Error(`Verdict was cut off at max_tokens (${MAX_TOKENS})`);

  const verdict = JSON.parse(text) as Verdict;
  if (typeof verdict.accepted !== 'boolean') throw new Error(`Verdict has no boolean "accepted": ${text}`);
  return { verdict, cost: costUsd(usage) };
}

try {
  let feedback: string | null = null;
  let tagline = '';
  let accepted = false;
  let cost = 0;

  for (let iteration = 1; iteration <= MAX_ITERATIONS && !accepted; iteration++) {
    const produced = await produce(TASK, feedback);
    tagline = produced.tagline;
    const graded = await grade(tagline);
    cost += produced.cost + graded.cost;

    accepted = graded.verdict.accepted;
    feedback = graded.verdict.feedback;
    console.log(`iteration ${iteration}: "${tagline}"`);
    console.log(`  ${accepted ? 'accepted' : `rejected: ${feedback}`}`);
  }

  console.log(`\nfinal (${accepted ? 'accepted' : 'not accepted after the last iteration'}): "${tagline}"`);
  console.log(`total cost: $${cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
