import { readFileSync } from 'node:fs';
import Anthropic from '@anthropic-ai/sdk';
import { chat, costUsd, describeError } from '../../lib.js';

// Run: npx tsx --env-file=.env 6-features/02-images/index.ts
// Images in a user message: an image block (base64) next to a text block.
// The same satellite image is assessed for fire risk twice: with a simple prompt,
// then with the step-by-step prompt from the lesson.
// The images come from the course download (images.zip), unzipped into ./images.
//
// Call order:
//
//   ask(SIMPLE_PROMPT)
//      ├─► imageBlock(IMAGE)                    file -> base64 image block
//      ├─► chat([{ image block, text block }])
//      └─► print answer, usage and cost
//        │
//        ▼
//   ask(FIRE_RISK_PROMPT)                        same steps
//        │
//        ▼
//   on error: describeError(error)

// Room for the five one-sentence findings and the rating.
const MAX_TOKENS = 600;

// 934 x 1256 px: a house surrounded by dense trees.
const IMAGE = 'prop7.png';

const SIMPLE_PROMPT = 'Provide a fire risk score from 1 to 4 for the property in this satellite image.';

const FIRE_RISK_PROMPT = `Analyze the attached satellite image of a property with these specific steps:

1. Residence identification: Locate the primary residence on the property by looking for:
   - The largest roofed structure
   - Typical residential features (driveway connection, regular geometry)
   - Distinction from other structures (garages, sheds, pools)

2. Tree overhang analysis: Examine all trees near the primary residence:
   - Identify any trees whose canopy extends directly over any portion of the roof
   - Estimate the percentage of roof covered by overhanging branches (0-25%, 25-50%, 50-75%, 75%+)
   - Note particularly dense areas of overhang

3. Fire risk assessment: For any overhanging trees, evaluate:
   - Potential wildfire vulnerability (ember catch points, continuous fuel paths to structure)
   - Proximity to chimneys, vents, or other roof openings if visible
   - Areas where branches create a "bridge" between wildland vegetation and the structure

4. Defensible space identification: Assess the property's overall vegetative structure:
   - Identify if trees connect to form a continuous canopy over or near the home
   - Note any obvious fuel ladders (vegetation that can carry fire from ground to tree to roof)

5. Fire risk rating: Based on your analysis, assign a Fire Risk Rating from 1-4:
   - Rating 1 (Low Risk): No tree branches overhanging the roof, good defensible space around the home
   - Rating 2 (Moderate Risk): Minimal overhang (<25% of roof), some separation between tree canopies
   - Rating 3 (High Risk): Significant overhang (25-50% of roof), connected tree canopies, multiple vulnerability points
   - Rating 4 (Severe Risk): Extensive overhang (>50% of roof), dense vegetation against structure

For each item above (1-5), write one sentence summarizing your findings, with your final response being the numerical rating.`;

function imageBlock(fileName: string): Anthropic.ImageBlockParam {
  // The path is relative to this file, so the script works from any working directory.
  const data = readFileSync(new URL(`./images/${fileName}`, import.meta.url)).toString('base64');
  // media_type must match the file format, or the API rejects the image.
  const mediaType = fileName.endsWith('.png') ? 'image/png' : 'image/jpeg';
  return { type: 'image', source: { type: 'base64', media_type: mediaType, data } };
}

async function ask(prompt: string): Promise<void> {
  const reply = await chat([{ role: 'user', content: [imageBlock(IMAGE), { type: 'text', text: prompt }] }], {
    maxTokens: MAX_TOKENS,
  });

  console.log(reply.text);
  // input_tokens is mostly the image: about ⌈width / 28⌉ × ⌈height / 28⌉.
  console.log(`\nusage: ${reply.usage.input_tokens} in / ${reply.usage.output_tokens} out, cost $${costUsd(reply.usage).toFixed(6)}`);
}

try {
  console.log('=== simple prompt\n');
  await ask(SIMPLE_PROMPT);

  console.log('\n=== step-by-step prompt\n');
  await ask(FIRE_RISK_PROMPT);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
