import { Module } from '@nestjs/common';
import { SocialModule } from '../social/social.module';
import { IntegrationsModule } from '../integrations/integrations.module';
import { ReenManagerController } from './reenmanager.controller';
import { ReenManagerService } from './reenmanager.service';

@Module({
  imports: [SocialModule, IntegrationsModule],
  controllers: [ReenManagerController],
  providers: [ReenManagerService],
  exports: [ReenManagerService],
})
export class ReenManagerModule {}