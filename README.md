# claude-api-lab

Hands-on TypeScript exercises and notes for the [Building with the Claude API](https://academy.claude.com/) course on Claude Academy, using the Anthropic SDK.

The repo follows the course modules. Each module has its own folder with one subfolder per exercise (code) and a `NOTES.md` with the lesson checklist and notes in my own words.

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
npx tsx --env-file=.env 1-api/01-request/index.ts   # run one exercise
npm run typecheck                                   # type-check the whole repo
```

## Modules

| # | Folder | Course module | Status |
| --- | --- | --- | --- |
| 1 | [`1-api`](1-api/NOTES.md) | Accessing Claude with the API | done |
| 2 | [`2-prompt-evaluation`](2-prompt-evaluation/NOTES.md) | Prompt evaluation | done |
| 3 | [`3-prompt-engineering`](3-prompt-engineering/NOTES.md) | Prompt engineering techniques | done |
| 4 | [`4-tool-use`](4-tool-use/NOTES.md) | Tool use with Claude | in progress |
| 5 | [`5-rag`](5-rag/NOTES.md) | RAG and Agentic Search (optional) | todo |
| 6 | [`6-features`](6-features/NOTES.md) | Features of Claude | todo |
| 7 | [`7-mcp`](7-mcp/NOTES.md) | Model Context Protocol | todo |
| 8 | [`8-anthropic-apps`](8-anthropic-apps/NOTES.md) | Anthropic apps (Claude Code and computer use) | todo |
| 9 | [`9-agents-and-workflows`](9-agents-and-workflows/NOTES.md) | Agents and workflows (optional) | todo |
