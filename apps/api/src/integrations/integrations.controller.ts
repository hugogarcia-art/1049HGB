import { Body, Controller, Get, Post, Put, UseGuards } from '@nestjs/common';
import {
  metaAppSecretSchema,
  openAiModelsRequestSchema,
  openAiSettingsSchema,
} from '@sr/shared';
import { AuthGuard, CurrentUser, requireTenant, Roles, RolesGuard, type AuthUser } from '../auth/guards';
import { IntegrationsService } from './integrations.service';

@UseGuards(AuthGuard, RolesGuard)
@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  @Get('settings')
  settings(@CurrentUser() user: AuthUser) {
    return this.integrations.getSettings(user.id, requireTenant(user));
  }

  @Post('meta/webhook-token')
  rotateWebhookToken(@CurrentUser() user: AuthUser) {
    return this.integrations.rotateWebhookToken(user.id, requireTenant(user));
  }

  @Put('meta/app-secret')
  @Roles('admin')
  saveMetaAppSecret(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const { appSecret } = metaAppSecretSchema.parse(body);
    return this.integrations.saveMetaAppSecret(requireTenant(user), user.id, appSecret);
  }

  @Post('openai/models')
  @Roles('admin')
  listOpenAiModels(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const { apiKey } = openAiModelsRequestSchema.parse(body ?? {});
    return this.integrations.listOpenAiModels(requireTenant(user), apiKey);
  }

  @Put('openai')
  @Roles('admin')
  saveOpenAiSettings(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.integrations.saveOpenAiSettings(
      requireTenant(user),
      user.id,
      openAiSettingsSchema.parse(body),
    );
  }
}
