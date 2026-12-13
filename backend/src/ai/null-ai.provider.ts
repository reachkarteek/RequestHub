import { ServiceUnavailableError } from '../common/errors/domain-errors';
import { AiProvider } from './ai-provider';

/** Used when Azure OpenAI is not configured: AI is simply unavailable (FR-030). */
export class NullAiProvider extends AiProvider {
  readonly model = 'none';

  available(): boolean {
    return false;
  }

  private unavailable(): never {
    throw new ServiceUnavailableError('AI assistance is not configured.');
  }

  classify(): never {
    return this.unavailable();
  }
  summarize(): never {
    return this.unavailable();
  }
  draftReply(): never {
    return this.unavailable();
  }
  sentiment(): never {
    return this.unavailable();
  }
  embed(): never {
    return this.unavailable();
  }
}
