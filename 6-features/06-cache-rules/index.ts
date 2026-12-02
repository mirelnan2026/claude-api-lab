import { readFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { chat, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 6-features/06-cache-rules/index.ts
// The rules of prompt caching, each checked with two requests:
//   1. below the minimum: the text article (about 3,300 tokens) has a breakpoint, but nothing is cached;
//   2. above the minimum: the PDF (about 9,600 tokens) is written to the cache, then read from it;
//   3. invalidation: one changed word before the breakpoint writes the cache again.
// The question always comes after the breakpoint, so it can change without breaking the cache.
//
// Call order:
//
//   step 1: ask([article text + breakpoint, question]) ×2
//        │
//        ▼
//   step 2: ask([PDF + breakpoint, question A])
//           ask([PDF + breakpoint, question B])
//        │
//        ▼
//   step 3: ask([intro, PDF + breakpoint, question])
//           ask([intro + "please", PDF + breakpoint, question])
//      each ask:
//      ├─► chat([{ role: 'user', content: blocks }])
//      └─► print input, cache write, cache read tokens, duration and cost with cache prices
//        │
//        ▼
//   on error: describeError(error)

// Short answers: the input side is what this exercise measures.
const MAX_TOKENS = 100;

// USD per 1M tokens for claude-haiku-4-5. costUsd in lib.ts knows only input and output,
// so the cache prices live here: a write costs 1.25x the input price, a read 0.1x.
const PRICING = { input: 1, cacheWrite: 1.25, cacheRead: 0.1, output: 5 };

// A cache breakpoint: the work for everything up to and including this block is cached.
const BREAKPOINT: Anthropic.CacheControlEphemeral = { type: 'ephemeral' };

const ARTICLE_TEXT = readFileSync(new URL('../04-citations/earth.txt', import.meta.url), 'utf-8');
const PDF_BYTES = readFileSync(new URL('../03-pdf/earth.pdf', import.meta.url)).toString('base64');

const QUESTION_A = "In one sentence, how did Earth's atmosphere and oceans form?";
const QUESTION_B = "In one sentence, what protects Earth's surface from solar wind?";

// Longhand text block with a breakpoint: the shorthand string content has no place for cache_control.
const articleBlock: Anthropic.TextBlockParam = { type: 'text', text: ARTICLE_TEXT, cache_control: BREAKPOINT };

const pdfBlock: Anthropic.DocumentBlockParam = {
  type: 'document',
  source: { type: 'base64', media_type: 'application/pdf', data: PDF_BYTES },
  cache_control: BREAKPOINT,
};

function question(text: string): Anthropic.TextBlockParam {
  return { type: 'text', text };
}

function costWithCache(usage: Anthropic.Usage): number {
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const cacheRead = usage.cache_read_input_tokens ?? 0;
  return (
    (usage.input_tokens * PRICING.input +
      cacheWrite * PRICING.cacheWrite +
      cacheRead * PRICING.cacheRead +
      usage.output_tokens * PRICING.output) /
    1_000_000
  );
}

async function ask(label: string, blocks: Anthropic.ContentBlockParam[]): Promise<void> {
  const start = performance.now();
  const reply = await chat([{ role: 'user', content: blocks }], { maxTokens: MAX_TOKENS });
  const seconds = (performance.now() - start) / 1000;

  const { input_tokens, cache_creation_input_tokens, cache_read_input_tokens } = reply.usage;
  console.log(
    `${label}: input ${input_tokens}, cache write ${cache_creation_input_tokens}, cache read ${cache_read_input_tokens}, ` +
      `${seconds.toFixed(2)}s, cost $${costWithCache(reply.usage).toFixed(6)}`,
  );
}

try {
  console.log('=== 1. below the minimum (4,096 tokens on claude-haiku-4-5)');
  await ask('text, first ', [articleBlock, question(QUESTION_A)]);
  await ask('text, second', [articleBlock, question(QUESTION_A)]);

  console.log('\n=== 2. above the minimum, different questions after the breakpoint');
  await ask('pdf, question A', [pdfBlock, question(QUESTION_A)]);
  await ask('pdf, question B', [pdfBlock, question(QUESTION_B)]);

  console.log('\n=== 3. one word changed before the breakpoint');
  await ask('"Here is an article:"        ', [question('Here is an article:'), pdfBlock, question(QUESTION_A)]);
  await ask('"Here is an article, please:"', [question('Here is an article, please:'), pdfBlock, question(QUESTION_A)]);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
