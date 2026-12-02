import { readFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { client, describeError, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 6-features/07-cache-in-action/index.ts
// Caching the tool schemas and the system prompt of a small assistant for the Earth article.
// One breakpoint goes on the last tool (on a copy, the definitions stay untouched), one on the system prompt.
// The tools are only schemas here: they are never executed, the point is what the cache does with them.
//   1. two different questions: the first request writes the cache, the second reads it;
//   2. one character changed in the system prompt: the tools alone are under the 4,096-token minimum,
//      so there is no partial read for them and the whole prefix is written again.
//
// Call order:
//
//   ask(SYSTEM, question 1)
//      ├─► toolsWithCache(TOOLS)                copy of the list, breakpoint on a copy of the last tool
//      ├─► client.messages.create({ tools, system: [text block + breakpoint], messages })
//      └─► print stop_reason, input, cache write, cache read tokens and cost
//        │
//        ▼
//   ask(SYSTEM, question 2)                      same tools and system: cache read
//        │
//        ▼
//   ask(SYSTEM_CHANGED, question 2)              one character changed: cache write
//        │
//        ▼
//   on error: describeError(error)

// Short answers: the input side is what this exercise measures.
const MAX_TOKENS = 150;

// USD per 1M tokens for claude-haiku-4-5: a cache write costs 1.25x the input price, a read 0.1x.
const PRICING = { input: 1, cacheWrite: 1.25, cacheRead: 0.1, output: 5 };

const BREAKPOINT: Anthropic.CacheControlEphemeral = { type: 'ephemeral' };

const ARTICLE = readFileSync(new URL('../04-citations/earth.txt', import.meta.url), 'utf-8');

// Answering rules for the assistant. Together with the article and the tools they pass the 4,096-token
// minimum; the article and two small tools alone stayed under it and nothing was cached.
const RULES = `Rules for every answer:
- Answer only from the article. If the article does not contain the answer, say that it does not, in one sentence.
- Keep the answer to one short sentence, with no heading, list or markdown formatting.
- Quote numbers exactly as the article writes them, with their units, and do not round them.
- When the user asks for a value in another unit, call convert_units instead of converting it yourself.
- When the user compares Earth with another planet, call get_planet_fact for the other planet.
- When the user asks where a statement comes from, call find_in_article with a short phrase from the statement.
- Never invent references, dates or names that are not in the article.
- If the question is ambiguous, answer the most likely reading and do not ask a follow-up question.
- If the question is not about Earth or the article, say that you only answer questions about the article.
- Write in plain English, for a reader with no scientific background, and explain any technical term you use.
- Prefer the most recent figure when the article gives several values for the same measure.
- Do not repeat the question in the answer, and do not start with "According to the article".`;

// The two versions of the system prompt differ by one character: "sentence." vs "sentence!".
const SYSTEM = `You answer questions about the article below in one short sentence.\n\n${RULES}\n\n<article>\n${ARTICLE}\n</article>`;
const SYSTEM_CHANGED = `You answer questions about the article below in one short sentence!\n\n${RULES}\n\n<article>\n${ARTICLE}\n</article>`;

const QUESTIONS = [
  "How did Earth's atmosphere and oceans form?",
  "What protects Earth's surface from solar wind?",
];

const TOOLS: Anthropic.Tool[] = [
  {
    name: 'convert_units',
    description:
      'Convert a numeric value between units of length, mass, temperature or speed. ' +
      'Use it when the user asks for a value from the article in a different unit than the one in the text.',
    input_schema: {
      type: 'object',
      properties: {
        value: { type: 'number', description: 'The number to convert.' },
        from_unit: { type: 'string', description: 'The unit of the value, for example "km", "kg", "°C", "km/s".' },
        to_unit: { type: 'string', description: 'The unit to convert to, for example "mi", "lb", "°F", "mph".' },
      },
      required: ['value', 'from_unit', 'to_unit'],
    },
  },
  {
    name: 'get_planet_fact',
    description:
      'Look up one physical fact about a planet of the Solar System other than Earth, ' +
      'for comparisons that the Earth article cannot answer.',
    input_schema: {
      type: 'object',
      properties: {
        planet: {
          type: 'string',
          enum: ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'],
          description: 'The planet to look up.',
        },
        fact: {
          type: 'string',
          enum: ['mean_radius_km', 'mass_kg', 'surface_gravity_m_s2', 'mean_temperature_c', 'orbital_period_days'],
          description: 'The fact to return.',
        },
      },
      required: ['planet', 'fact'],
    },
  },
  {
    name: 'find_in_article',
    description:
      'Find the passages of the Earth article that contain a phrase, and return each passage with the ' +
      'section heading above it. Use it when the user asks where a statement comes from or wants the exact wording.',
    input_schema: {
      type: 'object',
      properties: {
        phrase: { type: 'string', description: 'A short phrase to look for, for example "volcanic activity".' },
        max_results: { type: 'integer', description: 'How many passages to return at most. Defaults to 3.' },
      },
      required: ['phrase'],
    },
  },
];

// A copy of the list and of the last tool, so TOOLS itself never gets a cache_control field.
// Reordering TOOLS later then cannot leave a stale breakpoint in the middle of the list.
function toolsWithCache(tools: Anthropic.Tool[]): Anthropic.Tool[] {
  const clone = [...tools];
  const lastTool = clone[clone.length - 1];
  if (lastTool) clone[clone.length - 1] = { ...lastTool, cache_control: BREAKPOINT };
  return clone;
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

async function ask(label: string, system: string, question: string): Promise<void> {
  // chat() in lib.ts takes the system prompt as a string, which has no place for cache_control.
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    tools: toolsWithCache(TOOLS),
    system: [{ type: 'text', text: system, cache_control: BREAKPOINT }],
    messages: [{ role: 'user', content: question }],
  });

  const { input_tokens, cache_creation_input_tokens, cache_read_input_tokens } = message.usage;
  console.log(
    `${label}: ${message.stop_reason}, input ${input_tokens}, cache write ${cache_creation_input_tokens}, ` +
      `cache read ${cache_read_input_tokens}, cost $${costWithCache(message.usage).toFixed(6)}`,
  );
}

try {
  const [first = '', second = ''] = QUESTIONS;

  console.log('=== 1. same tools and system, different questions');
  await ask('question 1', SYSTEM, first);
  await ask('question 2', SYSTEM, second);

  console.log('\n=== 2. one character changed in the system prompt');
  await ask('question 2', SYSTEM_CHANGED, second);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
