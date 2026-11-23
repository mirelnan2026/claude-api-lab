import Anthropic from '@anthropic-ai/sdk';
import { client, costUsd, describeError, MODEL } from '../../lib.js';

// Run: npx tsx --env-file=.env 4-tool-use/12-web-search/index.ts
// The built-in web search tool: Anthropic runs the search on its servers inside the same request,
// so there is no tool_use stop and no tool_result to send. The reply already holds the query,
// the results and the answer with citations. Web search must be enabled in the Console first.
//
// Call order:
//
//   client.messages.create({ tools: [WEB_SEARCH] })     one request, the search runs on the server
//        │
//        ▼
//   printBlocks(message)                                each block: its type and main field
//        │
//        ▼
//   renderAnswer(message)
//      ├─► collect the sources from web_search_tool_result blocks, numbered by url
//      ├─► print "Sources" first
//      ├─► print each text block, with [n] for each citation
//      └─► print the citations: [n] title — "cited_text"
//        │
//        ▼
//   print the cost: tokens + searches
//        │
//        ▼
//   on error: describeError(error)

// Room for an answer with citations; the search results count as input, not output.
const MAX_TOKENS = 800;

// USD per search (pricing page: $10 per 1,000 searches), on top of the tokens.
const SEARCH_PRICE = 0.01;

// Claude decides whether to search. "According to research?" alone was answered from memory, with no
// search, so the question asks for a search explicitly.
const QUESTION =
  'Search for research on the most effective exercises for building leg strength, and summarize what it found.';

const WEB_SEARCH: Anthropic.WebSearchTool20250305 = {
  type: 'web_search_20250305',
  name: 'web_search',
  // Each search adds its results to the input tokens, so the limit is low.
  max_uses: 2,
  // PubMed and the other NIH sites: research instead of random blog posts.
  allowed_domains: ['nih.gov'],
};

function printBlocks(message: Anthropic.Message): void {
  for (const block of message.content) {
    switch (block.type) {
      case 'server_tool_use':
        console.log(`server_tool_use: ${block.name} ${JSON.stringify(block.input)}`);
        break;
      case 'web_search_tool_result':
        // content is either the list of results or an error object.
        if (Array.isArray(block.content)) {
          console.log(`web_search_tool_result: ${block.content.length} results`);
          for (const result of block.content) console.log(`  ${result.title} | ${result.url}`);
        } else {
          console.log(`web_search_tool_result: error ${block.content.error_code}`);
        }
        break;
      case 'text':
        console.log(`text: ${block.citations?.length ?? 0} citations, ${JSON.stringify(block.text.slice(0, 60))}`);
        break;
      default:
        console.log(block.type);
    }
  }
}

function renderAnswer(message: Anthropic.Message): void {
  // Sources numbered by url, in the order the search returned them; citations reuse the same numbers.
  const sources: { url: string; title: string }[] = [];
  for (const block of message.content) {
    if (block.type !== 'web_search_tool_result' || !Array.isArray(block.content)) continue;
    for (const result of block.content) {
      if (!sources.some((source) => source.url === result.url)) sources.push({ url: result.url, title: result.title });
    }
  }

  console.log('Sources:');
  sources.forEach((source, index) => console.log(`  [${index + 1}] ${source.title} (${source.url})`));

  let answer = '';
  const citationLines: string[] = [];
  for (const block of message.content) {
    if (block.type !== 'text') continue;
    answer += block.text;

    for (const citation of block.citations ?? []) {
      if (citation.type !== 'web_search_result_location') continue;
      let index = sources.findIndex((source) => source.url === citation.url);
      // A cited url should be among the results; if not, it is added so the number still points somewhere.
      if (index === -1) index = sources.push({ url: citation.url, title: citation.title ?? citation.url }) - 1;
      answer += ` [${index + 1}]`;
      citationLines.push(`  [${index + 1}] ${citation.title ?? citation.url} — "${citation.cited_text}"`);
    }
  }

  console.log(`\n${answer}`);
  console.log('\nCitations:');
  console.log(citationLines.join('\n'));
}

try {
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    messages: [{ role: 'user', content: QUESTION }],
    tools: [WEB_SEARCH],
  });

  console.log(`stop_reason: ${message.stop_reason}\n`);
  printBlocks(message);

  console.log('\n--- rendered');
  renderAnswer(message);

  const searches = message.usage.server_tool_use?.web_search_requests ?? 0;
  const tokenCost = costUsd(message.usage);
  console.log(`\nusage: ${message.usage.input_tokens} in / ${message.usage.output_tokens} out, ${searches} searches`);
  console.log(`cost: $${tokenCost.toFixed(6)} tokens + $${(searches * SEARCH_PRICE).toFixed(2)} searches`);
} catch (error) {
  console.error(describeError(error));
  process.exitCode = 1;
}
