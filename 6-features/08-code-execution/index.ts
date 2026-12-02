import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import Anthropic, { toFile } from '@anthropic-ai/sdk';
import { client, costUsd, describeError, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 6-features/08-code-execution/index.ts
// The Files API and the code execution tool together. streaming.csv (from the course download
// streaming.zip) is uploaded once, then a container_upload block puts it inside the code execution
// container, which has no network access. Claude writes and runs Python on it, and the plots it saves
// come back as file ids, downloaded through the Files API into ./output.
//
// Call order:
//
//   client.files.upload(streaming.csv)               -> file id
//        │
//        ▼
//   client.messages.create({ [prompt, container_upload], tools: [CODE_EXECUTION] })
//        │                                            Claude runs code one or more times on the server
//        ▼
//   printBlocks(message)                              each block: its type and main field
//        │
//        ▼
//   outputFileIds(message)                            file ids from bash_code_execution_output blocks
//      └─► download(fileId) each                      retrieveMetadata for the name, download, write to ./output
//        │
//        ▼
//   print usage and cost
//        │
//        ▼
//   on error: describeError(error)

// Room for code, several runs and the final analysis.
const MAX_TOKENS = 4000;

// Long code and output are cut when printed; the full text stays in the message.
const PREVIEW_LENGTH = 300;

const OUTPUT_DIR = new URL('./output/', import.meta.url);

// Server tool: no implementation to write, Anthropic runs the code in an isolated container.
const CODE_EXECUTION: Anthropic.CodeExecutionTool20250825 = { type: 'code_execution_20250825', name: 'code_execution' };

const PROMPT = `Run a detailed analysis to determine major drivers of churn.
Your final output should include at least one detailed plot summarizing your findings.`;

function preview(text: string): string {
  return text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}...` : text;
}

function printBlocks(message: Anthropic.Message): void {
  for (const block of message.content) {
    switch (block.type) {
      case 'text':
        console.log(`[text]\n${block.text}`);
        break;
      case 'server_tool_use':
        // bash_code_execution runs a command, text_editor_code_execution creates or edits a file.
        console.log(`[server_tool_use] ${block.name}\n${preview(JSON.stringify(block.input, null, 2))}`);
        break;
      case 'bash_code_execution_tool_result':
        // content is either the result of the command or an error object.
        if (block.content.type === 'bash_code_execution_result') {
          const { return_code, stdout, stderr, content } = block.content;
          console.log(`[bash_code_execution_tool_result] return code ${return_code}, ${content.length} files`);
          if (stdout) console.log(preview(stdout));
          if (stderr) console.log(`stderr: ${preview(stderr)}`);
        } else {
          console.log(`[bash_code_execution_tool_result] error ${block.content.error_code}`);
        }
        break;
      default:
        console.log(`[${block.type}]\n${preview(JSON.stringify(block, null, 2))}`);
    }
    console.log();
  }
}

// Files saved by the code come back as bash_code_execution_output blocks inside the results.
function outputFileIds(message: Anthropic.Message): string[] {
  const fileIds: string[] = [];
  for (const block of message.content) {
    if (block.type !== 'bash_code_execution_tool_result') continue;
    if (block.content.type !== 'bash_code_execution_result') continue;
    for (const output of block.content.content) fileIds.push(output.file_id);
  }
  return fileIds;
}

async function download(fileId: string): Promise<void> {
  const metadata = await client.files.retrieveMetadata(fileId);
  const response = await client.files.download(fileId);
  const path = new URL(metadata.filename, OUTPUT_DIR);
  writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  console.log(`downloaded ${metadata.filename} (${metadata.size_bytes} bytes) -> ${path.pathname}`);
}

try {
  const csv = readFileSync(new URL('./streaming.csv', import.meta.url));
  const uploaded = await client.files.upload({ file: await toFile(csv, 'streaming.csv', { type: 'text/csv' }) });
  console.log(`uploaded ${uploaded.filename}: ${uploaded.id}\n`);

  const message = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    tools: [CODE_EXECUTION],
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: PROMPT },
          { type: 'container_upload', file_id: uploaded.id },
        ],
      },
    ],
  });

  console.log(`stop_reason: ${message.stop_reason}\n`);
  printBlocks(message);

  const fileIds = outputFileIds(message);
  console.log(`output files: ${fileIds.length}`);
  mkdirSync(OUTPUT_DIR, { recursive: true });
  for (const fileId of fileIds) await download(fileId);

  // costUsd counts tokens only; the container time is billed separately.
  const { input_tokens, output_tokens } = message.usage;
  console.log(`\nusage: ${input_tokens} in / ${output_tokens} out, cost $${costUsd(message.usage).toFixed(6)}`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
