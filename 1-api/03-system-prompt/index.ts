import { chat, costUsd, Messages } from '../../lib.js';

const MAX_TOKENS = 300;

const QUESTION = 'How do I solve 5x + 2 = 3 for x?';

const TUTOR = `
You are a patient math tutor.
Do not directly answer a student's questions.
Guide them to a solution step by step.
`;

async function show(label: string, messages: Messages, system?: string): Promise<string> {
  const { text, usage } = await chat(messages, MAX_TOKENS, system);
  console.log(`[${label}] ${usage.input_tokens} in / ${usage.output_tokens} out, $${costUsd(usage).toFixed(6)}`);
  console.log(`${text}\n`);
  return text;
}

const firstTurn: Messages = [{ role: 'user', content: QUESTION }];

await show('no system prompt', firstTurn);
await show('weak system prompt', firstTurn, 'patient math tutor');
const hint = await show('tutor system prompt', firstTurn, TUTOR);

// The system prompt is not stored by the API: this follow-up is sent without it.
await show('follow-up, no system prompt', [
  ...firstTurn,
  { role: 'assistant', content: hint },
  { role: 'user', content: 'I think I should subtract 2 from both sides first.' },
]);
