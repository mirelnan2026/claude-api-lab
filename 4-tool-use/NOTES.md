# 4. Tool use with Claude

Course module: Tool use with Claude.

## Tool use with Claude
- [x] Introducing tool use
- [ ] Project overview
- [ ] Tool functions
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
