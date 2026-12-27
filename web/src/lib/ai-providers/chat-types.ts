/**
 * Minimal shape of an OpenAI-compatible chat-completions response
 * (Groq etc.), covering only the fields Brahma reads.
 */
export type ChatCompletionData = {
  choices?: Array<{
    message?: { content?: string };
  }>;
  error?: { code?: string; message?: string };
  [key: string]: unknown;
};
