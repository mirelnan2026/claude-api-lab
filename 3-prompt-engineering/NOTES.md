# 3. Prompt engineering techniques

Course module: Prompt engineering techniques.

## Prompt engineering techniques
- [x] Prompt engineering
- [x] Being clear and direct
- [ ] Being specific
- [ ] Structure with XML tags
- [ ] Providing examples
- [ ] Quiz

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
