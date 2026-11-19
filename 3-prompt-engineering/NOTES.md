# 3. Prompt engineering techniques

Course module: Prompt engineering techniques.

## Prompt engineering techniques
- [x] Prompt engineering
- [ ] Being clear and direct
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
