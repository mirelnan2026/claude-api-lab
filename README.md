# claude-api-lab

Hands-on TypeScript exercises and notes for the [Building with the Claude API](https://academy.claude.com/) course on Claude Academy, using the Anthropic SDK.

The course is split into three stages. Each stage has its own folder with one subfolder per lesson or concept (exercise code) and a `NOTES.md` with the lesson checklist and notes in my own words.

## Requirements

- Node.js 20+ (developed on Node 26)
- An Anthropic API key from the [Console](https://console.anthropic.com/)

## Setup

```bash
npm install
cp .env.example .env   # then put your key in .env
```

`.env` is gitignored. Never commit a real key.

## Running

```bash
npx tsx --env-file=.env stage-1-api/01-request/index.ts   # run one exercise
npm run typecheck                                         # type-check the whole repo
```

## Stages

| Stage | Folder | Course modules | Status |
| --- | --- | --- | --- |
| 1 | [`stage-1-api`](stage-1-api/NOTES.md) | Accessing Claude with the API, Prompt engineering techniques, Prompt evaluation | in progress |
| 2 | [`stage-2-tool-use`](stage-2-tool-use/NOTES.md) | Tool use with Claude, Extended thinking, Citations, Prompt caching | todo |
| 3 | [`stage-3-mcp`](stage-3-mcp/NOTES.md) | Model Context Protocol, Anthropic apps (Claude Code) | todo |

Optional, after stage 3: RAG and Agentic Search, Agents and workflows, the remaining Features of Claude lessons (image and PDF support, code execution), and the Final Assessment.
