/**
 * AI provider abstraction (research R10, Constitution Principle V). Implementations: Azure OpenAI
 * when credentials are configured; NullAiProvider otherwise. All calls are advisory.
 */
export interface TicketText {
  title: string;
  description: string;
  /** Public conversation only — never internal notes, emails or credentials (data minimisation). */
  publicComments?: { author: 'requester' | 'support'; body: string }[];
}

export interface CategoryOption {
  id: string;
  name: string;
}

export type SentimentLabel = 'positive' | 'neutral' | 'negative';

export abstract class AiProvider {
  /** Model identifier recorded on each suggestion. */
  abstract readonly model: string;
  abstract available(): boolean;
  abstract classify(t: TicketText, categories: CategoryOption[]): Promise<{ categoryId: string | null; confidence: number }>;
  abstract summarize(t: TicketText): Promise<{ summary: string }>;
  abstract draftReply(t: TicketText): Promise<{ draft: string }>;
  abstract sentiment(t: TicketText): Promise<{ label: SentimentLabel; score: number }>;
  abstract embed(text: string): Promise<number[]>;
}

export const EMBEDDING_DIMS = 1536;
