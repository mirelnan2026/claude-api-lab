import Anthropic from '@anthropic-ai/sdk';
import { client, costUsd, describeError, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 4-tool-use/10-fine-grained/index.ts
// Streams the arguments of a tool call twice: with the default buffering, where the API validates each
// top-level key before sending its chunks, and with eager_input_streaming, where chunks arrive as they
// are generated and the JSON is not validated. The tool is never run: only the arguments matter here.
//
// Call order:
//
//   streamToolInput('default', saveArticleSchema)
//        │
//        ▼
//   streamToolInput('eager', { ...saveArticleSchema, eager_input_streaming: true })
//
//   streamToolInput(label, tool)
//      ├─► client.messages.stream({ tools: [tool], tool_choice: save_article })
//      ├─► stream.on('inputJson')     time and length of each non-empty chunk, keep the raw JSON
//      ├─► stream.finalMessage()      stop_reason and usage
//      ├─► JSON.parse(raw JSON)       in try/catch: with eager streaming the JSON may be invalid
//      └─► print the chunk timeline, chunk count, first chunk and total time
//        │
//        ▼
//   print both summaries side by side
//        │
//        ▼
//   on error: describeError(error)

const MAX_TOKENS = 300;

const PROMPT = 'Write and save a short article abstract (about 60 words) about vector databases.';

// The lesson's example: one top-level string and one nested object, so the buffering per key is visible.
const saveArticleSchema: Anthropic.Tool = {
  name: 'save_article',
  description: 'Saves an article abstract together with its metadata. Use it to store an abstract you have written.',
  input_schema: {
    type: 'object',
    properties: {
      abstract: { type: 'string', description: 'The article abstract.' },
      meta: {
        type: 'object',
        properties: {
          word_count: { type: 'integer', description: 'Number of words in the abstract.' },
          review: { type: 'string', description: 'A one sentence review of the abstract.' },
        },
        required: ['word_count', 'review'],
      },
    },
    required: ['abstract', 'meta'],
  },
};

type Chunk = { ms: number; length: number };
type Summary = { label: string; chunks: number; firstChunkMs: number; totalMs: number; validJson: boolean };

async function streamToolInput(label: string, tool: Anthropic.Tool): Promise<Summary> {
  const start = performance.now();
  const chunks: Chunk[] = [];
  let rawJson = '';

  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    messages: [{ role: 'user', content: PROMPT }],
    tools: [tool],
    // Forces a call to save_article, so every run streams tool arguments and no text.
    tool_choice: { type: 'tool', name: 'save_article' },
  });

  // partialJson is the new piece of text; the snapshot (not used here) is everything so far, parsed leniently.
  stream.on('inputJson', (partialJson) => {
    // The first event of a tool call carries an empty string; it is not a piece of the arguments.
    if (partialJson === '') return;
    chunks.push({ ms: performance.now() - start, length: partialJson.length });
    rawJson += partialJson;
  });

  const message = await stream.finalMessage();
  const totalMs = performance.now() - start;

  // Our own parse of the raw text: with eager_input_streaming the API no longer guarantees valid JSON.
  let validJson = true;
  try {
    const input = JSON.parse(rawJson) as { abstract?: string; meta?: { word_count?: number; review?: string } };
    console.log(`abstract: ${input.abstract}`);
    console.log(`meta: ${JSON.stringify(input.meta)}`);
  } catch (error) {
    validJson = false;
    console.log(`invalid JSON from the tool call: ${describeError(error)}`);
    console.log(`raw: ${rawJson}`);
  }

  console.log(`stop_reason: ${message.stop_reason}, $${costUsd(message.usage).toFixed(6)}`);
  console.log('chunks (ms: length):');
  console.log('  ' + chunks.map((chunk) => `${Math.round(chunk.ms)}:${chunk.length}`).join('  '));

  return {
    label,
    chunks: chunks.length,
    firstChunkMs: chunks[0]?.ms ?? totalMs,
    totalMs,
    validJson,
  };
}

try {
  console.log('--- default (buffered and validated per top-level key)');
  const buffered = await streamToolInput('default', saveArticleSchema);

  console.log('\n--- eager_input_streaming: true');
  const eager = await streamToolInput('eager', { ...saveArticleSchema, eager_input_streaming: true });

  console.log('\nvariant   chunks   first chunk   total     valid JSON');
  for (const summary of [buffered, eager]) {
    console.log(
      `${summary.label.padEnd(10)}${String(summary.chunks).padEnd(9)}` +
        `${`${Math.round(summary.firstChunkMs)} ms`.padEnd(14)}${`${Math.round(summary.totalMs)} ms`.padEnd(10)}` +
        `${summary.validJson}`,
    );
  }
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
