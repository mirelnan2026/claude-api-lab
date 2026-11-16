import Anthropic from '@anthropic-ai/sdk';
import { client, costUsd, describeError, extractText, MAX_TOKENS, MODEL } from '../lib.js';

type Messages = Anthropic.MessageParam[];

function addUserMessage(messages: Messages, text: string): void {
  messages.push({ role: 'user', content: text });
}

function addAssistantMessage(messages: Messages, text: string): void {
  messages.push({ role: 'assistant', content: text });
}

// The API keeps no state: every call sends the whole history.
async function chat(messages: Messages): Promise<{ text: string; usage: Anthropic.Usage }> {
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    messages,
  });

  return { text: extractText(message), usage: message.usage };
}

// One full turn: add the user message, call the API, store the reply in the history.
async function say(messages: Messages, text: string) {
  addUserMessage(messages, text);
  const response = await chat(messages);
  addAssistantMessage(messages, response.text);
  return response;
}

function printTurn(label: string, response: Awaited<ReturnType<typeof chat>>): void {
  console.log(`[${label}] ${response.text}`);
  console.log(
    `   ${response.usage.input_tokens} in / ${response.usage.output_tokens} out, $${costUsd(response.usage).toFixed(6)}\n`,
  );
}

// Every experiment starts from its own empty history.
const experiments: Record<string, () => Promise<void>> = {
  // Default: a two-turn conversation. The follow-up only makes sense with the history.
  conversation: async () => {
    const messages: Messages = [];
    printTurn('turn 1', await say(messages, 'What is quantum computing? Answer in one sentence.'));
    printTurn('turn 2', await say(messages, 'Add another fact about it, in one sentence.'));
  },

  // Same follow-up as above, but without the history: Claude has nothing to refer to.
  stateless: async () => {
    printTurn('no history', await chat([{ role: 'user', content: 'Add another fact about it, in one sentence.' }]));
  },

  // Input tokens grow every turn because the history is resent each time.
  growth: async () => {
    const questions = [
      'What is quantum computing? One short sentence.',
      'Name one famous quantum algorithm. One short sentence.',
      'Who invented it? One short sentence.',
      'What problem does it solve? One short sentence.',
      'Why is it faster than classical methods? One short sentence.',
      'Give a one-sentence summary of everything so far.',
    ];
    const messages: Messages = [];
    let total = 0;
    const rows = [];
    for (const [index, question] of questions.entries()) {
      const { usage } = await say(messages, question);
      const cost = costUsd(usage);
      total += cost;
      rows.push({
        turn: index + 1,
        input: usage.input_tokens,
        output: usage.output_tokens,
        cost: cost.toFixed(6),
        total: total.toFixed(6),
      });
    }
    console.table(rows);
  },

  // Two user messages in a row.
  'two-users': async () => {
    const messages: Messages = [];
    addUserMessage(messages, 'What is quantum computing?');
    addUserMessage(messages, 'Answer in one sentence.');
    printTurn('two user messages', await chat(messages));
  },

  // History that starts with an assistant message.
  'assistant-first': async () => {
    const messages: Messages = [];
    addAssistantMessage(messages, 'Quantum computing uses qubits.');
    addUserMessage(messages, 'Add another fact about it, in one sentence.');
    printTurn('assistant first', await chat(messages));
  },
};

// Run: npx tsx --env-file=.env stage-1-api/02-multi-turn/index.ts [experiment]
const name = process.argv[2] ?? 'conversation';
const experiment = experiments[name];

try {
  if (experiment) {
    await experiment();
  } else {
    console.error(`Unknown experiment "${name}". Options: ${Object.keys(experiments).join(', ')}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
