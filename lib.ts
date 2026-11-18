import Anthropic from '@anthropic-ai/sdk';

// USD per 1M tokens (values from the SDK reference, 2026-11-03; check the Console).
const PRICING = { input: 1, output: 5 };

export const MODEL = 'claude-haiku-4-5';

export type Messages = Anthropic.MessageParam[];

// Reads ANTHROPIC_API_KEY from the environment (run with --env-file=.env).
export const client = new Anthropic();

export function costUsd(usage: Anthropic.Usage): number {
  return (usage.input_tokens * PRICING.input + usage.output_tokens * PRICING.output) / 1_000_000;
}

// Errors are thrown, not returned. Check the most specific class first.
export function describeError(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) return `AuthenticationError ${error.status}: ${error.message}`;
  if (error instanceof Anthropic.NotFoundError) return `NotFoundError ${error.status}: ${error.message}`;
  if (error instanceof Anthropic.BadRequestError) return `BadRequestError ${error.status}: ${error.message}`;
  if (error instanceof Anthropic.APIError) return `APIError ${error.status}: ${error.message}`;
  throw error;
}

// content is a list of blocks (text, thinking, tool_use...), not a string.
export function extractText(message: Anthropic.Message): string {
  return message.content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('');
}

// The API keeps no state: every call sends the whole history.
// Each exercise passes its own maxTokens, so the output limit is visible where it is used.
export async function chat(
  messages: Messages,
  maxTokens: number,
  system?: string,
): Promise<{ text: string; usage: Anthropic.Usage }> {
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    messages,
    system
  });

  return { text: extractText(message), usage: message.usage };
}
