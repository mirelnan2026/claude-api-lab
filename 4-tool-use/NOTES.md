# 4. Tool use with Claude

Course module: Tool use with Claude.

## Tool use with Claude
- [x] Introducing tool use
- [x] Project overview
- [x] Tool functions
- [ ] Tool schemas
- [ ] Handling message blocks
- [ ] Sending tool results
- [ ] Multi-turn conversations with tools
- [ ] Implementing multiple turns
- [ ] Using multiple tools
- [ ] Fine grained tool calling
- [ ] The text edit tool
- [ ] The web search tool
- [ ] Quiz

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
