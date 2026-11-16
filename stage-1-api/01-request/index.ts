import { Anthropic } from '@anthropic-ai/sdk';

const MODEL = 'claude-haiku-4-5';
const API_KEY = process.env.ANTHROPIC_API_KEY;
const MAX_TOKENS = 1000;

const client = new Anthropic();

console.log(client.messages.create({
  model: MODEL,
  max_tokens: MAX_TOKENS,
  messages: [
    {
      role: "user",
      content: "What is quantum computing? Answer in one sentence"
    }
  ]
}));