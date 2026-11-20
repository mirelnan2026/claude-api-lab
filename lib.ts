import Anthropic from '@anthropic-ai/sdk';

// USD per 1M tokens for MODEL (values from the SDK reference, 2026-11-03; check the Console).
const PRICING = { input: 1, output: 5 };

export const MODEL = 'claude-haiku-4-5';

export type Messages = Anthropic.MessageParam[];

export type ChatOptions = {
  maxTokens: number;
  system?: string;
  stopSequences?: string[];
  tools?: Anthropic.Tool[];
};

// text is enough for plain answers. message keeps every block (tool_use too) for the history.
export type ChatReply = {
  text: string;
  message: Anthropic.Message;
  stopReason: Anthropic.StopReason | null;
  usage: Anthropic.Usage;
};

// Reads ANTHROPIC_API_KEY from the environment (run with --env-file=.env).
export const client = new Anthropic();

export function costUsd(usage: Anthropic.Usage): number {
  return (usage.input_tokens * PRICING.input + usage.output_tokens * PRICING.output) / 1_000_000;
}

// One line for any error. API error classes are checked from the most specific to the most general.
export function describeError(error: unknown): string {
  if (error instanceof Anthropic.AuthenticationError) return `AuthenticationError ${error.status}: ${error.message}`;
  if (error instanceof Anthropic.NotFoundError) return `NotFoundError ${error.status}: ${error.message}`;
  if (error instanceof Anthropic.BadRequestError) return `BadRequestError ${error.status}: ${error.message}`;
  if (error instanceof Anthropic.APIError) return `APIError ${error.status}: ${error.message}`;
  if (error instanceof Error) return error.message;
  return String(error);
}

// content is a list of blocks (text, thinking, tool_use...), not a string.
export function extractText(message: Anthropic.Message): string {
  return message.content
    .filter((block): block is Anthropic.TextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('');
}

// The API keeps no state: every call sends the whole history.
// maxTokens is required, so every exercise states its own output limit.
export async function chat(messages: Messages, options: ChatOptions): Promise<ChatReply> {
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: options.maxTokens,
    messages,
    // undefined properties are dropped when the body is serialized, so no conditionals are needed.
    system: options.system,
    tools: options.tools,
    stop_sequences: options.stopSequences,
  });

  return { text: extractText(message), message, stopReason: message.stop_reason, usage: message.usage };
}
