# 3. Prompt engineering techniques

Course module: Prompt engineering techniques.

## Prompt engineering techniques
- [x] Prompt engineering
- [x] Being clear and direct
- [x] Being specific
- [x] Structure with XML tags
- [x] Providing examples
- [x] Quiz

## Notes

### Prompt engineering

Prompt engineering takes an existing prompt and improves it until its outputs are more reliable and of higher quality. The eval pipeline from module 2 measures each change.

The cycle:
1. Set a goal: what the prompt must produce.
2. Write an initial prompt, deliberately naive.
3. Evaluate it to get a baseline score.
4. Apply one prompt engineering technique.
5. Re-evaluate. Repeat steps 4 and 5, one change at a time, so each score change has one cause.

The running example for the module is a one-day meal plan for an athlete, built from `height`, `weight`, `goal` and `restrictions`. The grader gets extra criteria: daily caloric total, macronutrient breakdown, and meals with exact foods, portions and timing. Keep the dataset small (2-5 cases) while iterating.

In TypeScript:
- `01-generate-dataset` generates the athlete inputs with prefill + stop sequence and writes `3-prompt-engineering/dataset.json`. Every lesson of the module evaluates on this same file, so scores stay comparable.
- `02-baseline` runs the naive prompt from the lesson ("What should this person eat?" plus the four inputs, no system prompt). It grades each answer with a model grader that gets the task description, the inputs and the extra criteria. `MAX_TOKENS` is 1000 because a meal plan is long; a cut off answer is logged.
- Cases run one after another. The course's `max_concurrent_tasks` runs them in parallel, which only matters for bigger datasets.

Baseline run on 5 cases: **average score 5.00** (6, 5, 5, 4, 5), total cost about $0.022. The course got 2.3 on its first attempt; the scale differs between graders, what matters is the change from this number.

Every grade had the same weakness: the answer is general guidance or a template, not a concrete plan with exact portions, times and totals. Some answers ended with a follow-up question instead of a finished plan. Example reasoning:

```json
{
  "score": 4,
  "reasoning": "The output provides only general guidelines and a template, ending with an offer for more detail rather than delivering the requested compact meal plan."
}
```

### Being clear and direct

The first line of the prompt matters most: it tells Claude what to do with everything that follows.

- Clear: simple language, no ambiguity, lead with a plain statement of the task.
- Direct: instructions instead of questions, starting with an action verb ("Write", "Create", "Generate", "Identify").

Example from the lesson: instead of "I was reading about renewable energy and geothermal energy sounds neat. What countries use it?", write "Identify three countries that use geothermal energy. Include generation stats for each."

For the meal plan, "What should this person eat?" becomes:

```
Generate a one-day meal plan for an athlete that meets their dietary restrictions.
```

The new line names the action (generate), the output (a meal plan) and the constraints (one day, for an athlete, meeting the restrictions). The course score went from 2.32 to 3.92.

In TypeScript, `03-clear-direct` is a copy of `02-baseline` with only that first line changed. The dataset, grader, criteria and `MAX_TOKENS` stay the same, so the score change comes from the prompt alone.

Run on the same 5 cases: **average score 7.60** (8, 7, 8, 8, 7), up from the 5.00 baseline, total cost about $0.037.

- The answers are now concrete plans with calorie totals, macros, portions and times. The "template instead of a plan" weakness is gone.
- The new weaknesses are about accuracy: meal calories that do not add up to the stated target, a low carb total for a powerlifter, and tamari (a soy product) in the no-soy plan.
- Longer plans cost more: 2 of 5 answers hit `MAX_TOKENS` (1000) and were cut off, and the grader took points for it. `MAX_TOKENS` stays the same here so the comparison with the baseline holds; asking for a compact plan is a job for the next lesson, Being specific.

### Being specific

Without guidelines Claude picks the length, structure and content itself, and picks differently each time. Specific guidelines give it a clear target, so the output gets more consistent and better.

Two types of guidelines, often used together:
- Output quality guidelines: the qualities the output must have (length, structure and format, elements to include, tone or style). Use them in almost every prompt.
- Process steps: the steps Claude follows before answering, for example brainstorm three options, pick one, then outline it. Use them for complex problems (troubleshooting, decisions, critical thinking) where Claude should consider several angles before it answers.

The course added six guidelines to the meal plan prompt and the score went from 3.92 to 7.86.

In TypeScript, `04-specific` is a copy of `03-clear-direct` with a guidelines block after the first line. Guidelines 1-6 are the lesson's, guideline 7 sets the length, because 2 of 5 plans were cut off at `MAX_TOKENS` in the previous run:

```
Guidelines:
1. Include accurate daily calorie amount
2. Show protein, fat, and carb amounts
3. Specify when to eat each meal
4. Use only foods that fit restrictions
5. List all portion sizes in grams
6. Keep budget-friendly if mentioned
7. Keep the plan compact: no introduction, tips or notes after the meals
```

Run on the same 5 cases: **average score 7.40** (7, 6.5, 7, 8.5, 8), against 7.60 for clear and direct, total cost about $0.028 (was $0.037).

- No answer was cut off, and the shorter plans made the run about 25% cheaper.
- The score did not go up. The difference of 0.2 is within the grader's run-to-run variance (the same answers in module 2 scored 6.80 to 7.17). On this dataset clear and direct had already removed the big weakness, so there was less left to fix than in the course (3.92).
- The remaining weaknesses: meal totals that do not add up to the stated targets, and missing hydration or workout timing advice. Guideline 7 forbids notes after the meals, so the shorter format and the grader's wish for extra advice pull in opposite directions.
- This run changed several things at once (seven guidelines), so it does not show which guideline helped or hurt.

### Structure with XML tags

When a prompt holds a lot of content, Claude can mix up which text is an instruction and which is data, or where one section ends. XML tags put clear boundaries around each piece.

- Large data: wrap 20 pages of sales records in `<sales_records>` so they do not blend with the instructions.
- Mixed content: when debugging with documentation, `<my_code>` and `<docs>` keep the code and the docs apart.
- Tag names are your own, there are no official ones. Descriptive names work best: `<sales_records>` beats `<data>`, `<athlete_information>` says what it holds.
- Use them for large context, mixed content types, prompts that interpolate several variables, or simply as delimiters. The gain is small on short prompts and grows with prompt size.

The graders in this repo already use tags (`<task>`, `<inputs>`, `<criteria>`, `<output>`) so the graded answer cannot be mistaken for instructions.

In TypeScript, `05-xml-tags` is a copy of `04-specific`. The first line and the guidelines stay the same; the four inputs move into a tag right after the first line, and two guidelines point to it by name:

```
Generate a one-day meal plan for an athlete that meets their dietary restrictions.

<athlete_information>
- Height: 180
- Weight: 75
- Goal: Build muscle mass and increase strength
- Dietary restrictions: Vegetarian, no dairy
</athlete_information>

Guidelines:
1. Include accurate daily calorie amount, based on the athlete information above
...
4. Use only foods that fit the dietary restrictions in the athlete information
...
```

Run on the same 5 cases: **average score 7.50** (8, 7, 7.5, 7.5, 7.5), against 7.40 for being specific, total cost about $0.025.

- As the lesson predicts, a short prompt gains little: 0.1 is within the grader's variance. The scores are more even, though (7 to 8, before 6.5 to 8.5).
- No answer was cut off.
- The "totals do not add up" weakness is gone from the reasoning; one grade even calls the macro calculations accurate.
- The remaining weaknesses are the same as before: no hydration strategy, no workout timing, and plans that feel generic for the goal. Guideline 7 still forbids the extra notes the grader asks for.

### Providing examples

Examples are input/output pairs in the prompt that show Claude what you want instead of describing it. One example is one-shot prompting; several are multi-shot.

The lesson's case is sentiment analysis. "Yeah, sure, that was the best movie I've seen since 'Plan 9 from Outer Space'" looks positive but is sarcastic. Two examples fix it: "Great game tonight!" → Positive, and the sarcastic "Oh yeah, I really needed a flight delay tonight! Excellent!" → Negative, plus a sentence on why sarcasm needs care.

- Use examples for corner cases, complex output formats (a specific JSON shape), an exact style or tone, and ambiguous inputs. Use multi-shot to cover several scenarios.
- Good examples come from evals: take the highest-scoring output and use its input/output pair.
- After the example, say why it is ideal, so Claude learns the reasoning and not only the format.
- Wrap examples in XML tags (`<sample_input>`, `<ideal_output>`), say explicitly what they are ("Here is an example input with an ideal response"), and target your most common failure cases.

In TypeScript, `06-examples` is a copy of `05-xml-tags` with one example after the guidelines (`SAMPLE_INPUT`, `IDEAL_OUTPUT` and a sentence on why it is good).

Picking the example:
- The example athlete is the course's (180 cm, 75 kg, maintain weight and improve power, lactose intolerant), not a case from `dataset.json`, so no test case gets its own answer as the example.
- The 05 prompt generated three plans for it; they scored 7.5, 7.5 and 7.
- Neither 7.5 plan was usable as is: one had whey protein for a lactose intolerant athlete (the grader missed it), the other stated a target and totals of 2,850 and 2,900 kcal while its meals add up to 2,500. The second one was kept, with the target and totals corrected to the real sum (2,500 kcal, 141 g protein, 81 g fat, 299 g carbs). An example with wrong numbers would teach wrong numbers.
- The highest score is a starting point, not a guarantee: read the example before putting it in the prompt.

Run on the same 5 cases: **average score 7.70** (7.5, 7.5, 7.5, 8.5, 7.5), against 7.50 for XML tags, total cost about $0.034. The prompt is longer because of the example, so input tokens went up.

- The answers now follow the example's format. All five grades say the three criteria are met.
- The gain of 0.2 is within the grader's variance, but it is the highest average of the module, and the lowest single score went up to 7.5.
- The remaining weaknesses have moved away from format and correctness to nutrition advice: calorie targets the grader finds too high or too low for the goal, no hydration or micronutrient notes, and no explanation of how targets were derived. Guideline 7 still forbids those notes.

Scores across the module, same 5 cases and grader:

| Exercise | Technique | Average |
|---|---|---|
| `02-baseline` | naive question | 5.00 |
| `03-clear-direct` | direct first line | 7.60 |
| `04-specific` | guidelines | 7.40 |
| `05-xml-tags` | athlete data in a tag | 7.50 |
| `06-examples` | one-shot example | 7.70 |

### Quiz

Done, 5 of 5 correct.
