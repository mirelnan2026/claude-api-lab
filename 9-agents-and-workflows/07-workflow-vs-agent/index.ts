import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 9-agents-and-workflows/07-workflow-vs-agent/index.ts
// The reminder task of 05-agents-tools and 06-environment-inspection as a workflow instead of an agent.
// Claude does the one thing code cannot do well, reading the request; code does the date arithmetic.
// Each request is one call to Claude, with no tools and no loop.
//
// Call order:
//
//   for each request in REQUESTS:
//      ├─► extract(request)               chat() with prefill + stop sequence: { content, weekday }
//      │      └─► check weekday is one of WEEKDAYS, or throw
//      ├─► nextWeekday(today, weekday)    no LLM: the first such day after today
//      └─► setReminder(content, date)     prints the reminder
//        │
//        ▼
//   print the total cost
//        │
//        ▼
//   on error: describeError(error)

// The JSON object is about 20 tokens.
const MAX_TOKENS = 60;

const REQUESTS = [
  'Set a reminder to go to the gym next Wednesday.',
  'Remind me to call mom on Monday.',
  'Dentist appointment on Friday, please remind me.',
];

// Index = getUTCDay() value, Sunday first.
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

type Extracted = { content: string; weekday: string };

async function extract(request: string): Promise<{ extracted: Extracted; cost: number }> {
  const prompt = `Extract the reminder from the request below.
<request>${request}</request>

Reply with a JSON object: "content" (what to remind the user about, a few words)
and "weekday" (the day of the week, one of ${WEEKDAYS.join(', ')}).`;

  const { text, stopReason, usage } = await chat(
    [
      { role: 'user', content: prompt },
      // Prefill + stop sequence: the object comes back as bare JSON.
      { role: 'assistant', content: '```json' },
    ],
    { maxTokens: MAX_TOKENS, stopSequences: ['```'] },
  );

  if (stopReason === 'max_tokens') throw new Error(`Extraction was cut off at max_tokens (${MAX_TOKENS})`);

  const extracted = JSON.parse(text) as Extracted;
  // The code below trusts the weekday, so it is checked here.
  if (!WEEKDAYS.includes(extracted.weekday)) throw new Error(`Unknown weekday in ${text}`);
  return { extracted, cost: costUsd(usage) };
}

// The first date after today that falls on the weekday: 1 to 7 days ahead, never today.
function nextWeekday(today: Date, weekday: string): Date {
  const daysAhead = (WEEKDAYS.indexOf(weekday) - today.getUTCDay() + 7) % 7 || 7;
  return new Date(today.getTime() + daysAhead * 24 * 60 * 60 * 1000);
}

function setReminder(content: string, date: Date): void {
  const day = date.toISOString().slice(0, 10);
  const weekday = WEEKDAYS[date.getUTCDay()];
  console.log(`  >>> Setting the following reminder for ${day} (${weekday}): ${content}`);
}

try {
  // Today's local calendar date, at midnight UTC, so the arithmetic is not shifted by a time zone.
  const now = new Date();
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  console.log(`today: ${today.toISOString().slice(0, 10)} (${WEEKDAYS[today.getUTCDay()]})\n`);

  let cost = 0;
  for (const request of REQUESTS) {
    console.log(request);
    const { extracted, cost: requestCost } = await extract(request);
    cost += requestCost;
    setReminder(extracted.content, nextWeekday(today, extracted.weekday));
  }

  console.log(`\n${REQUESTS.length} calls to Claude, total cost: $${cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
