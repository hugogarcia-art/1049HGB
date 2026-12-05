import { Body, Controller, Get, Post, Put, Query, UseGuards } from '@nestjs/common';
import { financialSettingsSchema, financialTransactionSchema, localCurrencySchema } from '@sr/shared';
import { AuthGuard, CurrentUser, requireTenant, RolesGuard, type AuthUser } from '../auth/guards';
import { FinanceService } from './finance.service';

@UseGuards(AuthGuard, RolesGuard)
@Controller('finance')
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query('days') days?: string, @Query('currency') currency?: string) {
    return this.finance.summary(
      requireTenant(user),
      days ? Number(days) : 30,
      localCurrencySchema.parse(currency ?? 'BOB'),
    );
  }

  @Get('transactions')
  listTransactions(@CurrentUser() user: AuthUser) {
    return this.finance.listTransactions(requireTenant(user));
  }

  @Get('options')
  options(@CurrentUser() user: AuthUser) {
    return this.finance.listOptions(requireTenant(user));
  }

  @Put('settings')
  saveSettings(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.finance.saveSettings(requireTenant(user), financialSettingsSchema.parse(body));
  }

  @Post('transactions')
  createTransaction(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.finance.createTransaction(
      requireTenant(user),
      financialTransactionSchema.parse(body),
      user.id,
    );
  }
}
