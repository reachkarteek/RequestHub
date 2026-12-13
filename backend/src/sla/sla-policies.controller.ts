import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { Roles } from '../common/decorators/roles.decorator';
import { SlaPoliciesService } from './sla-policies.service';
import { SlaPolicyDto } from './dto/sla-policy.dto';

@Controller('admin/sla-policies')
@Roles('ADMIN')
export class SlaPoliciesController {
  constructor(private readonly policies: SlaPoliciesService) {}

  @Get()
  list() {
    return this.policies.list();
  }

  @Post()
  @HttpCode(201)
  create(@Body() dto: SlaPolicyDto) {
    return this.policies.create(dto);
  }

  @Post(':policyId/activate')
  @HttpCode(204)
  async activate(@Param('policyId', new ParseUUIDPipe()) id: string) {
    await this.policies.activate(id);
  }
}
