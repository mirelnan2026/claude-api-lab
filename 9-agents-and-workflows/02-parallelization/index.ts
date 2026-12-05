import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 9-agents-and-workflows/02-parallelization/index.ts
// The parallelization pattern: one material decision split into one focused request per material, each
// with only that material's criteria. The requests run at the same time, then one more request compares
// the analyses and recommends a material. A text description of the part stands in for the image of the
// lesson, which would add about 1,500 input tokens to every request.
//
// Call order:
//
//   Promise.all over CRITERIA                    all requests start at once
//      └─► evaluate(material, criteria) each     chat(): score and one sentence, with its own duration
//        │
//        ▼
//   recommend(analyses)                          chat(): compare the analyses, pick one material
//        │
//        ▼
//   print the wall time of the parallel step and the total cost
//        │
//        ▼
//   on error: describeError(error)

// An analysis is a score and one sentence, the recommendation one sentence.
const MAX_TOKENS = 150;

const PART = `A mounting bracket for an outdoor water pump. It is exposed to rain and UV light all year,
carries a load of 5 kg, must survive being dropped during installation, and is made in a batch of 10,000.`;

// Each request sees the criteria of one material only.
const CRITERIA: Record<string, string> = {
  metal: `- Strength and stiffness under a static load.
- Corrosion resistance outdoors, with or without a coating.
- Cost per part at medium volume (machining, casting or stamping).`,
  polymer: `- Strength under a constant load over time (creep).
- Resistance to UV light and weather.
- Cost per part at medium volume (injection molding).`,
  ceramic: `- Brittleness and resistance to impact.
- Resistance to weather and chemicals.
- Cost and difficulty of producing complex shapes.`,
};

type Analysis = { material: string; text: string; cost: number; seconds: number };

async function evaluate(material: string, criteria: string): Promise<Analysis> {
  const prompt = `Evaluate how suitable ${material} is for the part below, using only these criteria:
${criteria}

<part>
${PART}
</part>

Reply in this format only: "Score: N/10. <one sentence why>".`;

  const start = performance.now();
  const { text, usage } = await chat([{ role: 'user', content: prompt }], { maxTokens: MAX_TOKENS });
  const seconds = (performance.now() - start) / 1000;
  return { material, text: text.trim(), cost: costUsd(usage), seconds };
}

async function recommend(analyses: Analysis[]): Promise<{ text: string; cost: number }> {
  let blocks = '';
  for (const analysis of analyses) blocks += `<analysis material="${analysis.material}">${analysis.text}</analysis>\n`;

  const prompt = `Each analysis below rates one material for this part:
<part>
${PART}
</part>

${blocks}
Compare the analyses and recommend one material in one sentence.`;

  const { text, usage } = await chat([{ role: 'user', content: prompt }], { maxTokens: MAX_TOKENS });
  return { text: text.trim(), cost: costUsd(usage) };
}

try {
  const start = performance.now();
  // The requests do not depend on each other, so none waits for another.
  const analyses = await Promise.all(
    Object.entries(CRITERIA).map(([material, criteria]) => evaluate(material, criteria)),
  );
  const parallelSeconds = (performance.now() - start) / 1000;

  let cost = 0;
  for (const analysis of analyses) {
    console.log(`[${analysis.material}, ${analysis.seconds.toFixed(2)} s] ${analysis.text}`);
    cost += analysis.cost;
  }
  console.log(`parallel step: ${parallelSeconds.toFixed(2)} s wall time\n`);

  const recommendation = await recommend(analyses);
  cost += recommendation.cost;
  console.log(`recommendation: ${recommendation.text}`);
  console.log(`\ntotal cost: $${cost.toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
