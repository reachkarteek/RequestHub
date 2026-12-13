import { AzureOpenAI } from 'openai';
import { AiProvider, EMBEDDING_DIMS, type CategoryOption, type SentimentLabel, type TicketText } from './ai-provider';
import { prompt, type PromptName } from './prompts';

export interface AzureOptions {
  endpoint: string;
  apiKey: string;
  apiVersion: string;
  chatDeployment: string;
  embeddingDeployment?: string;
}

/** Renders ticket text for prompts — title, description and public comments only. */
export function ticketToText(t: TicketText, maxChars = 12_000): string {
  const comments = (t.publicComments ?? []).map((c) => `[${c.author}] ${c.body}`).join('\n');
  return `Title: ${t.title}\n\nDescription:\n${t.description}${comments ? `\n\nConversation:\n${comments}` : ''}`.slice(0, maxChars);
}

/**
 * Azure OpenAI via the official SDK. 10 s timeout, 2 retries; JSON-schema structured output keeps
 * responses machine-checkable (research R10).
 */
export class AzureOpenAiProvider extends AiProvider {
  readonly model: string;
  private readonly client: AzureOpenAI;

  constructor(private readonly opts: AzureOptions) {
    super();
    this.model = opts.chatDeployment;
    this.client = new AzureOpenAI({
      endpoint: opts.endpoint,
      apiKey: opts.apiKey,
      apiVersion: opts.apiVersion,
      timeout: 10_000,
      maxRetries: 2,
    });
  }

  available(): boolean {
    return true;
  }

  private async json<T>(name: PromptName, user: string, schema: Record<string, unknown>): Promise<T> {
    const res = await this.client.chat.completions.create({
      model: this.opts.chatDeployment,
      temperature: 0.2,
      messages: [
        { role: 'system', content: prompt(name) },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } },
    });
    const content = res.choices[0]?.message?.content;
    if (!content) throw new Error('Empty AI response');
    return JSON.parse(content) as T;
  }

  classify(t: TicketText, categories: CategoryOption[]) {
    const list = categories.map((c) => `- ${c.id}: ${c.name}`).join('\n');
    return this.json<{ categoryId: string | null; confidence: number }>(
      'classify',
      `Categories:\n${list}\n\nTicket:\n${ticketToText(t)}`,
      {
        type: 'object',
        additionalProperties: false,
        required: ['categoryId', 'confidence'],
        properties: {
          categoryId: { type: ['string', 'null'], enum: [...categories.map((c) => c.id), null] },
          confidence: { type: 'number' },
        },
      },
    );
  }

  summarize(t: TicketText) {
    return this.json<{ summary: string }>('summarize', ticketToText(t), {
      type: 'object',
      additionalProperties: false,
      required: ['summary'],
      properties: { summary: { type: 'string' } },
    });
  }

  draftReply(t: TicketText) {
    return this.json<{ draft: string }>('replyDraft', ticketToText(t), {
      type: 'object',
      additionalProperties: false,
      required: ['draft'],
      properties: { draft: { type: 'string' } },
    });
  }

  sentiment(t: TicketText) {
    return this.json<{ label: SentimentLabel; score: number }>('sentiment', ticketToText(t, 4000), {
      type: 'object',
      additionalProperties: false,
      required: ['label', 'score'],
      properties: { label: { type: 'string', enum: ['positive', 'neutral', 'negative'] }, score: { type: 'number' } },
    });
  }

  async embed(text: string): Promise<number[]> {
    if (!this.opts.embeddingDeployment) throw new Error('No embedding deployment configured');
    const res = await this.client.embeddings.create({
      model: this.opts.embeddingDeployment,
      input: text.slice(0, 8000),
      dimensions: EMBEDDING_DIMS,
    });
    return res.data[0].embedding;
  }
}
