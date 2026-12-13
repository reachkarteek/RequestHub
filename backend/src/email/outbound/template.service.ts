import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import Handlebars from 'handlebars';
import { AppConfig } from '../../common/config/app-config';

/** Renders Handlebars email templates inside the shared layout. */
@Injectable()
export class TemplateService {
  private readonly dir = join(__dirname, '..', 'templates');
  private readonly cache = new Map<string, HandlebarsTemplateDelegate>();

  constructor(private readonly config: AppConfig) {}

  private load(name: string): HandlebarsTemplateDelegate {
    let tpl = this.cache.get(name);
    if (!tpl) {
      const file = join(this.dir, `${name}.hbs`);
      if (!existsSync(file)) throw new Error(`Email template not found: ${name}`);
      tpl = Handlebars.compile(readFileSync(file, 'utf8'));
      this.cache.set(name, tpl);
    }
    return tpl;
  }

  render(name: string, data: Record<string, unknown>): string {
    const ctx = { appUrl: this.config.get('APP_BASE_URL'), ...data };
    const body = this.load(name)(ctx);
    return this.load('layout')({ ...ctx, body });
  }
}
