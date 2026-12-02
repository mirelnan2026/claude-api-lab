import { readFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 6-features/04-citations/index.ts
// Citations: a document block with a title and citations enabled. The answer comes back split into
// text blocks, and each block based on the document lists the exact source text it relies on.
// The same question is asked about the PDF (citations by page) and about its text (citations by character).
// earth.pdf is the one in ../03-pdf; earth.txt was extracted from it once with `pdftotext`.
//
// Call order:
//
//   ask(pdfDocument())                           document block: base64 PDF, title, citations on
//      ├─► chat([{ document block, text block }])
//      ├─► renderAnswer(message)
//      │      ├─► each text block, with [n] after it for each citation
//      │      └─► [n] location: "cited_text"     pages for a PDF, characters for plain text
//      └─► print usage and cost
//        │
//        ▼
//   ask(textDocument())                          same steps, plain text source
//        │
//        ▼
//   on error: describeError(error)

// Room for an answer of a few paragraphs; the cited text is not counted as output.
const MAX_TOKENS = 600;

const QUESTION = "How did Earth's atmosphere and oceans form?";

function pdfDocument(): Anthropic.DocumentBlockParam {
  const fileBytes = readFileSync(new URL('../03-pdf/earth.pdf', import.meta.url)).toString('base64');
  return {
    type: 'document',
    source: { type: 'base64', media_type: 'application/pdf', data: fileBytes },
    title: 'earth.pdf',
    citations: { enabled: true },
  };
}

function textDocument(): Anthropic.DocumentBlockParam {
  const articleText = readFileSync(new URL('./earth.txt', import.meta.url), 'utf-8');
  return {
    type: 'document',
    source: { type: 'text', media_type: 'text/plain', data: articleText },
    title: 'earth_article',
    citations: { enabled: true },
  };
}

function renderAnswer(message: Anthropic.Message): void {
  let answer = '';
  const citationLines: string[] = [];

  for (const block of message.content) {
    if (block.type !== 'text') continue;
    answer += block.text;

    // citations is null on the text blocks that do not rely on the document.
    for (const citation of block.citations ?? []) {
      const number = citationLines.length + 1;
      answer += ` [${number}]`;

      let location: string = citation.type;
      if (citation.type === 'page_location') {
        location = `${citation.document_title} pages ${citation.start_page_number}-${citation.end_page_number}`;
      } else if (citation.type === 'char_location') {
        location = `${citation.document_title} chars ${citation.start_char_index}-${citation.end_char_index}`;
      }
      // The cited text keeps the line breaks of the source; one line reads better here.
      citationLines.push(`[${number}] ${location}: "${citation.cited_text.replace(/\s+/g, ' ').trim()}"`);
    }
  }

  console.log(answer);
  console.log('\nCitations:');
  console.log(citationLines.join('\n'));
}

async function ask(document: Anthropic.DocumentBlockParam): Promise<void> {
  const reply = await chat([{ role: 'user', content: [document, { type: 'text', text: QUESTION }] }], {
    maxTokens: MAX_TOKENS,
  });

  const textBlocks = reply.message.content.filter((block) => block.type === 'text').length;
  console.log(`stop_reason: ${reply.stopReason}, ${textBlocks} text blocks\n`);
  renderAnswer(reply.message);
  console.log(`\nusage: ${reply.usage.input_tokens} in / ${reply.usage.output_tokens} out, cost $${costUsd(reply.usage).toFixed(6)}`);
}

try {
  console.log('=== PDF source\n');
  await ask(pdfDocument());

  console.log('\n=== plain text source\n');
  await ask(textDocument());
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
