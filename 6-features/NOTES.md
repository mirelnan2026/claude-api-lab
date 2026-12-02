# 6. Features of Claude

Course module: Features of Claude.

## Features of Claude
- [x] Extended thinking
- [x] Image support
- [x] PDF support
- [x] Citations
- [x] Prompt caching
- [x] Rules of prompt caching
- [x] Prompt caching in action
- [x] Code execution and the Files API
- [x] Quiz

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

### Image support

Claude can analyze images sent in a user message: describe them, compare several images, count objects, or run a more complex visual analysis.

Limits:
- up to 600 images across all messages in one request (100 for models with a 200k-token context window, such as `claude-haiku-4-5`);
- at most 10 MB per image, measured after base64 encoding;
- at most 8000 px wide or high for a single image, 2000 px when several images are sent;
- an image is sent as base64 or as a URL;
- an image costs input tokens by its size: `tokens = ⌈width / 28⌉ × ⌈height / 28⌉`.

The user message content becomes a list with an image block and a text block. The rest of the conversation does not change: Claude answers with a text block.

```json
{
  "role": "user",
  "content": [
    { "type": "image", "source": { "type": "base64", "media_type": "image/png", "data": "<base64>" } },
    { "type": "text", "text": "What do you see in this image?" }
  ]
}
```

The prompting techniques for text apply to images. A simple prompt often gives a poor result: asked "How many marbles are in this image?", Claude counted 13 marbles where there were 12. Accuracy improves with:
- detailed guidelines and analysis steps, for example: number each marble, then verify by counting row by row;
- one-shot or multi-shot examples: an image with a known answer, then the image to analyze;
- breaking a complex task into smaller steps.

Real-world example from the lesson: fire risk assessment for home insurance from satellite images, instead of sending an inspector to every property. The prompt has five steps: identify the residence, analyze the tree overhang, assess the fire risk, check the defensible space, and give a rating from 1 to 4 with explicit criteria for each level. It asks for one sentence per step and the rating at the end.

In TypeScript, `02-images` uses the course images (`images.zip`, unzipped into `02-images/images`). The archive has only the satellite images `prop1.png` to `prop7.png`, no marbles image, so the simple vs detailed comparison runs on the fire risk task instead.
- `imageBlock(fileName)` reads the file relative to the script (`new URL('./images/...', import.meta.url)`), encodes it as base64 and picks `media_type` from the extension.
- `ask(prompt)` sends the image block and a text block through `chat()`, which already accepts a list of blocks as content.
- The same image, `prop7.png` (934 x 1256 px, a house surrounded by dense trees), is sent with a simple prompt and with the five-step prompt from the lesson.

Token check: `⌈934 / 28⌉ × ⌈1256 / 28⌉ = 34 × 45 = 1530` tokens for the image. The simple prompt request used 1563 input tokens, so the image is almost all of it and the formula matches.

Simple prompt, "Provide a fire risk score from 1 to 4 for the property in this satellite image.":

```
# Fire Risk Score: **2 (Low-Moderate)**

**Positive Factors (Lower Risk):**
- Dense tree coverage surrounding the property provides natural firebreak
- Adequate distance from the structure to surrounding vegetation
...

usage: 1563 in / 197 out, cost $0.002548
```

Five-step prompt from the lesson:

```
**2. Tree Overhang Analysis:**
Approximately 60-75% of the residence's roof is covered or directly threatened by overhanging tree canopy, ...

**4. Defensible Space Identification:**
The home lacks meaningful defensible space, with dense forest vegetation forming a continuous fuel path ...

**5. Fire Risk Rating:**
**Rating: 4 (Severe Risk)** — The property exhibits extensive roof overhang (60-75%), ...

usage: 1999 in / 317 out, cost $0.003584
```

- The simple prompt rated the property 2 and called the dense trees around the house a "natural firebreak", which is the opposite of the real risk.
- The five-step prompt rated it 4, which matches what the image shows (trees over much of the roof, dense canopy on every side), with a reason for each step tied to the criteria in the prompt.
- The detailed prompt cost about 440 more input tokens, small next to the 1530 tokens of the image.

Total cost of the run: about $0.006.

### PDF support

Claude reads and analyzes PDF files directly. The code is almost the same as for images:
- the block `type` is `"document"` instead of `"image"`;
- `media_type` is `"application/pdf"` instead of `"image/png"`;
- the file is a `.pdf`, and the variable is named `file_bytes` instead of `image_bytes` for clarity.

```json
{
  "role": "user",
  "content": [
    { "type": "document", "source": { "type": "base64", "media_type": "application/pdf", "data": "<base64>" } },
    { "type": "text", "text": "Summarize the document in one sentence" }
  ]
}
```

Claude understands more than the text of a PDF: embedded images and charts, tables and the relations between their data, and the structure and formatting of the document. One request can summarize, analyze data or extract specific content.

In TypeScript, `03-pdf` uses `earth.pdf` from the course download (`earth.zip`): four pages of the Wikipedia article "Earth" (CC BY-SA 4.0, see `earth-credit.txt`).
- `documentBlock(fileName)` reads the file relative to the script, encodes it as base64 and returns a `document` block.
- `ask(prompt)` sends the document block and a text block through `chat()`, like `02-images`.
- The first request asks for a one-sentence summary. The second asks for a description of the photo on the first page and the values from the infobox.

Summary:

```
Earth is the third planet from the Sun and the only known astronomical object to harbor life, distinguished by its global ocean covering 70.8% of its surface and a dynamic atmosphere that sustains diverse environmental conditions.

usage: 9626 in / 49 out, cost $0.009871
```

Photo and infobox (shortened):

```
The photograph, titled "The Blue Marble" and taken during the Apollo 17 mission in December 1972, shows Earth from space as a spherical planet. The image displays the planet's distinctive blue oceans, white cloud formations, brown and tan continental landmasses, and swirling weather systems against the black backdrop of space.

- Aphelion: 152 097 597 km
- Perihelion: 147 098 450 km
...
- Atmospheric composition: 78.08% nitrogen, 20.95% oxygen, ≤1% water vapor, 0.9340% argon, 0.0415% carbon dioxide

usage: 9659 in / 420 out, cost $0.011759
```

- Four pages cost about 9,600 input tokens, so about 2,400 per page: each page is sent as its extracted text and as an image of the page. A PDF costs far more than its text alone.
- The title, mission and date of the photo come from its caption in the text ("The Blue Marble, Apollo 17, December 1972"). The oceans, clouds and landmasses come from the image itself.
- The infobox values came out as a clean list, with their units, so the table structure was understood.

Total cost of the run: about $0.022.

### Citations

When Claude answers from a document, users may assume the answer comes from its training data, and they have no way to check it. Citations show exactly which part of the source supports each statement, so there is a clear trail from the answer back to the document.

Citations are enabled on the document block with two fields:

```json
{
  "type": "document",
  "source": { "type": "base64", "media_type": "application/pdf", "data": "<base64>" },
  "title": "earth.pdf",
  "citations": { "enabled": true }
}
```

- `title` gives the document a readable name.
- `citations: { "enabled": true }` makes Claude track where it finds each piece of information.

The answer then comes back split into several `text` blocks. The blocks based on the document have a `citations` list, and each citation has:
- `cited_text`: the exact source text behind the statement;
- `document_index`: which document is cited, useful when several are sent;
- `document_title`: the title given to the document;
- `start_page_number` and `end_page_number`: where the cited text starts and ends.

The point is the UI: numbered markers after the statements, and on hover the cited text and its location. Users see that the answer is grounded in the source, can verify it, and can read the context around it.

Citations also work with plain text: `source: { "type": "text", "media_type": "text/plain", "data": articleText }`. A citation then has `start_char_index` and `end_char_index` instead of page numbers.

Use them when users need to verify information, when the documents are authoritative and users should be able to refer to them, when transparency about sources is critical, or when users may want to explore the context around a fact.

In TypeScript, `04-citations` asks "How did Earth's atmosphere and oceans form?" twice:
- `pdfDocument()` sends `../03-pdf/earth.pdf` with `title: 'earth.pdf'`; the citations are `page_location`.
- `textDocument()` sends `earth.txt`, extracted once from the same PDF with `pdftotext` (same CC BY-SA 4.0 credit, see `../03-pdf/earth-credit.txt`); the citations are `char_location`.
- `renderAnswer(message)` joins the text blocks, adds `[n]` after each cited block, then lists `[n] location: "cited_text"`, the same idea as `renderAnswer` in `4-tool-use/12-web-search`.

PDF source, 3 text blocks:

```
Earth's atmosphere and oceans were formed by volcanic activity and outgassing. Water vapor from these sources condensed into the oceans, augmented by water and ice from asteroids, protoplanets, and comets. [1] In this model, atmospheric greenhouse gases kept the oceans from freezing when the newly forming Sun had only 70% of its current luminosity. [2]

Citations:
[1] earth.pdf pages 4-5: "[42] Earth's atmosphere and oceans were formed by volcanic activity and outgassing. [43] Water vapor from these sources condensed into the oceans, augmented by water and ice from asteroids, protoplanets, and comets."
[2] earth.pdf pages 4-5: "[45] In this model, atmospheric greenhouse gases kept the oceans from freezing when the newly forming Sun had only 70% of its current luminosity."

usage: 11196 in / 116 out, cost $0.011776
```

Plain text source, 1 text block:

```
Earth's atmosphere and oceans were formed by volcanic activity and outgassing. Water vapor from these sources condensed into the oceans, augmented by water and ice from asteroids, protoplanets, and comets. [1]

Citations:
[1] earth_article chars 9940-10173: "[38] A After formation Earth's atmosphere and oceans were formed by volcanic activity and outgassing.[43] Water vapor from these sources condensed into the oceans, augmented by water and ice from asteroids, protoplanets, and comets."

usage: 4923 in / 70 out, cost $0.005273
```

- The answer stayed close to the source: the text blocks almost repeat the cited sentences.
- The PDF has 4 pages, but the citations say pages 4-5: `end_page_number` is exclusive, so the cited text is on page 4. The character range is also end-exclusive: `earthText.slice(9940, 10173)` returns exactly the `cited_text`.
- The cited text is cut on sentence boundaries and keeps noise from the source, such as reference markers (`[42]`) and a heading ("After formation").
- With citations, the PDF request cost 11,196 input tokens, about 1,600 more than the same PDF without citations in `03-pdf` (9,626): enabling citations adds input tokens.
- The plain text source cost 4,923 input tokens, less than half the PDF: no page images. It gave a shorter answer with one citation. The same text without citations costs 3,361 input tokens (see `05-no-cache`), so citations added about 1,560 tokens here too.

Total cost of the run: about $0.017.

### Prompt caching

Before generating any output, Claude does a lot of preprocessing on the input: it tokenizes the prompt, creates embeddings for each token, and adds context to each token from the surrounding text. Only then does it generate the answer. Without caching, all that work is thrown away after the response.

That is wasteful when follow-up requests repeat the same content. For example: "summarize this long text", the summary, then "focus more on X". The long text is preprocessed again, although Claude processed it moments before.

Prompt caching stores the preprocessing work instead of discarding it, like a lookup table: if the same content comes again, the stored work is reused. The first request writes to the cache, and the follow-up requests read from it.

- Benefits: faster responses, and a lower price for the cached part of the request.
- Cache duration: 5 minutes by default, and each reuse refreshes the timer at no extra cost. It can be extended to 1 hour, with a higher cache-write price.
- It only helps when the same content is sent again, and it pays off most when that content appears very often.
- Good fits: many questions about the same large document, or iterative editing where the base content stays the same.

The lesson has no code: the syntax comes in the next lesson. In TypeScript, `05-no-cache` measures the baseline without caching. It sends `earth.txt` from `04-citations` twice, with a different question each time, and prints the cache fields of `usage` and the duration (`performance.now()`):

```
=== request 1: In two sentences, how did Earth's atmosphere and oceans form?
input 3361, cache write 0, cache read 0, output 72, 1.28s, cost $0.003721

=== request 2: In two sentences, what protects Earth's surface from solar wind?
input 3361, cache write 0, cache read 0, output 68, 1.25s, cost $0.003701
```

- `cache_creation_input_tokens` and `cache_read_input_tokens` are always in `usage`, and stay 0 without caching.
- The second request paid for all 3,361 input tokens again, and took as long as the first. These numbers are the baseline for "Prompt caching in action".

Total cost of the run: about $0.007.

### Rules of prompt caching

Caching is not automatic: a cache breakpoint is added by hand on a block.
- The work for everything before the breakpoint, the block itself included, is cached.
- A follow-up request uses the cache only if the content up to and including the breakpoint is identical. A small change, such as adding the word "please", invalidates it and everything is processed again.
- Content after the breakpoint is processed normally.

The breakpoint needs the longhand form of a text block, because the shorthand string content has no place for it:

```json
{
  "role": "user",
  "content": [
    { "type": "text", "text": "<long prompt>", "cache_control": { "type": "ephemeral" } }
  ]
}
```

- A breakpoint covers all earlier messages, user and assistant, so a breakpoint on the last message caches the whole conversation up to it.
- Breakpoints also go on the system prompt, tool definitions, image blocks, and tool use and tool result blocks. The system prompt and the tools rarely change, so they are often where caching helps most.
- The request is processed in the order tools, system, messages. A breakpoint on the last tool caches all the tools.
- Up to 4 breakpoints per request, for example one after the tools and one partway through the conversation, so a change in one part does not drop the cache of the others.
- Minimum length: on `claude-haiku-4-5` the cached content must be at least 4,096 tokens, counted over everything before the breakpoint, not per block. Shorter content is processed without caching and no error comes back: `cache_creation_input_tokens` and `cache_read_input_tokens` both stay 0.

Prices on `claude-haiku-4-5` (not in the lesson): cache write $1.25 per 1M tokens (1.25x input), cache read $0.10 per 1M (0.1x input). `costUsd` in `lib.ts` counts only `input_tokens` and `output_tokens`, so the exercise computes the cost with the cache prices inline.

In TypeScript, `06-cache-rules` checks each rule with two requests. The question is always a separate text block after the breakpoint, so it can change without breaking the cache. `BREAKPOINT` is `{ type: 'ephemeral' }`, set on the article text block and on the PDF document block.

```
=== 1. below the minimum (4,096 tokens on claude-haiku-4-5)
text, first : input 3353, cache write 0, cache read 0, 1.14s, cost $0.003628
text, second: input 3353, cache write 0, cache read 0, 1.29s, cost $0.003653

=== 2. above the minimum, different questions after the breakpoint
pdf, question A: input 17, cache write 9614, cache read 0, 1.88s, cost $0.012379
pdf, question B: input 17, cache write 0, cache read 9614, 1.86s, cost $0.001298

=== 3. one word changed before the breakpoint
"Here is an article:"        : input 17, cache write 9618, cache read 0, 1.63s, cost $0.012384
"Here is an article, please:": input 17, cache write 9620, cache read 0, 1.74s, cost $0.012362
```

- Below the minimum: the breakpoint was accepted, with no error, and nothing was cached.
- With caching, `input_tokens` counts only the uncached part, here the 17 tokens of the question after the breakpoint. The cached tokens are reported separately.
- The first PDF request cost a bit more than without caching (the write is 1.25x). The second cost about 10x less: $0.0013 instead of $0.0124, even though the question changed.
- Adding one word before the breakpoint wrote the whole cache again.
- The cache read was not faster here (1.86s vs 1.88s): with about 9,600 cached tokens and one run, the speed gain did not show.

Total cost of the run: about $0.046.

### Prompt caching in action

Caching pays off for content sent again and again: large system prompts (for example a 6K-token coding assistant prompt), complex tool schemas, and repeated message content. In many applications this happens very often.

Tool schemas are cached with `cache_control` on the last tool. The lesson copies the list and the last tool before adding the field, so the original definitions stay untouched and a later reordering cannot leave a breakpoint in the middle of the list.

The system prompt is cached by turning it from a string into a text block:

```json
"system": [{ "type": "text", "text": "<system prompt>", "cache_control": { "type": "ephemeral" } }]
```

In `usage`: the first request shows the tokens written in `cache_creation_input_tokens`, the follow-up requests show the same number in `cache_read_input_tokens`, and changed content shows new cache creation tokens. One changed character in the tools or the system prompt invalidates the cache for that part.

The order is tools, system, messages. With a breakpoint on each, changing only the system prompt gives a partial read (the tools) and a write (the new system prompt), but only if the tools alone reach the minimum length: a breakpoint whose content is under the minimum writes nothing. So only the parts that changed are processed again.

It works best with stable tool schemas and system prompts, and with applications that send many requests with similar context often enough for the 5-minute cache (refreshed on each use, 1 hour optional).

In TypeScript, `07-cache-in-action` is a small assistant for the Earth article:
- three tools (`convert_units`, `get_planet_fact`, `find_in_article`), only schemas, never executed;
- `toolsWithCache(TOOLS)` copies the list and the last tool and adds the breakpoint to the copy;
- the system prompt is the instructions, a list of answering rules and `earth.txt`, sent as a text block with a breakpoint;
- `client.messages.create` is called directly, because `chat()` takes the system prompt as a string;
- the cost uses the cache prices, like `06-cache-rules`.

First run, with two tools and a system prompt of only the instructions and the article: no caching at all, `input 4234, cache write 0, cache read 0` on every request. `countTokens` showed why: the system prompt alone is 3,360 tokens, and any tool adds about 530 tokens of tool-use instructions that the API inserts itself. Those count in `input_tokens` but, judging by this run, not toward the 4,096-token minimum, so the cached content (about 3,700 tokens) was under it. Adding the answering rules and a third tool fixed it:

```
=== 1. same tools and system, different questions
question 1: end_turn, input 333, cache write 4312, cache read 0, cost $0.005978
question 2: end_turn, input 333, cache write 0, cache read 4312, cost $0.000904

=== 2. one character changed in the system prompt
question 2: end_turn, input 333, cache write 4312, cache read 0, cost $0.005863
```

- The second question read all 4,312 tokens from the cache and cost about 6.5x less.
- "sentence." changed to "sentence!" in the system prompt wrote all 4,312 tokens again, the tools included: the tools alone are far under 4,096 tokens, so their breakpoint caches nothing on its own and there is no partial read.
- 333 tokens stayed uncached on every request: the question and most of the tool-use instructions that the API adds, which are not part of the cached prefix.

Total cost of the runs: about $0.03.

### Code execution and the Files API

The Files API uploads a file (image, PDF, text, CSV...) once, in a separate call, and returns metadata with a unique file id. Messages then reference the id instead of carrying the base64 data. It helps when the same file is used many times, or when it is large.

Code execution is a server tool: the request only declares a predefined schema, with no implementation, and Claude may run Python in an isolated Docker container.

```json
{ "type": "code_execution_20250825", "name": "code_execution" }
```

- The container has no network access, so it cannot call external APIs.
- Claude can run code several times in one response, and reads the results to build the final answer.

Together: since the container has no network, the Files API is how data gets in and out. The CSV is uploaded, a `container_upload` block with its file id goes into the user message next to the request, Claude writes and runs code on the file, and the files it saves (plots, reports) are downloaded through the Files API.

```json
{
  "role": "user",
  "content": [
    { "type": "text", "text": "Run a detailed analysis to determine major drivers of churn. ..." },
    { "type": "container_upload", "file_id": "<file id>" }
  ]
}
```

The reply holds `text` blocks (the analysis), `server_tool_use` blocks (the code Claude decided to run) and code execution result blocks (the output). Files saved by the code appear as `bash_code_execution_output` blocks with a `file_id`, which is then downloaded. Other uses: image processing, document parsing and transformation, math and modeling, report generation.

In TypeScript, `08-code-execution` uses `streaming.csv` from the course download (`streaming.zip`): 500 users, with subscription tier, viewing habits, customer service interactions, monthly cost and `Churned`.
- `client.files.upload({ file: await toFile(csv, 'streaming.csv', { type: 'text/csv' }) })` uploads the file; the Files API is not a beta in SDK 1.8.0.
- `client.messages.create` sends the lesson prompt with the `container_upload` block and the `code_execution_20250825` tool (`chat()` only accepts custom tools).
- `printBlocks(message)` prints each block: `server_tool_use` with its `name` and input, `bash_code_execution_tool_result` with the return code, stdout and stderr.
- `outputFileIds(message)` collects the `file_id` of the `bash_code_execution_output` blocks, and `download(fileId)` reads the name with `client.files.retrieveMetadata` and writes the file into `output/` with `client.files.download`.

The server tool is split into two names in `server_tool_use`: `bash_code_execution` runs a shell command (`cd $INPUT_DIR && ls -lah && head -20 streaming.csv`, `cd /tmp && python churn_analysis.py`) and `text_editor_code_execution` views or creates files (`create /tmp/churn_analysis.py` with the whole script). The uploaded file is in the directory `$INPUT_DIR`.

Two complete runs, neither produced a plot:

```
run 1: stop_reason tool_use,   20242 in / 3036 out, cost $0.035422, output files: 0
run 2: stop_reason max_tokens, 19769 in / 6092 out, cost $0.050229, output files: 0
```

- Run 1: Claude wrote a script that read `/root/input/streaming.csv`, a path that does not exist, and got a traceback. After "Let me fix the path:" the reply stopped with `stop_reason: tool_use` on a plain `tool_use` block, which the first version of `printBlocks` did not print in full. The `default` case now prints the JSON of any other block.
- Run 2: the analysis script ran with return code 0 and printed the dataset overview. The reply then stopped at `max_tokens` while Claude was creating `/tmp/create_visualizations.py`, before any plot was saved.
- `output_tokens` was 6,092 with `max_tokens` 4,000: across the server-side code runs, the reply produced more output than the limit of a single generation.
- With the broad lesson prompt ("detailed analysis", "detailed plot"), Haiku writes long scripts, and every result goes back as input: about 20,000 input tokens per run. A narrower prompt (one or two specific breakdowns, one chart, short code) would be the cheaper way to get the plot.
- A third run with `max_tokens` 16,000 was stopped locally right after the upload, but the model request had already been sent: the server finished it anyway. `client.files.list()` later showed three files it generated, `churn_analysis.png`, `risk_segmentation.png` and `churn_summary_report.png`, and a `churn_analysis_detailed_report.txt`, each stored twice. Its usage never reached the script, so its cost is unknown. Stopping the client does not stop the work already sent.
- Uploaded and generated files stay in the Files API storage until deleted. One copy of each generated file was downloaded into `output/` with `client.files.download(id)`, then all the files, the three uploaded copies of `streaming.csv` included, were removed with `client.files.delete(id)`. Downloading and deleting make no model call.

The third run's report (`output/churn_analysis_detailed_report.txt`) matches the result shown in the lesson: 500 users, 193 churned (38.6%), and customer service interactions as the top driver.

```
DRIVER #1: CUSTOMER SERVICE INTERACTIONS (YEAR)
  Correlation Coefficient: 0.279
  Insight: Churned customers contact support 27.7% more frequently

DRIVER #2: TOTAL VIEWING HOURS (LAST MONTH)
  Correlation Coefficient: -0.246
  Insight: Churned customers watch 20% fewer hours

SUBSCRIPTION TIER (Statistically Significant, p=0.009)
  Premium 24.1% churn, Standard 39.5%, Basic 43.5%
```

- The other drivers are lower engagement (binge sessions, unique titles, session length) and the subscription tier.
- Not every label is right: the genre effect is called "Marginally Significant" with p=0.118, which is not significant at the usual 0.05 level. Generated analysis still needs a review.

Total cost of the two complete runs: about $0.085, plus the third run, not measured.

### Quiz

Done, 7 of 7 correct.
