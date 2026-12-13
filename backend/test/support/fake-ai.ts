import { createHash } from 'node:crypto';
import { AiProvider, EMBEDDING_DIMS, type CategoryOption, type TicketText } from '../../src/ai/ai-provider';

/** Deterministic, offline AI provider for tests (Principle III: AI must be mockable). */
export class FakeAiProvider extends AiProvider {
  readonly model = 'fake-model';
  enabled = true;
  /** Category id returned by classify (undefined → first category). */
  categoryId: string | null | undefined;
  delayMs = 0;
  fail = false;

  available(): boolean {
    return this.enabled;
  }

  private async guard() {
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (this.fail) throw new Error('fake AI failure');
  }

  async classify(_t: TicketText, categories: CategoryOption[]) {
    await this.guard();
    return { categoryId: this.categoryId === undefined ? (categories[0]?.id ?? null) : this.categoryId, confidence: 0.87 };
  }
  async summarize(t: TicketText) {
    await this.guard();
    return { summary: `Summary of: ${t.title}` };
  }
  async draftReply(t: TicketText) {
    await this.guard();
    return { draft: `Hello, thanks for reporting "${t.title}". Could you share the exact error message?` };
  }
  async sentiment() {
    await this.guard();
    return { label: 'negative' as const, score: 0.7 };
  }
  /** Bag-of-words hashed into a fixed vector so similar texts are close in cosine distance. */
  async embed(text: string) {
    await this.guard();
    const v = new Array<number>(EMBEDDING_DIMS).fill(0);
    for (const w of text.toLowerCase().match(/[a-z0-9]+/g) ?? []) {
      const h = createHash('md5').update(w).digest();
      v[h.readUInt16BE(0) % EMBEDDING_DIMS] += 1;
    }
    const norm = Math.sqrt(v.reduce((a, x) => a + x * x, 0)) || 1;
    return v.map((x) => x / norm);
  }
}
