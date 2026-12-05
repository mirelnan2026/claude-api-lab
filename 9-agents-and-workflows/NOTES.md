# 9. Agents and workflows

Course module: Agents and workflows (optional).

## Agents and workflows
- [x] Agents and workflows
- [ ] Parallelization workflows
- [ ] Chaining workflows
- [ ] Routing workflows
- [ ] Agents and tools
- [ ] Environment inspection
- [ ] Workflows vs agents
- [ ] Quiz

## Notes

### Agents and workflows

Workflows and agents are two ways to handle a task that one request to Claude cannot complete.

- **Workflow:** a series of calls to Claude with steps fixed in code. Use it when you can picture the exact steps, or when the app's UX limits users to a known set of tasks.
- **Agent:** Claude gets a goal and a set of tools and decides the steps itself. Use it when you do not know in advance which task or parameters Claude will get. The tool-use exercises in module 4 were already small agents.

Example from the lesson, image to CAD: describe the part in the image, model it with CadQuery, render the model, then have Claude grade the rendering against the image and go back to modeling if it finds problems.

**Evaluator-optimizer pattern:** a producer turns the input into an output, a grader checks the output against criteria, and the grader's feedback goes back to the producer until the output is accepted. Workflow patterns like this are recipes that worked for other engineers; the code still has to be written.

Exercise `01-evaluator-optimizer`: the producer writes a tagline for "a reusable water bottle that keeps drinks cold for 24 hours" and never sees the criteria. The grader checks three criteria (at most 8 words, one concrete benefit, no exclamation marks) and answers `{ "accepted", "feedback" }` through prefill + stop sequence. At most 3 iterations, `MAX_TOKENS = 100`.

Run result (2 iterations, 4 calls, $0.000773):

```
iteration 1: "Stay hydrated, stay cool—all day, every day."
  rejected: Remove the em dash and rephrase to stay within 8 words while maintaining the concrete benefit of hydration.
iteration 2: "Stay hydrated all day, ice cold guaranteed."
  accepted
```

The first tagline was already within the criteria: 8 words, a benefit, no exclamation mark. The grader still rejected it and asked to remove the em dash, which no criterion mentions. A model grader can be stricter or less consistent than its criteria. Checks that code can do, such as counting words or looking for `!`, are more reliable as code checks, as in the code grading lesson of module 2.
