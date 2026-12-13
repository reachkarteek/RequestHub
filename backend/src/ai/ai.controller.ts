import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { IsIn, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import type { AuthUser } from '../common/auth-user';
import { AiSuggestionService } from './ai-suggestion.service';
import { SimilarTicketsService } from './similar-tickets.service';

export class ReviewDto {
  @IsIn(['ACCEPTED', 'EDITED', 'IGNORED'])
  outcome: 'ACCEPTED' | 'EDITED' | 'IGNORED';

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(100)
  editedValue?: string | null;
}

/** AI assistance for staff (FR-027–FR-029). Requesters never see AI output. */
@Controller()
@Roles('ANALYST', 'TEAM_LEAD', 'ADMIN')
export class AiController {
  constructor(
    private readonly ai: AiSuggestionService,
    private readonly similarTickets: SimilarTicketsService,
  ) {}

  @Get('tickets/:ticketId/ai/suggestions')
  suggestions(@CurrentUser() user: AuthUser, @Param('ticketId') id: string) {
    return this.ai.list(user, id);
  }

  @Post('tickets/:ticketId/ai/reply-draft')
  @HttpCode(201)
  draft(@CurrentUser() user: AuthUser, @Param('ticketId') id: string) {
    return this.ai.replyDraft(user, id);
  }

  @Get('tickets/:ticketId/ai/similar')
  similar(@CurrentUser() user: AuthUser, @Param('ticketId') id: string) {
    return this.similarTickets.similar(user, id);
  }

  @Post('ai/suggestions/:suggestionId/review')
  @HttpCode(200)
  review(@CurrentUser() user: AuthUser, @Param('suggestionId', new ParseUUIDPipe()) id: string, @Body() dto: ReviewDto) {
    return this.ai.review(user, id, dto.outcome, dto.editedValue);
  }
}
