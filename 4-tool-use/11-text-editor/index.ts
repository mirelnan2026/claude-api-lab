import Anthropic from '@anthropic-ai/sdk';
import fs from 'node:fs';
import path from 'node:path';
import { client, costUsd, describeError, extractText, MODEL, type Messages } from '../../lib.js';

// Run: npx tsx --env-file=.env 4-tool-use/11-text-editor/index.ts
// The built-in text editor tool: the request sends only a stub, Claude already knows the full schema,
// and this file implements the commands (view, str_replace, create, insert) on a workspace folder.
// The folder is recreated on every run, and no path may leave it.
//
// Call order:
//
//   resetWorkspace()                                 workspace/ with a main.ts holding only greeting()
//        │
//        ▼
//   runConversation(messages)                        at most MAX_TURNS requests
//        │
//        └─► each turn:
//               ├─► client.messages.create({ tools: [TEXT_EDITOR] })
//               ├─► messages.push(assistant, message.content)
//               ├─► stop_reason !== 'tool_use'  →  stop, the text is the final answer
//               └─► runTools(message)            every tool_use block
//                      └─► runTextEditor(input)      switch on input.command:
//                             ├─ view        ─► viewPath(path, view_range)
//                             ├─ str_replace ─► strReplace(path, old_str, new_str)
//                             ├─ create      ─► createFile(path, file_text)
//                             └─ insert      ─► insertText(path, insert_line, insert_text)
//                             every path goes through resolveInWorkspace(path) first
//                             an error becomes content "Error: ..." + is_error: true
//                   messages.push(user, toolResults)
//        │
//        ▼
//   print the final answer, the cost and every file in workspace/
//        │
//        ▼
//   on error: describeError(error)

// Claude writes whole files inside the tool input, so the output limit is larger than the usual 300.
const MAX_TOKENS = 1500;
const MAX_TURNS = 8;

const WORKSPACE = path.join(import.meta.dirname, 'workspace');

// The lesson's prompt, with TypeScript instead of Python.
const PROMPT =
  'Open ./main.ts and write a function that calculates pi to the 5th digit. ' +
  'Then create ./test.ts to test your implementation.';

// Only a stub: Claude expands it into the full text editor schema. The type depends on the model;
// text_editor_20250728 is the one for Claude 4 models (claude-haiku-4-5 here).
const TEXT_EDITOR: Anthropic.ToolTextEditor20250728 = {
  type: 'text_editor_20250728',
  name: 'str_replace_based_edit_tool',
};

// What Claude sends in tool_use.input. Which fields are present depends on the command.
type TextEditorInput = {
  command: string;
  path: string;
  view_range?: [number, number];
  old_str?: string;
  new_str?: string;
  file_text?: string;
  insert_line?: number;
  insert_text?: string;
};

function resetWorkspace(): void {
  fs.rmSync(WORKSPACE, { recursive: true, force: true });
  fs.mkdirSync(WORKSPACE);
  fs.writeFileSync(path.join(WORKSPACE, 'main.ts'), 'function greeting() {}\n');
}

// Claude may write "./main.ts", "main.ts" or "/main.ts"; all of them mean a file in the workspace.
// Anything that resolves outside it ("../../.env") is refused.
function resolveInWorkspace(requested: string): string {
  const resolved = path.resolve(WORKSPACE, requested.replace(/^\/+/, ''));
  if (resolved !== WORKSPACE && !resolved.startsWith(WORKSPACE + path.sep)) {
    throw new Error(`path "${requested}" is outside the workspace`);
  }
  return resolved;
}

// A file comes back with line numbers, as `cat -n` prints it, so Claude can point at lines for insert.
function viewPath(filePath: string, viewRange?: [number, number]): string {
  if (!fs.existsSync(filePath)) throw new Error(`"${filePath}" does not exist`);

  if (fs.statSync(filePath).isDirectory()) {
    return fs.readdirSync(filePath).join('\n');
  }

  const lines = fs.readFileSync(filePath, 'utf8').split('\n');
  // view_range is 1-based and inclusive; an end of -1 means the last line.
  const start = viewRange ? viewRange[0] : 1;
  const end = viewRange && viewRange[1] !== -1 ? viewRange[1] : lines.length;

  const numbered: string[] = [];
  for (let line = start; line <= end && line <= lines.length; line++) {
    numbered.push(`${line}\t${lines[line - 1]}`);
  }
  return numbered.join('\n');
}

// old_str must appear exactly once, otherwise the edit would be ambiguous or a no-op.
function strReplace(filePath: string, oldStr: string, newStr: string): string {
  if (!fs.existsSync(filePath)) throw new Error(`"${filePath}" does not exist`);

  const content = fs.readFileSync(filePath, 'utf8');
  const count = content.split(oldStr).length - 1;
  if (count === 0) throw new Error('old_str was not found in the file');
  if (count > 1) throw new Error(`old_str appears ${count} times; add more context so it is unique`);

  fs.writeFileSync(filePath, content.replace(oldStr, () => newStr));
  return 'The file was edited.';
}

function createFile(filePath: string, fileText: string): string {
  if (fs.existsSync(filePath)) throw new Error(`"${filePath}" already exists; use str_replace to change it`);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, fileText);
  return 'The file was created.';
}

// insert_line 0 inserts at the top; N inserts after line N.
function insertText(filePath: string, insertLine: number, insertText: string): string {
  if (!fs.existsSync(filePath)) throw new Error(`"${filePath}" does not exist`);

  const lines = fs.readFileSync(filePath, 'utf8').split('\n');
  if (insertLine < 0 || insertLine > lines.length) {
    throw new Error(`insert_line must be between 0 and ${lines.length}, got ${insertLine}`);
  }
  lines.splice(insertLine, 0, insertText);
  fs.writeFileSync(filePath, lines.join('\n'));
  return 'The text was inserted.';
}

function runTextEditor(input: TextEditorInput): string {
  const filePath = resolveInWorkspace(input.path);

  switch (input.command) {
    case 'view':
      return viewPath(filePath, input.view_range);
    case 'str_replace':
      if (input.old_str === undefined) throw new Error('str_replace needs old_str');
      return strReplace(filePath, input.old_str, input.new_str ?? '');
    case 'create':
      if (input.file_text === undefined) throw new Error('create needs file_text');
      return createFile(filePath, input.file_text);
    case 'insert':
      if (input.insert_line === undefined || input.insert_text === undefined) {
        throw new Error('insert needs insert_line and insert_text');
      }
      return insertText(filePath, input.insert_line, input.insert_text);
    default:
      throw new Error(`Unknown command "${input.command}"`);
  }
}

function runTools(message: Anthropic.Message): Anthropic.ToolResultBlockParam[] {
  const results: Anthropic.ToolResultBlockParam[] = [];

  for (const block of message.content) {
    if (block.type !== 'tool_use') continue;
    const input = block.input as TextEditorInput;
    console.log(`  ${input.command} ${input.path}`);

    try {
      // The output is already text (file contents, a directory listing), so it is sent as is.
      const output = runTextEditor(input);
      results.push({ type: 'tool_result', tool_use_id: block.id, content: output, is_error: false });
    } catch (error) {
      console.log(`     -> error: ${describeError(error)}`);
      results.push({ type: 'tool_result', tool_use_id: block.id, content: `Error: ${describeError(error)}`, is_error: true });
    }
  }

  return results;
}

async function runConversation(messages: Messages): Promise<{ answer: string; turns: number; cost: number }> {
  let cost = 0;

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    // client.messages.create directly: chat() in lib.ts accepts only custom tools (Anthropic.Tool).
    const message = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      messages,
      tools: [TEXT_EDITOR],
    });
    cost += costUsd(message.usage);
    messages.push({ role: 'assistant', content: message.content });
    console.log(`turn ${turn}: stop_reason ${message.stop_reason}, ${message.usage.input_tokens} input tokens`);

    if (message.stop_reason !== 'tool_use') return { answer: extractText(message), turns: turn, cost };

    messages.push({ role: 'user', content: runTools(message) });
  }

  throw new Error(`No final answer after ${MAX_TURNS} turns`);
}

try {
  resetWorkspace();
  const messages: Messages = [{ role: 'user', content: PROMPT }];
  const { answer, turns, cost } = await runConversation(messages);

  console.log(`\n${answer}`);
  console.log(`\n${turns} turns, total cost: $${cost.toFixed(6)}`);

  for (const name of fs.readdirSync(WORKSPACE)) {
    console.log(`\n--- workspace/${name}`);
    console.log(fs.readFileSync(path.join(WORKSPACE, name), 'utf8'));
  }
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
