import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { AuthGuard, CurrentUser, RolesGuard, requireTenant, type AuthUser } from '../auth/guards';
import { whatsappBulkGenerateSchema, whatsappBulkSendSchema } from '@sr/shared';
import { WhatsappBulkService } from './whatsapp-bulk.service';

@UseGuards(AuthGuard, RolesGuard)
@Controller('whatsapp/bulk')
export class WhatsappBulkController {
  constructor(private readonly service: WhatsappBulkService) {}

  @Post('generate')
  generate(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.generate(requireTenant(user), whatsappBulkGenerateSchema.parse(body ?? {}));
  }

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.service.list(requireTenant(user));
  }

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.get(requireTenant(user), id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.create(requireTenant(user), user.id, whatsappBulkSendSchema.parse(body ?? {}));
  }
}