import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { aiAgentConfigSchema } from '@sr/shared';
import { AuthGuard, CurrentUser, RolesGuard, requireTenant, type AuthUser } from '../auth/guards';
import { AiAgentService } from './ai-agent.service';

@UseGuards(AuthGuard, RolesGuard)
@Controller('ai-agent')
export class AiAgentController {
  constructor(private readonly service: AiAgentService) {}

  @Get('config')
  get(@CurrentUser() user: AuthUser) {
    return this.service.getConfig(requireTenant(user));
  }

  @Put('config')
  save(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.upsertConfig(requireTenant(user), aiAgentConfigSchema.parse(body ?? {}));
  }
}
