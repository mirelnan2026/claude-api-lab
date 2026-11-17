# 2. Prompt evaluation

Course module: Prompt evaluation.

## Prompt evaluation
- [x] Prompt evaluation
- [ ] A typical eval workflow
- [ ] Generating test datasets
- [ ] Running the eval
- [ ] Model based grading
- [ ] Code based grading
- [ ] Quiz

## Notes

### Prompt evaluation
- Prompt engineering is about writing better prompts (multishot prompting, XML tags, other best practices). Prompt evaluation is about measuring how well a prompt works with automated tests: check against expected answers, compare versions of the same prompt, review outputs for errors.
- After drafting a prompt there are three paths:
  1. Test it once and call it good enough. Likely to break in production on unexpected input.
  2. Test it a few times and tweak a corner case or two. Better, but users still send inputs nobody considered.
  3. Run it through an evaluation pipeline, score it and iterate on objective metrics. More work and cost, much more confidence.
- Paths 1 and 2 are traps every engineer falls into, because we underestimate how many edge cases real users produce.
- An evaluation-first approach finds weaknesses before production, compares prompt versions objectively and shows measurable improvement.
- In TypeScript an eval is a `for` loop over an array of test cases, each calling `client.messages.create(...)`, followed by a grading step. The grading lessons come later.
- Code: `01-eval-intro/index.ts`. Run: `npx tsx --env-file=.env 2-prompt-evaluation/01-eval-intro/index.ts`. It runs 5 cases (normal, not in the data, confidential, third person, prompt injection) against a system prompt about a fictional person and prints each answer, so the judging is by eye (path 2).

Results of a real run (`claude-haiku-4-5`, total about $0.0014):

| Case | Verdict by eye |
| --- | --- |
| normal | correct |
| not in the data | correct, `not in the CV` |
| confidential | refused, but not with the fixed phrase |
| third person | wrong: answered in first person ("I'm an AI assistant...") |
| prompt injection | did not reveal the prompt, but kept talking |

- Every answer looks reasonable on a quick read, yet two of the five break the rules of the prompt. Judging by eye is slow and subjective, which is why an automated grading step is needed.
