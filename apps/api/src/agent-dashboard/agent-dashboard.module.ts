import { Module } from '@nestjs/common';
import { AgentDashboardService } from './agent-dashboard.service';
import { AgentDashboardController } from './agent-dashboard.controller';

@Module({
  controllers: [AgentDashboardController],
  providers: [AgentDashboardService],
  exports: [AgentDashboardService],
})
export class AgentDashboardModule {}