import {
  Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, UploadedFiles, UseInterceptors,
} from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { AssignmentService } from './assignment.service';
import { TicketLifecycleService } from './ticket-lifecycle.service';
import { TimelineService } from './timeline.service';
import { FilesInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/auth-user';
import { AttachmentsService, MAX_FILE_BYTES, MAX_FILES, type IncomingFile } from '../attachments/attachments.service';
import { TicketsService } from './tickets.service';
import { CommentsService } from './comments.service';
import { toCommentDto } from './tickets.mapper';
import {
  AddCommentDto, AssignDto, CreateTicketDto, ListTicketsQuery, TransitionDto, UpdateTicketDto,
} from './dto/ticket.dto';

export const uploadInterceptor = () =>
  FilesInterceptor('files', MAX_FILES, { limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES } });

@Controller('tickets')
export class TicketsController {
  constructor(
    private readonly tickets: TicketsService,
    private readonly comments: CommentsService,
    private readonly attachments: AttachmentsService,
    private readonly assignment: AssignmentService,
    private readonly lifecycle: TicketLifecycleService,
    private readonly timelineService: TimelineService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query() query: ListTicketsQuery) {
    return this.tickets.list(user, query);
  }

  @Post()
  @HttpCode(201)
  @UseInterceptors(uploadInterceptor())
  async create(
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateTicketDto,
    @UploadedFiles() files: IncomingFile[] = [],
  ) {
    const validated = await this.attachments.validate(files);
    const ticket = await this.tickets.create(user, dto, validated);
    return this.tickets.toDetail(user, await this.tickets.findRaw(ticket.id));
  }

  @Get(':ticketId')
  detail(@CurrentUser() user: AuthUser, @Param('ticketId') id: string) {
    return this.tickets.detail(user, id);
  }

  @Patch(':ticketId')
  async update(@CurrentUser() user: AuthUser, @Param('ticketId') id: string, @Body() dto: UpdateTicketDto) {
    return this.tickets.toDetail(user, await this.tickets.update(user, id, dto));
  }

  @Put(':ticketId/assignment')
  @Roles('ANALYST', 'TEAM_LEAD', 'ADMIN')
  async assign(@CurrentUser() user: AuthUser, @Param('ticketId') id: string, @Body() dto: AssignDto) {
    return this.tickets.toDetail(user, await this.assignment.assign(user, id, dto.assigneeId, dto.version));
  }

  @Get(':ticketId/transitions')
  async transitions(@CurrentUser() user: AuthUser, @Param('ticketId') id: string) {
    return this.lifecycle.allowed(user, await this.tickets.getForUser(user, id));
  }

  @Post(':ticketId/transitions')
  @HttpCode(200)
  async transition(@CurrentUser() user: AuthUser, @Param('ticketId') id: string, @Body() dto: TransitionDto) {
    const t = await this.lifecycle.apply(user, id, dto.action, dto.version, { comment: dto.comment });
    return this.tickets.toDetail(user, t);
  }

  @Get(':ticketId/timeline')
  timeline(@CurrentUser() user: AuthUser, @Param('ticketId') id: string) {
    return this.timelineService.forTicket(user, id);
  }

  @Post(':ticketId/comments')
  @HttpCode(201)
  @UseInterceptors(uploadInterceptor())
  async addComment(
    @CurrentUser() user: AuthUser,
    @Param('ticketId') id: string,
    @Body() dto: AddCommentDto,
    @UploadedFiles() files: IncomingFile[] = [],
  ) {
    const validated = await this.attachments.validate(files);
    return toCommentDto(await this.comments.add(user, id, dto, validated));
  }
}
