# 6. Features of Claude

Course module: Features of Claude.

## Features of Claude
- [x] Extended thinking
- [ ] Image support
- [ ] PDF support
- [ ] Citations
- [ ] Prompt caching
- [ ] Rules of prompt caching
- [ ] Prompt caching in action
- [ ] Code execution and the Files API
- [ ] Quiz

## Notes

### Extended thinking

Extended thinking gives Claude time to reason before the final answer, like scratch paper. The reply no longer has only a `text` block: a `thinking` block with the reasoning comes first, then the `text` block with the answer.

- Benefits: better reasoning and accuracy on complex tasks, and the reasoning is visible.
- Costs: thinking tokens are paid as output, latency goes up, and the code that reads the reply has more block types to handle.
- When to use it: run the prompt evaluations without thinking first. Turn it on only if the accuracy is still not enough after the prompt has been optimized.

The `thinking` block carries a `signature`: a cryptographic token that proves the thinking text was not modified. The API checks it when the block goes back in the history, so the reasoning cannot be tampered with.

When internal safety systems flag the reasoning, the reply holds a `redacted_thinking` block instead: the reasoning is encrypted in `data`. It cannot be read, but it goes back to the API unchanged, so Claude keeps the context in later turns.

The request adds a `thinking` object:

```json
{
  "model": "claude-haiku-4-5",
  "max_tokens": 2024,
  "thinking": { "type": "enabled", "budget_tokens": 1024 },
  "messages": [{ "role": "user", "content": "Write a short guide on recursion." }]
}
```

- `budget_tokens` is the most tokens Claude may spend on reasoning. The minimum is 1024.
- `max_tokens` covers the thinking and the answer, and must be greater than `budget_tokens`. The lesson uses `budget + 1000`.
- Thinking does not work with message prefilling and restricts `temperature`. Claude 4.7 and later models reject `budget_tokens` and use adaptive thinking instead; `claude-haiku-4-5` still takes it.

In TypeScript, `01-thinking` calls `client.messages.create` directly, because `chat()` in `lib.ts` has no thinking option. `ask(prompt)` sends the request, `printBlocks(message)` prints each block by type (the first 20 characters of `signature` or `data`), then the usage and cost are printed.

First request, "Write a short guide on recursion.":

```
stop_reason: end_turn

[thinking] signature: EsAECrgBCBQYAipAZBjG...
The user is asking me to write a short guide on recursion. This should cover:
1. Definition of recursion
2. Key components (base case, recursive case)
...
I'll aim to make it clear and beginner-friendly with practical examples.

[text]
# A Short Guide to Recursion
...

usage: 44 in / 775 out, cost $0.003919
```

- The thinking was short (a plan of six points), far below the 1024 budget: the budget is a ceiling, not a target.
- `output_tokens` counts the thinking and the answer together.

Second request, the test trigger string from the Anthropic docs (`ANTHROPIC_MAGIC_STRING_TRIGGER_REDACTED_THINKING_...`):

```
[redacted_thinking] data: Eu8GCrgBCBQYAipAwU8B...

[text]
I don't have hidden modes or special behaviors that can be triggered by magic strings, ...

usage: 93 in / 232 out, cost $0.001253
```

- The reply had a `redacted_thinking` block and no `thinking` block, and the code handled it without crashing.
- The text answer did not mention the redaction: only the block type shows it.

Total cost of the run: about $0.005.
