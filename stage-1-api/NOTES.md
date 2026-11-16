# Stage 1: API basics

Course modules: Accessing Claude with the API, Prompt engineering techniques, Prompt evaluation.

## Accessing Claude with the API
- [x] Accessing the API
- [x] Getting an API key
- [x] Making a request
- [x] Multi-Turn conversations
- [x] System prompts
- [x] Temperature
- [x] Response streaming
- [x] Structured data
- [ ] Quiz

## Prompt engineering techniques
- [ ] Prompt engineering
- [ ] Being clear and direct
- [ ] Being specific
- [ ] Structure with XML tags
- [ ] Providing examples
- [ ] Quiz

## Prompt evaluation
- [ ] Prompt evaluation
- [ ] A typical eval workflow
- [ ] Generating test datasets
- [ ] Running the eval
- [ ] Model based grading
- [ ] Code based grading
- [ ] Quiz

## Notes

### Accessing the API
- The API key does not belong in browser or mobile code. The client talks to your server, and the server talks to the API.
- A request needs four things: the key, `model`, `messages` and `max_tokens`.
- The model processes text in steps: tokenization, embedding, contextualization, generation. Generation picks one token at a time, with a little randomness.
- Generation stops for one of three reasons: `max_tokens` was reached, the model finished naturally, or a stop sequence appeared.
- The response contains the message, `usage` (input and output tokens) and `stop_reason`.

### Getting an API key
- The key is created in the Console with a name, an expiry and a workspace. It is shown only once.
- The key lives in `.env` (listed in `.gitignore`), never in code. The SDK reads `ANTHROPIC_API_KEY` on its own.
- Setup: $5 credit with auto-reload skipped, plus a low monthly spend limit.

### Making a request
- Code: `01-request/index.ts`. Run: `npx tsx --env-file=.env stage-1-api/01-request/index.ts [experiment]`.
- `content` is a list of blocks, not a string. I extract the text by filtering blocks with `type === "text"`. A model with thinking enabled can put a `thinking` block before the text.
- `max_tokens` is a ceiling. With `max_tokens: 20` the answer is cut mid-sentence and `stop_reason` becomes `max_tokens`. A normal finish gives `end_turn`.
- Errors are thrown, not returned. Typed SDK classes: `AuthenticationError` (401, bad key), `NotFoundError` (404, unknown model), `BadRequestError` (400, missing field such as `messages`).
- `usage` gives input and output tokens, and the cost follows from it: `(input × input_price + output × output_price) / 1,000,000`.
- `claude-haiku-4-5` prices: $1 input and $5 output per 1M tokens (values from the SDK reference, 2026-11-03).
- The lesson asks for `claude-haiku-4-5` for the whole course, because newer models reject `temperature` and prefill. I use a `MODEL` constant and change it when needed.

Example request (the body sent by `01-request/index.ts`; the SDK adds the API key header):

```json
{
  "model": "claude-haiku-4-5",
  "max_tokens": 1000,
  "messages": [
    {
      "role": "user",
      "content": "What is quantum computing? Answer in one sentence"
    }
  ]
}
```

- `model`, `max_tokens` and `messages` are the three required body fields.
- The key is not part of the body. It goes in the `x-api-key` header, which the SDK sets from `ANTHROPIC_API_KEY`.

Example response (real output of `01-request/index.ts`, `claude-haiku-4-5`):

```json
{
  "model": "claude-haiku-4-5-20251001",
  "id": "msg_XXXXXXXXXXXXXXXXXXXXXXXX",
  "type": "message",
  "role": "assistant",
  "content": [
    {
      "type": "text",
      "text": "Quantum computing harnesses the principles of quantum mechanics—where particles can exist in multiple states simultaneously—to process information in fundamentally different ways than classical computers, potentially solving certain complex problems exponentially faster."
    }
  ],
  "container": null,
  "stop_reason": "end_turn",
  "stop_sequence": null,
  "stop_details": null,
  "usage": {
    "input_tokens": 16,
    "cache_creation_input_tokens": 0,
    "cache_read_input_tokens": 0,
    "cache_creation": {
      "ephemeral_5m_input_tokens": 0,
      "ephemeral_1h_input_tokens": 0
    },
    "output_tokens": 44,
    "service_tier": "standard",
    "inference_geo": "not_available",
    "speed": "standard"
  },
  "diagnostics": null
}
```

- `content`: list of blocks; the answer text is in the block with `type: "text"`.
- `stop_reason`: why generation ended (`end_turn`, `max_tokens`, `stop_sequence`, `tool_use`, ...).
- `usage.input_tokens` and `usage.output_tokens`: the numbers used to compute the cost.
- `cache_*` fields: prompt caching counters, all zero here because caching is not used.

### Multi-Turn conversations
- Code: `02-multi-turn/index.ts`, shared helpers (including `chat`) in `lib.ts`. Run: `npx tsx --env-file=.env stage-1-api/02-multi-turn/index.ts [experiment]` with `conversation` (default), `stateless`, `growth`, `two-users` or `assistant-first`.
- The API keeps no state. A conversation is a list of messages that I maintain and send in full on every request.
- Each turn: add the user message, call the API, add the reply to the list as an `assistant` message, repeat.
- Helpers take the list as a parameter (`Anthropic.MessageParam[]`) instead of using a global one, so each experiment gets its own history.
- Without history a follow-up such as "Add another fact about it" has nothing to refer to, and Claude asks what "it" is.
- Input tokens grow with every turn because the whole history is resent. Measured on six short turns: 16, 64, 103, 140, 183, 226 input tokens, while output stayed around 24-46.
- The cost of a conversation therefore grows faster than the number of turns. Long histories need trimming or summarizing.
- The lesson stores only the reply text. This works for plain chat, but with thinking or tool use the whole `response.content` must go back into the history.
- Two consecutive `user` messages were accepted and answered as one turn on `claude-haiku-4-5`.
- A history starting with an `assistant` message was also accepted on this model, so it did not raise an error.

Example request for the second turn (the body sent by `chat(messages)` after the first reply):

```json
{
  "model": "claude-haiku-4-5",
  "max_tokens": 300,
  "messages": [
    {
      "role": "user",
      "content": "What is quantum computing? Answer in one sentence."
    },
    {
      "role": "assistant",
      "content": "Quantum computing uses quantum bits (qubits) that can exist in multiple states simultaneously, allowing quantum computers to process certain types of problems exponentially faster than classical computers."
    },
    {
      "role": "user",
      "content": "Add another fact about it, in one sentence."
    }
  ]
}
```

- The first user message and the assistant reply are sent again. Only the last message is new, which is why input tokens grow with every turn.

### System prompts
- `system` is a top-level request parameter next to `model`, `max_tokens` and `messages`. It is not a message with a system role inside `messages`.
- A system prompt sets the role, tone and limits of the answer. It guides how Claude responds and keeps it on task; it does not change the model.
- The API keeps no state, so the system prompt must be sent on every request. It counts as input tokens each time.
- `chat(messages, system?)` in `lib.ts` passes `system` straight through. The lesson's Python needs a conditional because `system=None` is rejected, but in TypeScript an `undefined` property is dropped when the body is serialized, so no condition is needed (the multi-turn exercise runs fine with `system` undefined).
- `system` also accepts an array of text blocks, not only a string. That form is needed for prompt caching later.
- Code: `03-system-prompt/index.ts`. Run: `npx tsx --env-file=.env stage-1-api/03-system-prompt/index.ts`.
- Results for "How do I solve 5x + 2 = 3 for x?" on `claude-haiku-4-5`:
  - No system prompt: 25 input tokens, full solution.
  - Weak prompt (`patient math tutor`): 29 input tokens, still a full solution. A role name alone did not change the behavior.
  - Full tutor prompt (role, "do not directly answer", "guide step by step"): 54 input tokens, guiding questions and no solution.
- The wording matters: the instruction not to give the answer is what changes the behavior, not the role. The tutor prompt added about 29 input tokens, paid on every request.
- In the follow-up sent without `system`, Claude kept a tutor style. The history still contained the earlier tutor-style reply, so this does not show that the system prompt is remembered; it shows that the history itself steers the style.

Example request with a system prompt (the body sent by `chat(messages, system)`):

```json
{
  "model": "claude-haiku-4-5",
  "max_tokens": 300,
  "system": "You are a patient math tutor. Do not directly answer a student's questions. Guide them to a solution step by step.",
  "messages": [
    {
      "role": "user",
      "content": "How do I solve 5x + 2 = 3 for x?"
    }
  ]
}
```

- `system` sits at the top level of the body, next to `messages`. It is not one of the messages.

### Temperature
- At every step the model computes probabilities for the next token and then samples one. `temperature` (0 to 1, default 1.0) reshapes those probabilities: near 0 the most likely token almost always wins, near 1 the choice is spread out.
- It changes the odds, not the guarantee. Even at 0 two calls can differ slightly, and at 1 they can come out similar.
- Rough guide: low (0 to 0.3) for facts, code, data extraction and moderation; medium (0.4 to 0.7) for summaries and problem solving; high (0.8 to 1) for brainstorming and creative writing.
- Code: `04-temperature/index.ts`. Run: `npx tsx --env-file=.env stage-1-api/04-temperature/index.ts`.
- `@anthropic-ai/sdk` 1.8.0 sends `anthropic-version: 2026-10-21`. With that version `temperature` is rejected with `400 invalid_request_error: temperature: Extra inputs are not permitted`, even on `claude-haiku-4-5`, and the SDK types have no `temperature` field.
- Overriding the header for one call (`anthropic-version: 2023-06-01`) makes it work on `claude-haiku-4-5`. The body is asserted back to the SDK type because the field is not typed. The override is used only in this exercise, not in `lib.ts`.
- Results for "Give me one movie idea in one sentence." (3 runs each):
  - `temperature: 0`: the same idea every time, with only small wording changes between runs.
  - `temperature: 1`: three unrelated ideas.
- The lesson notes that Claude 4.7 and later models reject any temperature other than 1.0. On current models the output is steered with the prompt (see System prompts) rather than with temperature.

Example request with a temperature (needs the older API version header):

```json
{
  "model": "claude-haiku-4-5",
  "max_tokens": 100,
  "temperature": 0,
  "messages": [
    {
      "role": "user",
      "content": "Give me one movie idea in one sentence."
    }
  ]
}
```

### Response streaming
- Without streaming the server waits for the whole answer before returning anything, which can mean many seconds without feedback. With streaming the text arrives in small pieces while it is generated. It is still a single request.
- Code: `05-streaming/index.ts`. Run: `npx tsx --env-file=.env stage-1-api/05-streaming/index.ts`.
- `stream: true` in `client.messages.create(...)` returns an async iterable of raw events, read with `for await`.
- Event order: `message_start` (carries the input token count), `content_block_start`, many `content_block_delta`, `content_block_stop`, `message_delta` (carries `stop_reason` and `output_tokens`), `message_stop`. The `type` values are snake_case; the lesson's `MessageStart` style names are Python class names.
- The text is in `content_block_delta`, in `event.delta.text`, when `event.delta.type === "text_delta"`. A chunk is a fragment of tokens, not a whole word.
- `event.type` discriminates the union, so a `switch` on it gives typed access to each event's fields.
- `client.messages.stream(...)` is the simplified interface. `.on('text', ...)` receives only the text chunks, and `await stream.finalMessage()` returns the assembled message, with `stop_reason` and `usage`, for storage or processing.
- Streaming does not change the cost. `usage` is the same, delivered at the end.
- SDKs require streaming for very large `max_tokens`, to avoid HTTP timeouts.
- Timing with `performance.now()` on `claude-haiku-4-5`:
  - Short answer (62 output tokens): first chunk after 461 ms, complete after 1192 ms.
  - Long answer (237 output tokens): first chunk after 458 ms, complete after 2850 ms.
  - The wait for the first chunk stays about the same, while the total grows with the length. Streaming lets the user read from the first chunk instead of waiting for the end.
- The model ignored the length hints: the "1 sentence" and "about 150 words" prompts both came back with markdown headings and extra text. Length is better controlled with a system prompt.

Example request (the only change from a normal request is `stream`):

```json
{
  "model": "claude-haiku-4-5",
  "max_tokens": 300,
  "stream": true,
  "messages": [
    {
      "role": "user",
      "content": "Write a 1 sentence description of a fake database"
    }
  ]
}
```

### Structured data
- By default Claude wraps JSON in a markdown code block and may add commentary, which breaks `JSON.parse`.
- Technique: a prefilled assistant message plus a stop sequence. The last message has the `assistant` role and opens the block (` ```json `), so Claude continues straight with the JSON. A stop sequence (` ``` `) ends generation when Claude would close the block. The response contains only the continuation, not the prefill.
- When a stop sequence ends the response, `stop_reason` is `stop_sequence` and `message.stop_sequence` holds the matched string. The stop sequence itself is not part of the text.
- The text still has leading and trailing newlines, so parse with `JSON.parse(text.trim())` inside a `try/catch`, because it throws `SyntaxError` on invalid JSON.
- The same idea works for code, lists or CSV: find what Claude wraps the content in, then use it as prefill and stop sequence.
- Limits: if the JSON contains ` ``` ` inside a value, generation stops there; if `max_tokens` is too small, the JSON is cut and parsing fails.
- Code: `06-structured-data/index.ts`. Run: `npx tsx --env-file=.env stage-1-api/06-structured-data/index.ts [experiment]` with `plain`, `prefill`, `prefill-stop` or `haiku-5-5`. No argument runs the first three.
- Results on `claude-haiku-4-5` for "Generate a very short EventBridge rule as JSON":
  - `plain`: the text starts with ` ```json ` and ends with a closing fence; `JSON.parse` fails with an unexpected token.
  - `prefill`: the JSON starts clean but the closing fence comes back too; `JSON.parse` fails with "Unexpected non-whitespace character after JSON".
  - `prefill-stop`: `stop_reason: stop_sequence`, `stop_sequence: "```"`, and `JSON.parse` succeeds.
- On `claude-haiku-5-5` the same request fails with `400 invalid_request_error: This model does not support assistant message prefill. The conversation must end with a user message.` Newer models need structured outputs instead (stage 2).

Example request with a prefill and a stop sequence:

```json
{
  "model": "claude-haiku-4-5",
  "max_tokens": 300,
  "stop_sequences": ["```"],
  "messages": [
    {
      "role": "user",
      "content": "Generate a very short EventBridge rule as JSON"
    },
    {
      "role": "assistant",
      "content": "```json"
    }
  ]
}
```
