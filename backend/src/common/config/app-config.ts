import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from './env.schema';

/** Typed accessor over validated env. */
@Injectable()
export class AppConfig {
  constructor(private readonly config: ConfigService<Env, true>) {}

  get<K extends keyof Env>(key: K): Env[K] {
    return this.config.get(key, { infer: true });
  }

  get aiConfigured(): boolean {
    return Boolean(
      this.get('AZURE_OPENAI_ENDPOINT') &&
        this.get('AZURE_OPENAI_API_KEY') &&
        this.get('AZURE_OPENAI_CHAT_DEPLOYMENT'),
    );
  }
}
