import { chat, costUsd, describeError, type Messages } from '../../lib.js';

// Run: npx tsx --env-file=.env 1-api/03-system-prompt/index.ts
// The same question without a system prompt, with a weak one and with a full one, then a follow-up.
//
// Call order:
//
//   show('no system prompt', firstTurn)
//        │
//        ▼
//   show('weak system prompt', firstTurn, 'patient math tutor')
//        │
//        ▼
//   show('tutor system prompt', firstTurn, TUTOR)       returns the hint
//        │
//        ▼
//   show('follow-up, no system prompt', [question, hint, follow-up])
//
//   show(label, messages, system?)
//      └─► chat(messages, { system })  ─► print usage, cost and text
//        │
//        ▼
//   on error: describeError(error)

const MAX_TOKENS = 300;

const QUESTION = 'How do I solve 5x + 2 = 3 for x?';

const TUTOR = `
You are a patient math tutor.
Do not directly answer a student's questions.
Guide them to a solution step by step.
`;

async function show(label: string, messages: Messages, system?: string): Promise<string> {
  const { text, usage } = await chat(messages, { maxTokens: MAX_TOKENS, system });
  console.log(`[${label}] ${usage.input_tokens} in / ${usage.output_tokens} out, $${costUsd(usage).toFixed(6)}`);
  console.log(`${text}\n`);
  return text;
}

const firstTurn: Messages = [{ role: 'user', content: QUESTION }];

try {
  await show('no system prompt', firstTurn);
  await show('weak system prompt', firstTurn, 'patient math tutor');
  const hint = await show('tutor system prompt', firstTurn, TUTOR);

  // The API does not store the system prompt: this follow-up is sent without it.
  await show('follow-up, no system prompt', [
    ...firstTurn,
    { role: 'assistant', content: hint },
    { role: 'user', content: 'I think I should subtract 2 from both sides first.' },
  ]);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
