import { client, costUsd, describeError, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 1-api/05-streaming/index.ts
// Raw stream events first, then the stream helper with a short and a long answer.
//
// Call order:
//
//   rawEvents()
//      └─► client.messages.create({ stream: true })  ─► for await each event: print by event.type
//        │
//        ▼
//   streamAnswer(SHORT_PROMPT)
//        │
//        ▼
//   streamAnswer(LONG_PROMPT)
//
//   streamAnswer(prompt)
//      ├─► client.messages.stream(...)
//      ├─► stream.on('text')            print each chunk, remember the time of the first one
//      └─► stream.finalMessage()        print stop_reason, usage, first chunk and total time
//        │
//        ▼
//   on error: describeError(error)

const MAX_TOKENS = 300;

const SHORT_PROMPT = 'Write a 1 sentence description of a fake database';
const LONG_PROMPT = 'Write a description of a fake database in about 150 words';

// 1. Raw events: with `stream: true` the call returns an async iterable of events.
async function rawEvents(): Promise<void> {
  const events = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    messages: [{ role: 'user', content: SHORT_PROMPT }],
    stream: true,
  });

  for await (const event of events) {
    // `type` tells which kind of event it is, so each case can read its own fields.
    switch (event.type) {
      case 'message_start':
        console.log(event.type, `input_tokens=${event.message.usage.input_tokens}`);
        break;
      case 'content_block_delta':
        if (event.delta.type === 'text_delta') {
          console.log(event.type, JSON.stringify(event.delta.text));
        }
        break;
      case 'message_delta':
        console.log(event.type, `stop_reason=${event.delta.stop_reason}`, `output_tokens=${event.usage.output_tokens}`);
        break;
      default:
        console.log(event.type);
    }
  }
}

// 2. Simplified interface: text chunks as they arrive, then the assembled message.
// 3. Timing: time to the first chunk versus time to the complete answer.
async function streamAnswer(prompt: string): Promise<void> {
  const start = performance.now();
  let firstChunkMs: number | undefined;

  const stream = client.messages.stream({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    messages: [{ role: 'user', content: prompt }],
  });

  stream.on('text', (text) => {
    if (firstChunkMs === undefined) firstChunkMs = performance.now() - start;
    process.stdout.write(text);
  });

  const message = await stream.finalMessage();
  const totalMs = performance.now() - start;
  const { usage } = message;

  console.log(`\n\nstop_reason: ${message.stop_reason}`);
  console.log(`usage: ${usage.input_tokens} in / ${usage.output_tokens} out, $${costUsd(usage).toFixed(6)}`);
  console.log(`first chunk: ${Math.round(firstChunkMs ?? totalMs)} ms, total: ${Math.round(totalMs)} ms`);
}

try {
  console.log('--- raw events');
  await rawEvents();

  console.log('\n--- stream helper, short answer');
  await streamAnswer(SHORT_PROMPT);

  console.log('\n--- stream helper, long answer');
  await streamAnswer(LONG_PROMPT);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
