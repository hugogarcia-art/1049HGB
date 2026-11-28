import { Module } from '@nestjs/common';
import { MetaSocialService } from './meta-social.service';
import { SocialController } from './social.controller';

@Module({
  controllers: [SocialController],
  providers: [MetaSocialService],
  exports: [MetaSocialService],
})
export class SocialModule {}