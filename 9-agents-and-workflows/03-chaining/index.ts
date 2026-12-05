import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 9-agents-and-workflows/03-chaining/index.ts
// The chaining pattern on the long prompt problem: the first request writes an article under several
// constraints, plain code checks the draft, and a second request only revises it against the constraints.
// The same check runs on the revised article, so the two versions can be compared.
//
// Call order:
//
//   writeDraft()                 chat(): the article, with every constraint in one prompt
//        │
//        ▼
//   checkArticle(draft)          no LLM: count emojis and mentions of an AI author
//        │
//        ▼
//   revise(draft)                chat(): targeted revision steps, the draft as input
//        │
//        ▼
//   checkArticle(revised)        the same check on the revised article
//        │
//        ▼
//   print both versions, both checks and the total cost
//        │
//        ▼
//   on error: describeError(error)

// An article of about 120 words is around 170 tokens; the limit leaves room for a longer reply.
const MAX_TOKENS = 300;

const DRAFT_PROMPT = `Write a short article (about 120 words) about functions in Python for a friendly blog for beginners.
- Do not mention that it was written by an AI.
- Do not use emojis.
- Avoid cliched or overly casual language.
- Write in a professional, technical tone.`;

const REVISION_STEPS = `Revise the article provided below. Follow these steps to rewrite the article:
1. Identify any location where the text identifies the author as an AI and remove them.
2. Find and remove all emojis.
3. Locate any cringey writing and replace it with text that would be written by a technical writer.
Reply with the revised article only.`;

type Check = { emojis: number; aiMentions: string[] };

// Code checks between the two requests: what a regex can find, no model needed.
function checkArticle(text: string): Check {
  const emojis = text.match(/\p{Extended_Pictographic}/gu) ?? [];
  const aiMentions = text.match(/\b(AI|assistant|language model)\b/gi) ?? [];
  return { emojis: emojis.length, aiMentions };
}

function printCheck(label: string, check: Check): void {
  const mentions = check.aiMentions.length > 0 ? check.aiMentions.join(', ') : 'none';
  console.log(`check ${label}: ${check.emojis} emojis, AI mentions: ${mentions}`);
}

async function writeDraft(): Promise<{ text: string; cost: number }> {
  const { text, stopReason, usage } = await chat([{ role: 'user', content: DRAFT_PROMPT }], { maxTokens: MAX_TOKENS });
  if (stopReason === 'max_tokens') throw new Error(`Draft was cut off at max_tokens (${MAX_TOKENS})`);
  return { text: text.trim(), cost: costUsd(usage) };
}

async function revise(draft: string): Promise<{ text: string; cost: number }> {
  const prompt = `${REVISION_STEPS}\n\n<article>\n${draft}\n</article>`;
  const { text, stopReason, usage } = await chat([{ role: 'user', content: prompt }], { maxTokens: MAX_TOKENS });
  if (stopReason === 'max_tokens') throw new Error(`Revision was cut off at max_tokens (${MAX_TOKENS})`);
  return { text: text.trim(), cost: costUsd(usage) };
}

try {
  const draft = await writeDraft();
  console.log(`=== draft\n${draft.text}\n`);
  printCheck('draft', checkArticle(draft.text));

  const revised = await revise(draft.text);
  console.log(`\n=== revised\n${revised.text}\n`);
  printCheck('revised', checkArticle(revised.text));

  console.log(`\ntotal cost: $${(draft.cost + revised.cost).toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
