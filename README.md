# claude-api-lab

Hands-on TypeScript exercises and notes for the [Building with the Claude API](https://academy.claude.com/) course on Claude Academy, using the Anthropic SDK.

Each lesson or concept gets its own folder with the exercise code and a short `NOTES.md` in my own words.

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
npx tsx 01-request/index.ts   # run one exercise
npm run typecheck             # type-check the whole repo
```

Node loads the key from `.env` when started with `--env-file=.env`:

```bash
npx tsx --env-file=.env 01-request/index.ts
```

## Progress

| Folder | Topic | Status |
| --- | --- | --- |
| `01-request` | Request and response, `usage`, `stop_reason` | todo |
| `02-multi-turn` | Conversation history sent on every request | todo |
| `03-system-prompt` | System prompts and temperature | todo |
| `04-streaming` | Response streaming | todo |
| `05-structured-output` | Structured data | todo |
| `06-prompt-engineering` | Clear and direct, specific, XML tags | todo |

Later modules (prompt evaluation, tool use, MCP) will be added as I reach them.
