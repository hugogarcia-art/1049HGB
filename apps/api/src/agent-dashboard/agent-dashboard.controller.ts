import { Controller, Get, Query, Post, Body } from '@nestjs/common';
import { AgentDashboardService } from './agent-dashboard.service';

@Controller('api/agent/dashboard')
export class AgentDashboardController {
  constructor(private readonly dashboardService: AgentDashboardService) {}

  @Get('stats')
  async getStats(@Query('tenantId') tenantId?: string) {
    try {
      const stats = await this.dashboardService.getStats();
      return { success: true, data: stats };
    } catch (error) {
      return { success: false, error: 'Error interno' };
    }
  }

  @Get('conversations')
  async getActiveConversations(@Query('tenantId') tenantId?: string) {
    try {
      const conversations = await this.dashboardService.getActiveConversations();
      return { success: true, data: conversations };
    } catch (error) {
      return { success: false, error: 'Error interno' };
    }
  }

  @Post('context')
  async registerSaleContext(@Body() body: any) {
    try {
      await this.dashboardService.registerSaleContext(
        body.key,
        body.state,
        body.intent,
        body.startedAt
      );
      return { success: true, data: { key: body.key } };
    } catch (error) {
      return { success: false, error: 'Error interno' };
    }
  }
}