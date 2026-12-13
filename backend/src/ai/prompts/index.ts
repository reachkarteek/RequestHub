import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Versioned prompts (Constitution Principle V). Bump the version when a prompt file changes; the
 * version is stored on every suggestion for traceability.
 */
export const PROMPTS = {
  classify: { version: 'classify.v1', file: 'classify.v1.md' },
  summarize: { version: 'summarize.v1', file: 'summarize.v1.md' },
  replyDraft: { version: 'reply-draft.v1', file: 'reply-draft.v1.md' },
  sentiment: { version: 'sentiment.v1', file: 'sentiment.v1.md' },
} as const;

export type PromptName = keyof typeof PROMPTS;

const cache = new Map<PromptName, string>();

export function prompt(name: PromptName): string {
  let text = cache.get(name);
  if (!text) {
    text = readFileSync(join(__dirname, PROMPTS[name].file), 'utf8').trim();
    cache.set(name, text);
  }
  return text;
}

export const promptVersion = (name: PromptName) => PROMPTS[name].version;
