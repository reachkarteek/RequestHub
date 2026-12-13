import { Module } from '@nestjs/common';
import { AppConfig } from '../common/config/app-config';
import { TicketsModule } from '../tickets/tickets.module';
import { AiProvider } from './ai-provider';
import { NullAiProvider } from './null-ai.provider';
import { AzureOpenAiProvider } from './azure-openai.provider';
import { AiSuggestionService } from './ai-suggestion.service';
import { SimilarTicketsService } from './similar-tickets.service';
import { EnrichTicketJob } from './enrich-ticket.job';
import { AiController } from './ai.controller';

/** Azure OpenAI when credentials are present, otherwise AI is unavailable (FR-030). */
@Module({
  imports: [TicketsModule],
  controllers: [AiController],
  providers: [
    {
      provide: AiProvider,
      inject: [AppConfig],
      useFactory: (config: AppConfig): AiProvider =>
        config.aiConfigured
          ? new AzureOpenAiProvider({
              endpoint: config.get('AZURE_OPENAI_ENDPOINT'),
              apiKey: config.get('AZURE_OPENAI_API_KEY'),
              apiVersion: config.get('AZURE_OPENAI_API_VERSION'),
              chatDeployment: config.get('AZURE_OPENAI_CHAT_DEPLOYMENT'),
              embeddingDeployment: config.get('AZURE_OPENAI_EMBEDDING_DEPLOYMENT') || undefined,
            })
          : new NullAiProvider(),
    },
    AiSuggestionService,
    SimilarTicketsService,
    EnrichTicketJob,
  ],
  exports: [AiSuggestionService],
})
export class AiModule {}
