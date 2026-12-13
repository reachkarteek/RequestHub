import { Module } from '@nestjs/common';
import { AttachmentsController } from '../attachments/attachments.controller';
import { AttachmentsService } from '../attachments/attachments.service';
import { LocalVolumeStorage } from '../attachments/local-volume.storage';
import { StorageProvider } from '../attachments/storage.provider';
import { LookupsController } from '../categories/lookups.controller';
import { TicketsController } from './tickets.controller';
import { TicketsService } from './tickets.service';
import { CommentsService } from './comments.service';
import { TicketAccessPolicy } from './ticket-access.policy';
import { TicketEnrichment } from './ticket-enrichment';
import { TicketLifecycleService } from './ticket-lifecycle.service';
import { AssignmentService } from './assignment.service';
import { TimelineService } from './timeline.service';
import { AutoCloseJob } from '../jobs/auto-close.job';

@Module({
  controllers: [TicketsController, AttachmentsController, LookupsController],
  providers: [
    TicketsService,
    CommentsService,
    TicketAccessPolicy,
    TicketEnrichment,
    TicketLifecycleService,
    AssignmentService,
    TimelineService,
    AutoCloseJob,
    AttachmentsService,
    { provide: StorageProvider, useClass: LocalVolumeStorage },
  ],
  exports: [
    TicketsService,
    CommentsService,
    TicketAccessPolicy,
    TicketEnrichment,
    TicketLifecycleService,
    AssignmentService,
    AttachmentsService,
    AutoCloseJob,
  ],
})
export class TicketsModule {}
