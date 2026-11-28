import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { AuthGuard, CurrentUser, RolesGuard, requireTenant, type AuthUser } from '../auth/guards';
import { socialGenerateSchema, socialPublishSchema } from '@sr/shared';
import { ReenManagerService } from './reenmanager.service';

@UseGuards(AuthGuard, RolesGuard)
@Controller('reenmanager')
export class ReenManagerController {
  constructor(private readonly service: ReenManagerService) {}

  @Get('content')
  list(@CurrentUser() user: AuthUser) {
    return this.service.list(requireTenant(user));
  }

  @Get('content/:id')
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.service.get(requireTenant(user), id);
  }

  @Post('content/generate')
  generate(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.service.generate(requireTenant(user), user.id, socialGenerateSchema.parse(body ?? {}));
  }

  @Patch('content/:id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.update(requireTenant(user), id, body ?? {});
  }

  @Post('content/:id/publish')
  publish(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.service.publish(requireTenant(user), id, socialPublishSchema.parse(body ?? {}));
  }
}