import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 9-agents-and-workflows/04-routing/index.ts
// The routing pattern: a first request puts the topic of a video into one category, then code picks that
// category's prompt template and a second request writes the script with it. Each topic goes through one
// pipeline only. Three of the lesson's six categories, with short scripts to keep the cost low.
//
// Call order:
//
//   for each topic in TOPICS:
//      ├─► categorize(topic)                 chat(): the category name only
//      │      └─► check it is a key of TEMPLATES, or throw
//      └─► writeScript(category, topic)      chat(): the category's template with TOPIC filled in
//        │
//        ▼
//   print each category and script, then the total cost
//        │
//        ▼
//   on error: describeError(error)

// The router answers with one word.
const ROUTER_MAX_TOKENS = 10;
// A script of three sentences.
const SCRIPT_MAX_TOKENS = 150;

const TOPICS = ['Python functions', 'surfing'];

// One prompt template per category; TOPIC is replaced with the user's topic.
const TEMPLATES: Record<string, string> = {
  Educational: `Write a three-sentence script for a short educational video about TOPIC.
Turn complex information into clear, digestible insights with one relatable example and one thought-provoking question.
Reply with the three sentences only, as plain text: no heading, scene labels or markdown.`,
  Entertainment: `Write a three-sentence script for a short entertainment video about TOPIC.
Make it high-energy and visual, with vivid moments the viewer can picture.
Reply with the three sentences only, as plain text: no heading, scene labels or markdown.`,
  Comedy: `Write a three-sentence script for a short comedy video about TOPIC.
Use a sharp, unexpected observation and end on a punchline.
Reply with the three sentences only, as plain text: no heading, scene labels or markdown.`,
};

async function categorize(topic: string): Promise<{ category: string; cost: number }> {
  const prompt = `Categorize the topic of a video into one of the listed categories:
<topic>${topic}</topic>

<categories>
${Object.keys(TEMPLATES).map((name) => `- ${name}`).join('\n')}
</categories>

Reply with the category name only.`;

  const { text, usage } = await chat([{ role: 'user', content: prompt }], { maxTokens: ROUTER_MAX_TOKENS });
  const category = text.trim();
  // The route must be one of the pipelines; anything else would have no template.
  if (TEMPLATES[category] === undefined) throw new Error(`Router returned an unknown category: "${category}"`);
  return { category, cost: costUsd(usage) };
}

async function writeScript(category: string, topic: string): Promise<{ script: string; cost: number }> {
  const template = TEMPLATES[category];
  if (template === undefined) throw new Error(`No template for category "${category}"`);

  const prompt = template.replace('TOPIC', topic);
  const { text, stopReason, usage } = await chat([{ role: 'user', content: prompt }], { maxTokens: SCRIPT_MAX_TOKENS });
  if (stopReason === 'max_tokens') throw new Error(`Script was cut off at max_tokens (${SCRIPT_MAX_TOKENS})`);
  return { script: text.trim(), cost: costUsd(usage) };
}

try {
  let cost = 0;

  for (const topic of TOPICS) {
    const routed = await categorize(topic);
    const written = await writeScript(routed.category, topic);
    cost += routed.cost + written.cost;
    console.log(`=== ${topic} -> ${routed.category}\n${written.script}\n`);
  }

  console.log(`total cost: $${cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
