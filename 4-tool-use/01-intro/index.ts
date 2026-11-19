import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 4-tool-use/01-intro/index.ts
// The same question twice: once with only Claude's training data, once with the current date added by our code.
// The second call does steps 3 and 4 of the tool use flow by hand: our code fetches the data and sends it to Claude.
//
// Call order:
//
//   ask('without data', QUESTION)                  Claude has no access to the current date
//        │
//        ▼
//   new Date().toISOString()                       our code fetches the data (a free local "tool")
//        │
//        ▼
//   ask('with data', <current_date> + QUESTION)    Claude answers from the data we sent
//        │
//        ▼
//   print the total cost
//
//   ask(label, prompt)
//      └─► chat([prompt])  ─► print the answer
//        │
//        ▼
//   on error: describeError(error)

const MAX_TOKENS = 100;

const QUESTION = "What is today's date and what day of the week is it?";

async function ask(label: string, prompt: string): Promise<number> {
  const { text, usage } = await chat([{ role: 'user', content: prompt }], { maxTokens: MAX_TOKENS });
  console.log(`[${label}]\n${text}\n`);
  return costUsd(usage);
}

try {
  let cost = await ask('without data', QUESTION);

  // Here our code decides up front which data to send. With tool use, Claude asks for it when it needs it.
  const prompt = `
<current_date>${new Date().toISOString()}</current_date>

${QUESTION}
`;
  cost += await ask('with data', prompt);

  console.log(`Total cost: $${cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
