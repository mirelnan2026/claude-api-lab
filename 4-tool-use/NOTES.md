# 4. Tool use with Claude

Course module: Tool use with Claude.

## Tool use with Claude
- [x] Introducing tool use
- [x] Project overview
- [x] Tool functions
- [x] Tool schemas
- [x] Handling message blocks
- [x] Sending tool results
- [x] Multi-turn conversations with tools
- [x] Implementing multiple turns
- [x] Using multiple tools
- [x] Fine grained tool calling
- [x] The text edit tool
- [x] The web search tool
- [x] Quiz

## Notes

### Introducing tool use

By default Claude only knows its training data: no current events, real-time data or access to your systems. Asked "What's the weather in San Francisco?", it can only say it has no up-to-date information.

Tool use is a structured back-and-forth between your server and Claude:
1. Initial request: the question, plus instructions on how Claude can ask for extra data.
2. Tool request: Claude decides it needs more information and asks for specific data.
3. Data retrieval: your code fetches it (an external API, a database).
4. Final response: you send the data back, and Claude answers using the question and the fresh data.

- Claude never runs anything itself. It only asks; your code decides how to get the data.
- It takes two API calls: the first ends with Claude's request for data, the second with the final answer.
- Benefits: real-time information, integration with external systems, and answers based on the latest data.

In TypeScript, `01-intro` uses no tool syntax yet (that starts in the next lessons). It asks "What is today's date and what day of the week is it?" twice:
- without data: Claude answers that it has no access to real-time information and suggests checking a device;
- with `<current_date>` filled by `new Date().toISOString()`: Claude answers "Today's date is November 19, 2026 and it is a Thursday", which is correct.

The second call does steps 3 and 4 by hand, but our code decided up front which data to send. With tool use, Claude decides when and what it needs. Total cost about $0.0007.

### Project overview

The module project is a reminder assistant: "Set a reminder for my doctor's appointment. It's a week from Thursday" should get "OK, I will remind you."

Three limitations stand in the way, and each one gets a tool:

| Limitation | Tool |
|---|---|
| Claude may know the date, but not the exact time | `get_current_datetime` |
| Claude is not reliable at date arithmetic, especially far into the future | `add_duration_to_datetime` |
| Claude has no way to set a reminder | `set_reminder` |

The tools are built one at a time, simplest first. In the end Claude combines them: get the current time, add the duration, set the reminder. The principle: when the model has a limitation, extend it with a tool instead of working around it in the prompt.

In TypeScript, `02-project-overview` checks the date arithmetic limitation with no tools yet. It sends the current datetime in `<current_datetime>`, asks Claude for the date after each duration (`YYYY-MM-DD` only), and compares it with the date calculated by `addDuration` using UTC `Date` methods. That function is what the `add_duration_to_datetime` tool will do later.

Run from 2026-11-19T20:22Z (checked against Python's `datetime`):

| Duration | Claude | Correct | |
|---|---|---|---|
| +10 days | 2026-11-29 | 2026-11-29 | OK |
| +100 days | 2027-02-27 | 2027-02-27 | OK |
| +1000 days | 2029-08-16 | 2029-08-15 | wrong by one day |
| +2500 hours | 2026-12-23 | 2027-03-04 | wrong by over two months |

- Short durations are fine; 1000 days is off by one, the kind of error that is easy to miss.
- Hours are the worst: 2500 hours is 104 days and 4 hours, and Claude answered about 34 days. A wrong reminder date with no warning is exactly why the tool is needed.
- Total cost about $0.0005.

### Tool functions

A tool function is a plain function in your code that runs when Claude asks for extra data. If a user asks "What time is it?", Claude asks for the time, and your code calls the function and sends back the result.

Best practices:
- Descriptive names for the function and its parameters.
- Validate inputs: raise an error when a required parameter is empty or invalid.
- Meaningful error messages: Claude sees them and may retry the call with corrected parameters ("Location cannot be empty" tells it exactly what to fix).

The first tool of the project, from the lesson:

```python
def get_current_datetime(date_format="%Y-%m-%d %H:%M:%S"):
    if not date_format:
        raise ValueError("date_format cannot be empty")
    return datetime.now().strftime(date_format)
```

The format parameter lets Claude ask for the time in the shape it needs: `"%H:%M"` gives `"14:30"`. The function is only the first step; the JSON schema that describes it to Claude and the chat integration come next.

In TypeScript, `03-tool-functions` has `getCurrentDatetime(dateFormat = '%Y-%m-%d %H:%M:%S')`. JavaScript has no `strftime`, so it replaces the six codes the lesson uses (`%Y %m %d %H %M %S`) by hand, with `padStart(2, '0')` and `getMonth() + 1` because months start at 0. It uses local time, like `datetime.now()`. No API call, so it runs without `.env` and costs nothing.

Run output:

```
default: 2026-11-19 22:29:25
%H:%M:   22:29
empty:   date_format cannot be empty
```

### Tool schemas

Claude never sees the function's code, only a description of it with three parts:
- `name`: a clear, descriptive name (`get_weather`).
- `description`: what the tool does, when to use it and what it returns. Aim for 3-4 sentences.
- `input_schema`: a JSON Schema of the arguments, with a detailed description for each one and the list of required ones.

JSON Schema is not AI specific: it is an older data validation standard that the AI community adopted for describing function parameters.

The easy way to write one is to ask Claude: give it the function code and the Anthropic tool use docs, with "Write a valid JSON schema spec for the purposes of tool calling for this function. Follow the best practices listed in the attached documentation."

Conventions from the lesson: name the schema after the function (`get_current_datetime_schema`) and type it with the SDK type (`ToolParam` in Python) so mistakes in the schema show up before the API call.

In TypeScript, `04-tool-schemas` copies `getCurrentDatetime` from `03-tool-functions` and adds `getCurrentDatetimeSchema: Anthropic.Tool` (the TypeScript equivalent of `ToolParam`). `name` stays `get_current_datetime` in snake_case, because that is the name Claude sees.

The schema has to describe our function, not the course's. The course says "Uses Python's strftime format codes", but our TypeScript function only replaces six codes, so the `date_format` description lists exactly those, and says any other text is returned as is:

```json
{
  "name": "get_current_datetime",
  "description": "Returns the current local date and time as a string, formatted with the given format. Use it whenever you need the current date or time, for example to answer \"what time is it\" or before calculating a date relative to now. You do not know the current time yourself, so call this tool instead of guessing.",
  "input_schema": {
    "type": "object",
    "properties": {
      "date_format": {
        "type": "string",
        "description": "Format of the returned datetime. Supported codes: %Y (4-digit year), %m (month, 01-12), %d (day, 01-31), %H (hour, 00-23), %M (minute, 00-59), %S (second, 00-59). Any other text is returned as is. Must not be empty.",
        "default": "%Y-%m-%d %H:%M:%S"
      }
    },
    "required": []
  }
}
```

No API call yet; the schema goes to Claude in the next lessons.

### Handling message blocks

To give Claude tools, add the `tools` parameter to the request: a list of tool schemas.

When Claude decides to use a tool, the reply is a multi-block message. `content` can hold:
- a text block: text for the user ("Let me find that information for you");
- a `tool_use` block: instructions for your code, with `id` (links the call to its result), `name` (the tool to call) and `input` (the arguments as an object).

`stop_reason` is `tool_use` instead of `end_turn`: Claude stopped to wait for data.

The API stores no history, so the assistant message goes back into `messages` with its whole `content`, every block. Keeping only the text drops the `tool_use` block, and the next request has no call to attach the tool result to. Helpers like `addUserMessage` and `addAssistantMessage` need to accept a list of blocks, not only a string.

The full flow: send the user message with the schema, receive text and `tool_use` blocks, run the function, send the result with the whole history, receive the final answer. This lesson covers the first two steps.

In TypeScript, `05-message-blocks` calls `client.messages.create` directly with `tools: [getCurrentDatetimeSchema]`, because `chat` in `lib.ts` returns only the text. It prints `stop_reason`, each block through a `switch` on `block.type`, and the history after `messages.push({ role: 'assistant', content: message.content })`. The tool is not run yet.

Run with "What is the exact time, formatted as HH:MM:SS?" (id redacted), cost about $0.001:

```json
[
  { "role": "user", "content": "What is the exact time, formatted as HH:MM:SS?" },
  {
    "role": "assistant",
    "content": [
      {
        "type": "tool_use",
        "id": "toolu_...",
        "name": "get_current_datetime",
        "input": { "date_format": "%H:%M:%S" },
        "caller": { "type": "direct" }
      }
    ]
  }
]
```

- `stop_reason` was `tool_use`.
- Claude turned "HH:MM:SS" into `%H:%M:%S` on its own, from the codes listed in the schema.
- There was no text block this time, only the `tool_use` block. The text block is optional, so code must not assume it is there.
- The SDK adds a `caller` field to the block (`direct` means our code is the one that runs the tool).
- Tools cost input tokens: this one short question cost about $0.001, more than both calls of `01-intro` together ($0.0007), because the tool definitions are added to the input.

### Sending tool results

After Claude asks for a tool, your code runs the function with the arguments from the `tool_use` block's `input`, and sends the result back in a `tool_result` block inside a user message:
- `tool_use_id`: must match the `id` of the `tool_use` block it answers;
- `content`: the tool output, as a string;
- `is_error`: `true` if the function failed.

Claude can ask for several tools in one reply ("What's 10 + 10 and what's 30 + 30?" gives two `tool_use` blocks). Each gets its own `tool_result` with the matching id, so the results can be matched even in a different order.

The follow-up request sends the whole history (user question, assistant message with the `tool_use` block, user message with the `tool_result` block) and still includes `tools`, because Claude needs the schema to understand the tool blocks in the history. The final reply has `stop_reason: end_turn`.

In TypeScript, `06-tool-results`:
- `findToolUse` finds the block by `type === 'tool_use'`. The course reads `content[1]`, assuming a text block first, but in `05-message-blocks` there was no text block.
- `runTool` casts `input` to `{ date_format?: string }` (the SDK types it `unknown`, the schema only describes it to Claude) and calls `getCurrentDatetime`. A thrown error is not rethrown: it goes back with `is_error: true` and the `describeError` message, so Claude can retry or explain.
- The tool result is typed `Anthropic.ToolResultBlockParam`.

Run, total cost about $0.002 for the two requests:

```
request 1: stop_reason tool_use
tool: get_current_datetime({"date_format":"%H:%M:%S"}) -> "23:03:42"
request 2: stop_reason end_turn

The exact time is **23:03:42** (11:03:42 PM).
```

The time matched the system clock (`date` printed 23:03:43 a second later).

### Multi-turn conversations with tools

One question can need several tools in sequence. For "What day is 103 days from today?" Claude first asks for `get_current_datetime`, and only after seeing the result asks for `add_duration_to_datetime`. Your code cannot know the number of turns in advance, so it runs a loop:

```
while true:
    reply = chat(messages)
    add the whole reply to the history
    if the reply asks for no tool: done, it is the final answer
    run the requested tools, add the tool_result blocks as a user message
```

Before the loop (next lesson), the helpers are refactored:
- `add_user_message` / `add_assistant_message` accept a string, a list of blocks or a whole `Message` (its `.content` is used).
- `chat` accepts `tools` and returns the whole message instead of only the text, so `tool_use` blocks and `stop_reason` are kept.
- `text_from_message` joins the text blocks (in this repo: `extractText` in `lib.ts`).

In TypeScript:
- `lib.ts`: `ChatOptions` has `tools?: Anthropic.Tool[]`, passed to `client.messages.create`, and `ChatReply` has `message: Anthropic.Message` next to `text`, `stopReason` and `usage`. `text` stays so the earlier exercises run unchanged.
- `07-multi-turn-tools` has `addUserMessage` and `addAssistantMessage` taking `string | Anthropic.ContentBlockParam[] | Anthropic.Message`; a small `toContent` returns the string or the list as is, or the `content` of a `Message`. It redoes the `06-tool-results` flow with `chat(messages, { maxTokens, tools })` and the helpers, still one tool and no loop.

Run, total cost about $0.002, same shape as 06:

```
request 1: stop_reason tool_use
tool: get_current_datetime({"date_format":"%H:%M:%S"}) -> "10:05:13"
request 2: stop_reason end_turn

The exact time is **10:05:13**.
```

### Implementing multiple turns

`stop_reason` tells whether to keep going: `tool_use` means Claude waits for tool results; anything else means the reply is the final answer.

The conversation loop: call Claude with the tools, add the whole reply to the history, stop if `stop_reason` is not `tool_use`, otherwise run the tools and add their results as a user message, then repeat.

- One reply can hold several `tool_use` blocks ("10 + 10" and "30 + 30"). `run_tools` answers each one with a `tool_result` carrying its `tool_use_id`, and all results go back in a single user message.
- Every `tool_use` must get a `tool_result`, even when the tool fails: then `content` is `"Error: ..."` and `is_error` is `true`.
- The output is serialized with `json.dumps`, because a tool may return an object and `content` is a string.
- `run_tool(name, input)` routes a call by tool name. A new tool is one more branch; the loop does not change.

In TypeScript, `08-multiple-turns`:
- `runTool(name, input)` is a `switch` on the name; an unknown name throws, and the error goes back to Claude like any tool error.
- `runTools(message)` loops over every `tool_use` block (not only the first, as `findToolUse` did), with a `try/catch` per call, and serializes outputs with `JSON.stringify`.
- `runConversation(messages)` is the loop, capped at `MAX_TURNS = 5` instead of the course's `while True`, so a loop that keeps asking for tools cannot spend the credit. It returns the final text, the number of turns and the cost.

Run with "What is today's date, and what is the time in HH:MM?", total cost about $0.002:

```
turn 1: stop_reason tool_use
  tool: get_current_datetime({"date_format":"%Y-%m-%d %H:%M"})
     -> "2026-11-20 10:45"
turn 2: stop_reason end_turn

Today's date is **November 20, 2026** (2026-11-20), and the time is **10:45** (HH:MM format).
```

Claude did not make two calls: it combined both needs into one `date_format` (`%Y-%m-%d %H:%M`), which the schema's list of codes allows. The loop still handles several blocks per reply and several turns; the next lesson's second tool makes Claude use them.

### Using multiple tools

With the loop in place, a new tool takes four steps and nothing else changes:
1. write the tool function;
2. write its schema;
3. add the schema to the `tools` list;
4. add a case for it in `run_tool`.

The reminder project gets its other two tools: `add_duration_to_datetime` (Claude is unreliable at date arithmetic) and `set_reminder` (the course version only prints the reminder). The test, "Set a reminder for my doctors appointment. Its 177 days after Jan 1st, 2050.", needs both in sequence, because the reminder date depends on the calculation.

In TypeScript, `09-multiple-tools` is `08-multiple-turns` plus two tools (the course provides them in Python; here they are written by hand):
- `addDurationToDatetime(datetime, duration, unit = 'days')` takes `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SS` and returns `YYYY-MM-DDTHH:MM:SS`. Units: minutes, hours, days, weeks, months, years (an `enum` in the schema). The time has no time zone, so the arithmetic uses UTC methods and a daylight saving change cannot shift it. `addMonths` caps the day at the end of the target month, because `setUTCMonth` overflows (Jan 31 + 1 month would be Mar 3). It validates the format, real dates, whole durations and the unit, with messages Claude can act on.
- `setReminder(content, timestamp)` validates both, prints the reminder and returns a confirmation string.
- The schemas tell Claude when to use each tool, and that `set_reminder` does no date arithmetic.

Run, total cost about $0.005:

```
turn 1: stop_reason tool_use
  tool: add_duration_to_datetime({"datetime":"2050-01-01","duration":177,"unit":"days"})
     -> "2050-06-27T00:00:00"
turn 2: stop_reason tool_use
  tool: set_reminder({"content":"Doctor's appointment","timestamp":"2050-06-27T00:00:00"})
  >>> Setting the following reminder for 2050-06-27T00:00:00: Doctor's appointment
     -> "Reminder set for 2050-06-27T00:00:00: Doctor's appointment"
turn 3: stop_reason end_turn

Perfect! I've set a reminder for your doctor's appointment on **June 27, 2050** at 00:00 (midnight).
```

- The date is right: January to May have 151 days, 177 - 151 = 26 more days, so June 27.
- Claude did not call `get_current_datetime`: the start date was in the question, so the current time was not needed.
- Three turns, because `set_reminder` needed the result of `add_duration_to_datetime`. The tools ran one after another, not in the same reply.

### Fine grained tool calling

With streaming, the arguments of a tool call arrive in pieces, as `input_json_delta` events (`content_block_delta` with `partial_json`). In TypeScript the stream helper exposes them as `stream.on('inputJson', (partialJson, snapshot) => ...)`:
- `partialJson` is the new piece of text;
- `snapshot` is everything received so far, parsed leniently into an object even while the JSON is incomplete.

By default the API buffers the chunks of each top-level key, validates the key-value pair against the schema, and only then sends them all at once. The stream looks like pauses followed by bursts.

`eager_input_streaming: true` on the tool turns that off:
- chunks are sent as soon as they are generated;
- the JSON is no longer validated and may be invalid (for example `"word_count": undefined`), so parsing it needs a `try/catch`.

It is worth it when the user should see progress, or processing should start early. For most apps the default is enough.

In TypeScript, `10-fine-grained` streams a `save_article` call (`abstract` string and `meta` object) twice, once with the plain schema and once with `{ ...schema, eager_input_streaming: true }`. `tool_choice: { type: 'tool', name: 'save_article' }` forces the call, so every run streams arguments and no text. Empty `partialJson` strings (the first event of a tool call) are skipped. The raw text is collected and parsed with `JSON.parse` in a `try/catch`. The tool is never run.

Run, total cost about $0.003 (times in ms since the request, chunk lengths shortened):

```
--- default (buffered and validated per top-level key)
chunks (ms: length):
  1567:7  1567:7  ... 70 chunks at 1567-1568 ...  1568:4  1971:7  ... 24 chunks at 1971 ...  1971:8

--- eager_input_streaming: true
chunks (ms: length):
  516:30  532:4  554:20  580:22  602:9  623:5  650:19  ...  2019:2  2135:1

variant   chunks   first chunk   total     valid JSON
default   94       1567 ms       1972 ms   true
eager     60       516 ms        2138 ms   true
```

- Default: nothing for 1.5 s, then the whole `abstract` within one millisecond, then nothing for 0.4 s, then the whole `meta` at once. Those are the two top-level keys, each sent after validation. The API also re-splits buffered values into 7-character chunks.
- Eager: a chunk about every 25 ms from 0.5 s on, with lengths that follow the generation.
- The first chunk came 1 s earlier with eager streaming. The total time was about the same (a previous run gave 2261 ms default and 1936 ms eager), because generating the tokens takes the same time either way.
- The JSON was valid in both runs. Invalid JSON is possible with eager streaming, not guaranteed.

### The text edit tool

The text editor is a tool built into Claude, but only its schema is built in. The request sends a small stub, Claude expands it into the full schema, and our code still implements every command. The stub depends on the model (the current list is in the text editor tool docs):

```json
{ "type": "text_editor_20250728", "name": "str_replace_based_edit_tool" }
```

Claude 3 models use `text_editor_20250124` with the name `str_replace_editor`.

The commands arrive in `tool_use.input.command`:

| command | input | does |
|---|---|---|
| `view` | `path`, `view_range?` | shows a file with line numbers, or lists a directory |
| `str_replace` | `path`, `old_str`, `new_str` | replaces text; `old_str` must appear exactly once |
| `create` | `path`, `file_text` | creates a new file |
| `insert` | `path`, `insert_line`, `insert_text` | inserts text after a line (0 = at the top) |

Errors go back as a `tool_result` with `is_error: true`, as with custom tools. It is useful for apps that edit files programmatically, in effect a small AI code editor with full control over what Claude may touch.

In TypeScript, `11-text-editor`:
- The stub is typed `Anthropic.ToolTextEditor20250728`. It is not an `Anthropic.Tool`, so `chat()` in `lib.ts` does not accept it, and the loop calls `client.messages.create` directly.
- `resetWorkspace()` recreates `workspace/` next to the script on every run, with a `main.ts` holding only `function greeting() {}`. The folder is gitignored and excluded from `npm run typecheck`, because its files are Claude's output.
- `resolveInWorkspace(path)` maps `./main.ts`, `main.ts` and `/main.ts` to the workspace and refuses anything that resolves outside it. Our code writes whatever Claude asks for, so the path check is the safety boundary.
- `runTextEditor(input)` is a `switch` on `command`, with one plain function per command over sync `fs` calls.
- `MAX_TOKENS` is 1500, because Claude writes whole files inside the tool input.

Run with "Open ./main.ts and write a function that calculates pi to the 5th digit. Then create ./test.ts to test your implementation.", total cost $0.018:

```
turn 1: stop_reason tool_use, 1279 input tokens
  view .
turn 2: stop_reason tool_use, 1411 input tokens
  view ./main.ts
turn 3: stop_reason tool_use, 1524 input tokens
  str_replace ./main.ts
turn 4: stop_reason tool_use, 2034 input tokens
  create ./test.ts
turn 5: stop_reason end_turn, 2814 input tokens
```

- Claude looked at the directory first, then the file, then edited it, then created the test: the order the lesson describes.
- The first request already had 1279 input tokens for a one-line prompt: the stub expands into the full schema. Every turn sends it again, together with the growing history.
- `main.ts` got `calculatePi()` with Machin's formula (pi/4 = 4·arctan(1/5) - arctan(1/239)) and was exported. Claude replaced `greeting()` instead of keeping it next to the new function.
- `npx tsx 4-tool-use/11-text-editor/workspace/test.ts` passes all 4 tests: the result is 3.141592653589794, which rounds to 3.14159.

### The web search tool

Web search is a server tool: Anthropic runs the search inside the same request. There is no `tool_use` stop, no function to write and no `tool_result` to send. The request only adds a stub, and the organization must enable web search in the Console (Settings, Capabilities) first.

```json
{ "type": "web_search_20250305", "name": "web_search", "max_uses": 5, "allowed_domains": ["nih.gov"] }
```

- `max_uses` caps the searches per request. One search returns several results, but Claude may decide to search again.
- `allowed_domains` restricts the results to given domains, for example `nih.gov` (PubMed) for evidence-based medical answers.

The reply holds several block types:
- `server_tool_use`: the search Claude ran, with `input.query`;
- `web_search_tool_result`: `content` is a list of `web_search_result` blocks (`title`, `url`, `page_age`), or an error object;
- `text`: the answer, split into several blocks, each with optional `citations`;
- a citation of type `web_search_result_location`: `url`, `title` and `cited_text`, the exact source text behind a statement.

They are meant for a UI: the sources as a list on top, the text as normal content, and the citations inline next to the statements they support.

Cost: $10 per 1,000 searches, plus the results, which enter the context as input tokens. `usage.server_tool_use.web_search_requests` counts the searches.

In TypeScript, `12-web-search`:
- The stub is typed `Anthropic.WebSearchTool20250305`, with `max_uses: 2` and `allowed_domains: ['nih.gov']`. The single request goes through `client.messages.create`, because `chat()` only accepts custom tools.
- `printBlocks(message)` prints each block's type and its main field.
- `renderAnswer(message)` numbers the sources by url, prints them first, appends `[n]` after each cited text block, and then lists `[n] title — "cited_text"`.

First run with "What are the most effective exercises for building leg strength, according to research?": no search at all. The reply was one `text` block answered from memory, with 0 citations, 2228 input tokens, `web_search_requests` 0, cost $0.004. Claude decides when to search, and "according to research" was not enough.

Second run with "Search for research on the most effective exercises for building leg strength, and summarize what it found.", cost $0.012 in tokens + $0.01 for the search:

```
server_tool_use: web_search {"query":"most effective exercises building leg strength research"}
web_search_tool_result: 9 results
text: 0 citations, "Based on the research found, here are the most effective exe"
text: 1 citations, "Squats are compound exercises that train primarily the muscl"
...
text: 2 citations, "POWER training is highly effective at improving muscular and"

usage: 10030 in / 429 out, 1 searches
```

Rendered (shortened):

```
Sources:
  [3] Weighted-squat exercise machine and belt (https://image-ppubs.uspto.gov/...)
  [4] Leg press exercise machine (https://image-ppubs.uspto.gov/...)
  [9] Web-Based Exercise and Nutrition Intervention ... - PubMed (https://pubmed.ncbi.nlm.nih.gov/39882993/)

Bodybuilders consider squats the best leg training exercise, mainly because they have been shown to work. [3]

Citations:
  [3] Weighted-squat exercise machine and belt — "Bodybuilders consider squats the best leg training exercise, ..."
```

- One search with 9 results raised the input from about 2,200 to 10,030 tokens. The search results are most of the cost.
- The answer came as 11 `text` blocks: the cited sentences are separate blocks, so each citation sits next to its own sentence.
- `allowed_domains: ["nih.gov"]` was in the request body (checked by printing it before sending), but only 2 of the 9 results were on nih.gov. The others came from uspto.gov (patents), arxiv.org and clinicaltrials.gov, and one was unrelated (a paper on language models).
- Every citation came from a patent or a trial protocol, not from a study about leg strength. The citations make the sources visible, and here they show the answer is weakly supported.

### Quiz

Done, 7 of 7 correct.
