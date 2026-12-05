# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

Study repo for the "Building with the Claude API" course on Claude Academy (academy.claude.com). Each lesson gets a small TypeScript exercise using `@anthropic-ai/sdk`. It is not an application: there is nothing to build or deploy, and there are no tests or linter.

The repo follows the course modules, one folder per module: `1-api`, `2-prompt-evaluation`, `3-prompt-engineering`, `4-tool-use`, `5-rag`, `6-features`, `7-mcp`, `8-anthropic-apps`, `9-agents-and-workflows`. Modules 1 to 4, 6 and 9 have code so far. Each module folder has a `NOTES.md` with the lesson checklist and notes. `README.md` has the module table.

## Commands

```bash
npm install
cp .env.example .env                                              # then put ANTHROPIC_API_KEY in .env
npx tsx --env-file=.env 1-api/01-request/index.ts [arg]     # run one exercise
npm run typecheck                                                 # tsc --noEmit over the whole repo
```

`tsx` does not type-check, so run `npm run typecheck` after editing. Exercises `01-request` and `02-multi-turn` take an optional experiment name as the first argument (see the `experiments` object in each file). The others take no arguments.

## Structure

Exercises live in `N-module/NN-topic/index.ts`. Each one starts with a `// Run:` line, a short description and a `// Call order:` diagram of how its functions call each other; keep the diagram in sync when the code changes. Shared code lives in the root `lib.ts`: `MODEL`, the `client`, `costUsd(usage)`, `extractText(message)`, `describeError(error)` (one line for any thrown value) and `chat(messages, { maxTokens, system?, stopSequences?, tools? })`, which returns `{ text, message, stopReason, usage }` (`message` is the whole reply, needed when the history must keep `tool_use` blocks). Each exercise declares its own `const MAX_TOKENS` (300 by default, smaller or larger when the lesson needs it). Everything else, including prompts, types and the prefill + stop sequence technique, stays inside each exercise so it reads on its own. Keep the code at the level of the current lesson: no abstractions or topics from later lessons. Exercises import it as `../../lib.js`; the `.js` extension is required by `NodeNext` module resolution even though the file is `.ts`. The code is ESM and uses top-level `await`. `tsconfig.json` is strict with `noUncheckedIndexedAccess`, and lists `"types": ["node"]` explicitly because TypeScript 7 does not load Node types on its own.

## Things that are easy to get wrong

- **Model:** `MODEL` is `claude-haiku-4-5` because the course teaches `temperature` and prefilled assistant messages, which newer models reject. `claude-haiku-5-5` is about 10x cheaper but rejects both.
- **`temperature` needs a header override.** `@anthropic-ai/sdk` 1.8.0 sends `anthropic-version: 2026-10-21`, which returns 400 "Extra inputs are not permitted" for `temperature`, even on `claude-haiku-4-5`, and the SDK types have no `temperature` field. `04-temperature` works around it per call with the header `anthropic-version: 2023-06-01` and a type assertion. Do not change the version globally in `lib.ts`.
- **`content` is a list of blocks**, not a string. Read text through `extractText`, which filters `type === "text"`. When thinking or tools are involved, the whole `response.content` goes back into the history, not only the text.
- **Cost:** the account has a small prepaid credit with auto-reload off on purpose. Before every run that calls the model, give a rough cost estimate. Use the smallest `MAX_TOKENS` that still shows the lesson's point, even when the course example uses more; narrow the prompt instead of raising the limit. Ask before a run estimated above a few cents or a retry after a failure. Read `usage` after the run (the `costUsd` helper exists for that). Stopping the script does not cancel a request already sent.
- **Secrets:** `.env` holds the API key and is gitignored. Do not read, print or commit it. Redact message and request ids in anything that goes into docs.

## Working conventions

- **Language:** all files in the repo (README, `NOTES.md`, code comments, commit messages) are in English. The user chats in Romanian, so reply in Romanian.
- **Per lesson:** explain the lesson, give a short exercise (two or three steps, no optional extensions), then review the user's code and complete `NOTES.md`. The user writes the exercise code unless they explicitly ask for it. When improving their code, fix what is wrong without adding features.
- **Code level (applies to every file, for the whole project):** write like a senior engineer, so that a mid engineer reads it easily. Prefer explicit code over abstractions: no generic helpers, clever types or shared modules that hide what the lesson teaches. Use only the topics and syntax taught up to the current lesson, nothing from later lessons. Fix real bugs with plain inline checks.
- **`NOTES.md`:** tick the lesson in the checklist, then add plain lesson notes, results from real runs and, where useful, a short example request or response as formatted JSON. No "mistakes corrected" sections.
- **Git:** the user runs `git commit` and `git push` themselves. Suggest one-line commit messages with no body and no `Co-Authored-By` trailer.
- **Scope:** only this repo. Do not touch or plan work for any other project.
