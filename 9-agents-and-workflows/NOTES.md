# 9. Agents and workflows

Course module: Agents and workflows (optional).

## Agents and workflows
- [x] Agents and workflows
- [x] Parallelization workflows
- [x] Chaining workflows
- [x] Routing workflows
- [x] Agents and tools
- [x] Environment inspection
- [x] Workflows vs agents
- [x] Quiz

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

### Parallelization workflows

One request that has to weigh every option at once does a lot of work in one go. Without criteria the answer is unreliable, and with the criteria of every option in one large prompt Claude has to balance all of them together.

The parallelization pattern:

1. **Split** the task into sub-tasks, for example one request per material, each with only that material's criteria.
2. **Run** the sub-tasks in parallel.
3. **Aggregate** the results in a final request that compares them and decides.

The sub-tasks do not have to be identical: each can have its own prompt, tools or criteria. Benefits: each request focuses on one aspect; each prompt can be tested and improved alone; a new option is one more request, with no change to the others; results are more consistent. Use it when a decision splits into evaluations that do not depend on each other.

Exercise `02-parallelization`: a text description of a part (an outdoor pump bracket, 5 kg load, must survive drops, 10,000 parts) instead of the lesson's image, to save about 1,500 input tokens per request. Three requests, for metal, polymer and ceramic, start together with `Promise.all`; then `recommend()` compares the three analyses. `MAX_TOKENS = 150`.

Run result (4 calls, $0.001807):

```
[metal, 1.46 s]   Score: 8/10. ... strength/stiffness for the 5 kg load and drop impact, ... coatings ...
[polymer, 1.52 s] Score: 4/10. ... most polymers will creep excessively under a constant 5 kg load ...
[ceramic, 1.11 s] Score: 3/10. Ceramic's brittleness makes it unsuitable for a part that must survive drops ...
parallel step: 1.54 s wall time

recommendation: ... metal is the clear choice ...
```

The three requests took 4.09 s together but 1.54 s of wall time, about the slowest one. Each analysis stayed on its own criteria: the ceramic one is decided by brittleness, the polymer one by creep.

### Chaining workflows

Chaining splits a large task into sequential sub-tasks, each one built on the output of the one before. Unlike parallelization, the steps cannot run at the same time. Example from the lesson, a tool that makes and posts short videos: find trending topics, pick one (Claude), research it (Claude), write a script (Claude), make the video with an avatar and text-to-speech, post it.

Benefits: large tasks become small steps that cannot be parallelized; non-LLM processing can run between the steps; each request keeps Claude focused on one aspect.

**The long prompt problem:** an article with many constraints (no AI authorship, no emojis, no cliches, professional tone) can still come back breaking some of them. The chaining fix is two requests: accept the first draft as it is, then send it back with targeted revision steps, so the second request does nothing but the revision.

Use it when a task has many requirements, when Claude keeps ignoring some constraints of a long prompt, when outputs need processing or validation between steps, or to keep each request small.

Exercise `03-chaining`: `writeDraft()` asks for an article of about 120 words on Python functions with the lesson's four constraints; `checkArticle()` counts emojis and AI mentions with regexes (the non-LLM step); `revise()` sends the draft with the lesson's three revision steps; the check runs again on the revised article. `MAX_TOKENS = 300`.

Run result (2 calls, $0.002082):

```
check draft: 0 emojis, AI mentions: none
check revised: 0 emojis, AI mentions: none
```

Haiku 4.5 kept every constraint in the first request: a plain technical article with a heading and two code blocks. The revision returned the same text, so the second request cost money and changed nothing. The problem the lesson shows needs a longer prompt, or a model that breaks the constraints; with a code check already between the steps, the revision could run only when the check finds something.

### Routing workflows

Different kinds of requests need different handling, and one generic prompt handles none of them well. A video script tool, for example, should explain "programming" and entertain with "surfing".

Routing defines categories, each with its own prompt template (the lesson has six: Entertainment, Educational, Comedy, Personal vlog, Reviews, Storytelling), and works in two steps:

1. **Categorization:** a first request puts the input into one of the listed categories, with the topic and the categories in XML tags.
2. **Specialized processing:** code picks the category's template and a second request does the work.

The input goes to one pipeline only, so each pipeline (workflow, prompts, tools) can be tuned for its category. Use it when requests vary widely, the categories are clear, Claude categorizes them reliably, and the specialized handling is worth the extra request. Typical uses: customer service bots and content generation tools.

Exercise `04-routing`: three categories (Educational, Entertainment, Comedy) with a three-sentence script template each. `categorize()` asks for the category name only (`ROUTER_MAX_TOKENS = 10`) and the code throws if the name is not a key of `TEMPLATES`; `writeScript()` fills in the template (`SCRIPT_MAX_TOKENS = 150`). Topics: "Python functions" and "surfing".

Run result (4 calls, $0.001633):

```
=== Python functions -> Educational
Imagine you're a coffee shop manager who needs to brew coffee the same way every single time—that's what
a Python function does ... Here's the question to leave your viewers thinking: ...

=== surfing -> Entertainment
A surfer paddles out into crystalline blue water as golden sunlight sparkles across the waves ...
```

Each topic got the expected category, and each template shaped the script: an analogy, an example and a closing question for the educational one, camera shots and visual detail for the entertainment one. An earlier run with "Reply with the script only." in the templates got markdown headings and scene labels, and both scripts were cut off at 150 tokens. The templates now ask for plain text with no headings, scene labels or markdown, and `writeScript()` throws when `stop_reason` is `max_tokens`.

### Agents and tools

Workflows fit tasks whose steps are known. An agent gets a goal and a set of tools and works out how to combine the tools itself. One agent can then handle many different tasks, at a cost in reliability and money.

The power comes from combining simple tools. With the three datetime tools from module 4:
- "What's the time?": `get_current_datetime` only;
- "What day of the week is it in 11 days?": `get_current_datetime`, then `add_duration_to_datetime`;
- a gym reminder next Wednesday: possibly all three;
- "When does my 90-day warranty expire?": Claude asks for the purchase date first.

**Tools should be reasonably abstract.** Claude Code has generic tools (bash, read, write, edit, glob, grep) and no "refactor code" or "install dependencies" tools; it builds those tasks out of the basic tools, including cases its authors never planned for. A social media video agent would get `bash` (with FFMPEG), `generate_image`, `text_to_speech` and `post_media`, enough for a plain "make and post a video" run and for an interactive one that shows a sample image and waits for approval.

Exercise `05-agents-tools`: the loop and tools of `4-tool-use/09-multiple-tools`, copied, run on three tasks from the lesson, each with a new history. The tool names from every `tool_use` block are collected into the chain Claude chose. `MAX_TOKENS = 200`, `MAX_TURNS = 5`.

Run result (8 requests, $0.013921), run on Saturday 2026-12-05:

```
=== What day of the week is it in 11 days?
chain: get_current_datetime -> add_duration_to_datetime
answer: In 11 days, it will be **Wednesday, December 16, 2026**.
3 turns, cost $0.004917

=== Set a reminder to go to the gym next Wednesday.
chain: get_current_datetime -> add_duration_to_datetime -> set_reminder
answer: ... on **Wednesday, December 11th, 2026 at 9:00 AM** ...
4 turns, cost $0.007456

=== When does my 90-day warranty expire?
chain: no tools
answer: ... I need to know when the warranty started. ...
1 turns, cost $0.001548
```

The chains match the lesson: two tools, three tools, and a question instead of a tool call. The gym reminder is wrong, though: 2026-12-11 is a Friday, and next Wednesday was 2026-12-09 (or 2026-12-16). None of the tools returns the day of the week, so Claude guessed it, added 6 days and still called the result Wednesday. The first answer (Wednesday, December 16) is right, but from the same guessing. A `%A` (weekday) code in `get_current_datetime` would give the agent the missing fact. This is the reliability trade-off of agents: each plan looks reasonable, and the mistake only shows when the result is checked.

### Environment inspection

Claude acts blind unless it can observe the results of its actions. With computer use, every action (typing, a click) is followed by a screenshot, because a click can open a page, open a menu or do nothing, and Claude cannot know which without looking. In the lesson's example Claude typed "Did you read @" and the screenshot showed only "Did you re".

The same holds for files: read before writing. Asked to add an `/items` route, Claude first reads `main.py`, then edits it without breaking what is there.

A system prompt can tell the agent how to inspect its work. A video agent could run whisper.cpp for captions with timestamps to check where the dialogue falls, extract frames with FFmpeg to look at the picture, and compare the result with the original requirements.

Benefits: progress tracking, error handling, quality assurance before a task is called done, and behavior that adapts to what the agent sees. The design question for every tool: "How will Claude know if this action worked?" Answers: read a file before changing it, take a screenshot after a UI action, check an API response, validate output against the requirements.

Exercise `06-environment-inspection`: the agent of `05-agents-tools` on the task it got wrong, "Set a reminder to go to the gym next Wednesday.". Every tool result now ends with the weekday, for example `2026-12-13T00:00:00 (Sunday)`, and the system prompt tells the agent to check each result against the request, recalculate a date that is not on the requested day, and check the `set_reminder` confirmation. `MAX_TOKENS = 200`, `MAX_TURNS = 5`.

Run result, on Saturday 2026-12-05 (stopped at the turn limit; about $0.008-0.009 estimated for 5 requests, the loop throws before it prints the cost):

```
get_current_datetime          -> "2026-12-05 (Saturday)"
add_duration_to_datetime(+8)  -> "2026-12-13T00:00:00 (Sunday)"
add_duration_to_datetime(+8)  -> "2026-12-13T00:00:00 (Sunday)"
add_duration_to_datetime(+9)  -> "2026-12-14T00:00:00 (Monday)"
add_duration_to_datetime(+11) -> "2026-12-16T00:00:00 (Wednesday)"
No final answer after 5 turns
```

In `05-agents-tools` the agent set the reminder on a Friday and called it Wednesday. Here it saw the weekday in each result and did not accept a wrong date: inspection turned a silent error into a correction. It reached a Wednesday by trial, though, with one call repeated as is, and the five turns ran out before `set_reminder`. Inspection costs turns, so the turn limit has to leave room for the checks.

### Workflows vs agents

- **Workflows:** a predefined series of calls to Claude for a known problem, used when the steps can be pictured ahead of time. Benefits: Claude focuses on one sub-task at a time and is more accurate; each step is known, so the flow is far easier to evaluate and test; execution is predictable and reliable. Downsides: dedicated to specific kinds of tasks; a more constrained UX, since the inputs must be known; more design work up front.
- **Agents:** basic tools and a plan Claude makes itself, used when the tasks are not known in advance. Benefits: a flexible UX; tools combined in unexpected ways; new situations handled; Claude can ask the user for more input. Downsides: a lower task completion rate; harder to instrument, test and evaluate, since the steps are not known; less predictable behavior.

The engineer's goal is to solve the problem reliably; users want a product that works, not an agent. Use workflows wherever possible and agents only when they are truly needed.

Exercise `07-workflow-vs-agent`: the reminder task of `05-agents-tools` and `06-environment-inspection` as a workflow. One call with prefill + stop sequence extracts `{ "content", "weekday" }` (`MAX_TOKENS = 60`), the code checks the weekday, `nextWeekday()` finds the first such day after today without an LLM, and `setReminder()` prints the reminder.

Run result (3 calls, $0.000633), on Saturday 2026-12-05:

```
Set a reminder to go to the gym next Wednesday.
  >>> Setting the following reminder for 2026-12-09 (Wednesday): Go to the gym
Remind me to call mom on Monday.
  >>> Setting the following reminder for 2026-12-07 (Monday): call mom
Dentist appointment on Friday, please remind me.
  >>> Setting the following reminder for 2026-12-11 (Friday): Dentist appointment
```

The same gym reminder in the three exercises:

| Exercise | Requests | Cost | Result |
|---|---|---|---|
| `05-agents-tools` (agent) | 4 | $0.007456 | 2026-12-11, a Friday, called Wednesday |
| `06-environment-inspection` (agent with inspection) | 5 | about $0.008-0.009 | stopped at the turn limit, no reminder |
| `07-workflow-vs-agent` (workflow) | 1 | about $0.0002 | 2026-12-09, a Wednesday |

The workflow can only handle "a reminder on a weekday"; the agent could also answer "in 11 days" or ask about a warranty. For the one task this app has, the workflow is right on every request, at a fraction of the requests and the cost.

### Quiz

Done, 7 of 7 correct.
