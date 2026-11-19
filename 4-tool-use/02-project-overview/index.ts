import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 4-tool-use/02-project-overview/index.ts
// Checks one limitation from the lesson: Claude is not reliable at date arithmetic.
// For each duration, Claude's date is compared with the date our code calculates.
//
// Call order:
//
//   for each duration, one after another:
//      ├─► askClaude(now, duration)        Claude's date, from <current_datetime> + the question
//      │      └─► chat([prompt])
//      └─► addDuration(now, duration)      the correct date, calculated with Date
//             print both and whether they match
//        │
//        ▼
//   print the number of matches and the total cost
//        │
//        ▼
//   on error: describeError(error)

// The answer is a single date, so a few tokens are enough.
const MAX_TOKENS = 20;

type Duration = { amount: number; unit: 'days' | 'hours' };

const DURATIONS: Duration[] = [
  { amount: 10, unit: 'days' },
  { amount: 100, unit: 'days' },
  { amount: 1000, unit: 'days' },
  { amount: 2500, unit: 'hours' },
];

async function askClaude(now: Date, duration: Duration): Promise<{ date: string; cost: number }> {
  const prompt = `
<current_datetime>${now.toISOString()}</current_datetime>

What is the date ${duration.amount} ${duration.unit} after the current datetime above, in UTC?
Reply with only the date in YYYY-MM-DD format, no explanation.
`;
  const { text, usage } = await chat([{ role: 'user', content: prompt }], { maxTokens: MAX_TOKENS });
  return { date: text.trim(), cost: costUsd(usage) };
}

// The calculation the add_duration_to_datetime tool will do later in the module.
// UTC methods, so a daylight saving change cannot shift the result by an hour.
function addDuration(now: Date, duration: Duration): string {
  const result = new Date(now.getTime());
  if (duration.unit === 'days') {
    result.setUTCDate(result.getUTCDate() + duration.amount);
  } else {
    result.setTime(result.getTime() + duration.amount * 60 * 60 * 1000);
  }
  return result.toISOString().slice(0, 10);
}

try {
  const now = new Date();
  console.log(`Current datetime: ${now.toISOString()}\n`);

  let matches = 0;
  let cost = 0;

  for (const duration of DURATIONS) {
    const claude = await askClaude(now, duration);
    const correct = addDuration(now, duration);
    const match = claude.date === correct;

    if (match) matches++;
    cost += claude.cost;
    console.log(`+${duration.amount} ${duration.unit}: Claude ${claude.date}, correct ${correct} ${match ? 'OK' : 'WRONG'}`);
  }

  console.log(`\n${matches} of ${DURATIONS.length} correct, total cost: $${cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
