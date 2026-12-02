import { readFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 6-features/03-pdf/index.ts
// A PDF in a user message: a document block (base64) next to a text block, like an image block.
// First a one-sentence summary, then a question that the text alone cannot answer:
// the photo on the first page and the data in the infobox.
// earth.pdf comes from the course download (earth.zip): four pages of the Wikipedia article "Earth".
//
// Call order:
//
//   ask(SUMMARY_PROMPT)
//      ├─► documentBlock(PDF_FILE)              file -> base64 document block
//      ├─► chat([{ document block, text block }])
//      └─► print answer, usage and cost
//        │
//        ▼
//   ask(VISUAL_PROMPT)                           same steps
//        │
//        ▼
//   on error: describeError(error)

// Room for a short description and a list of infobox values.
const MAX_TOKENS = 500;

const PDF_FILE = 'earth.pdf';

const SUMMARY_PROMPT = 'Summarize the document in one sentence.';

const VISUAL_PROMPT = `Answer from the document:
1. Describe the photo on the first page in two sentences.
2. List the values from the infobox or any table in the document, one per line.`;

function documentBlock(fileName: string): Anthropic.DocumentBlockParam {
  // The path is relative to this file, so the script works from any working directory.
  const fileBytes = readFileSync(new URL(`./${fileName}`, import.meta.url)).toString('base64');
  return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: fileBytes } };
}

async function ask(prompt: string): Promise<void> {
  const reply = await chat([{ role: 'user', content: [documentBlock(PDF_FILE), { type: 'text', text: prompt }] }], {
    maxTokens: MAX_TOKENS,
  });

  console.log(reply.text);
  // Each page counts twice: as extracted text and as an image of the page.
  console.log(`\nusage: ${reply.usage.input_tokens} in / ${reply.usage.output_tokens} out, cost $${costUsd(reply.usage).toFixed(6)}`);
}

try {
  console.log('=== summary\n');
  await ask(SUMMARY_PROMPT);

  console.log('\n=== photo and infobox\n');
  await ask(VISUAL_PROMPT);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
