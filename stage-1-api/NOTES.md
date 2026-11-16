# Stage 1: API basics

Course modules: Accessing Claude with the API, Prompt engineering techniques, Prompt evaluation.

## Accessing Claude with the API
- [x] Accessing the API
- [x] Getting an API key
- [x] Making a request
- [ ] Multi-Turn conversations
- [ ] System prompts
- [ ] Temperature
- [ ] Response streaming
- [ ] Structured data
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
