import { chat, type ChatReply, costUsd, describeError, type Messages } from '../../lib.js';

// Run: npx tsx --env-file=.env 1-api/02-multi-turn/index.ts [experiment]
// No argument runs "conversation". Every experiment starts from its own empty history.
//
// Call order:
//
//   experiments[name]()                default: conversation
//      ├─ conversation    ─► say() ×2 ─► printTurn()
//      ├─ stateless       ─► chat(follow-up only) ─► printTurn()
//      ├─ growth          ─► say() ×6 ─► console.table(rows)
//      ├─ two-users       ─► addUserMessage() ×2 ─► chat() ─► printTurn()
//      └─ assistant-first ─► addAssistantMessage() ─► addUserMessage() ─► chat() ─► printTurn()
//
//   say(messages, text)                one full turn
//      ├─► addUserMessage(messages, text)
//      ├─► chat(messages)
//      └─► addAssistantMessage(messages, reply.text)
//        │
//        ▼
//   on error: describeError(error)

const MAX_TOKENS = 300;

const FOLLOW_UP = 'Add another fact about it, in one sentence.';

function addUserMessage(messages: Messages, text: string): void {
  messages.push({ role: 'user', content: text });
}

function addAssistantMessage(messages: Messages, text: string): void {
  messages.push({ role: 'assistant', content: text });
}

// One full turn: add the user message, call the API, store the reply in the history.
async function say(messages: Messages, text: string): Promise<ChatReply> {
  addUserMessage(messages, text);
  const reply = await chat(messages, { maxTokens: MAX_TOKENS });
  addAssistantMessage(messages, reply.text);
  return reply;
}

function printTurn(label: string, reply: ChatReply): void {
  const { input_tokens, output_tokens } = reply.usage;
  console.log(`[${label}] ${reply.text}`);
  console.log(`   ${input_tokens} in / ${output_tokens} out, $${costUsd(reply.usage).toFixed(6)}\n`);
}

const experiments: Record<string, () => Promise<void>> = {
  // A two-turn conversation. The follow-up only makes sense with the history.
  conversation: async () => {
    const messages: Messages = [];
    printTurn('turn 1', await say(messages, 'What is quantum computing? Answer in one sentence.'));
    printTurn('turn 2', await say(messages, FOLLOW_UP));
  },

  // Same follow-up, but without the history: Claude has nothing to refer to.
  stateless: async () => {
    printTurn('no history', await chat([{ role: 'user', content: FOLLOW_UP }], { maxTokens: MAX_TOKENS }));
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
    const rows = [];
    let total = 0;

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
    printTurn('two user messages', await chat(messages, { maxTokens: MAX_TOKENS }));
  },

  // A history that starts with an assistant message.
  'assistant-first': async () => {
    const messages: Messages = [];
    addAssistantMessage(messages, 'Quantum computing uses qubits.');
    addUserMessage(messages, FOLLOW_UP);
    printTurn('assistant first', await chat(messages, { maxTokens: MAX_TOKENS }));
  },
};

const name = process.argv[2] ?? 'conversation';

try {
  const experiment = experiments[name];
  if (!experiment) throw new Error(`Unknown experiment "${name}". Options: ${Object.keys(experiments).join(', ')}`);
  await experiment();
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
