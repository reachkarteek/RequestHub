import { Module } from '@nestjs/common';
import { TicketsModule } from '../tickets/tickets.module';
import { SlaService } from './sla.service';
import { SlaPoliciesService } from './sla-policies.service';
import { SlaPoliciesController } from './sla-policies.controller';
import { SlaMonitorJob } from './sla-monitor.job';

@Module({
  imports: [TicketsModule],
  controllers: [SlaPoliciesController],
  providers: [SlaService, SlaPoliciesService, SlaMonitorJob],
  exports: [SlaService, SlaMonitorJob],
})
export class SlaModule {}
