import { Transform, Type } from 'class-transformer';
import {
  IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsOptional, IsString, IsUUID, Length, Matches,
  MaxLength, Min,
} from 'class-validator';
import { CommentVisibility, TicketStatus } from '@prisma/client';
import { PaginationQuery } from '../../common/pagination/pagination';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toArray = ({ value }: { value: unknown }) =>
  value === undefined || value === '' ? undefined : Array.isArray(value) ? value : String(value).split(',');
const emptyToUndefined = ({ value }: { value: unknown }) => (value === '' ? undefined : value);

export const PRIORITY_CODES = ['P1', 'P2', 'P3', 'P4'] as const;

export class CreateTicketDto {
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  title: string;

  @Transform(trim)
  @IsString()
  @Length(1, 20000)
  description: string;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID()
  categoryId?: string;

  @IsIn(PRIORITY_CODES)
  priorityCode: (typeof PRIORITY_CODES)[number];
}

export class UpdateTicketDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  title?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 20000)
  description?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsIn(PRIORITY_CODES)
  priorityCode?: (typeof PRIORITY_CODES)[number];
}

export class AddCommentDto {
  @Transform(trim)
  @IsString()
  @Length(1, 20000)
  body: string;

  @IsOptional()
  @IsEnum(CommentVisibility)
  visibility?: CommentVisibility;

  @IsOptional()
  @Transform(emptyToUndefined)
  @IsUUID()
  aiSuggestionId?: string;
}

export class AssignDto {
  @Matches(/^(me|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i, {
    message: 'assigneeId must be a user id or "me"',
  })
  assigneeId: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

export const TRANSITION_ACTIONS = ['start', 'request_info', 'resume', 'resolve', 'close', 'reopen'] as const;

export class TransitionDto {
  @IsIn(TRANSITION_ACTIONS)
  action: (typeof TRANSITION_ACTIONS)[number];

  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;

  @IsOptional()
  @IsString()
  @MaxLength(20000)
  comment?: string;
}

export const SORTS =['createdAt', '-createdAt', 'priority', 'resolutionDueAt', 'updatedAt'] as const;
export const SLA_STATES = ['ON_TRACK', 'AT_RISK', 'BREACHED', 'PAUSED', 'MET'] as const;

export class ListTicketsQuery extends PaginationQuery {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @Transform(toArray)
  @IsEnum(TicketStatus, { each: true })
  status?: TicketStatus[];

  @IsOptional()
  @Transform(toArray)
  @IsIn(PRIORITY_CODES, { each: true })
  priority?: string[];

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsUUID()
  teamId?: string;

  @IsOptional()
  @Matches(/^(me|unassigned|assigned|[0-9a-f-]{36})$/i)
  assigneeId?: string;

  @IsOptional()
  @IsUUID()
  requesterId?: string;

  @IsOptional()
  @IsIn(SLA_STATES)
  slaState?: (typeof SLA_STATES)[number];

  @IsOptional()
  @Transform(({ value }) => (value === 'true' || value === true ? true : value === 'false' || value === false ? false : value))
  @IsBoolean()
  needsReassignment?: boolean;

  @IsOptional()
  @IsDateString()
  createdFrom?: string;

  @IsOptional()
  @IsDateString()
  createdTo?: string;

  /** Resolved at or after this instant (ISO date or date-time). */
  @IsOptional()
  @IsDateString()
  resolvedFrom?: string;

  /** First responded at or after this instant (ISO date or date-time). */
  @IsOptional()
  @IsDateString()
  respondedFrom?: string;

  @IsOptional()
  @IsIn(SORTS)
  sort: (typeof SORTS)[number] = '-createdAt';
}
