import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { withPlatform, users, tenantMemberships, tenants, roles, userRoles, subscriptions } from '@sr/database';
import { and, eq } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { AuthGuard, CurrentUser, requireTenant, RolesGuard, Roles, type AuthUser } from '../auth/guards';
import { WorkspaceService } from './workspace.service';
import { PaymentService } from './payment.service';
import { BillingService } from '../billing/billing.service';
import { whatsappConnectSchema, inviteUserSchema } from '@sr/shared';
import type { UploadedFile } from '../types/upload';

@UseGuards(AuthGuard, RolesGuard)
@Controller()
export class WorkspaceController {
  constructor(
    private readonly workspace: WorkspaceService,
    private readonly paymentService: PaymentService,
    private readonly billing: BillingService,
  ) {}

  @Get('dashboard/summary')
  summary(@CurrentUser() user: AuthUser, @Query('days') days?: string) {
    return this.workspace.summary(requireTenant(user), days ? Number(days) : 30);
  }

  @Get('analytics/series')
  series(@CurrentUser() user: AuthUser, @Query('days') days?: string) {
    return this.workspace.series(requireTenant(user), days ? Number(days) : 30);
  }

  @Get('dashboard/activity')
  activity(@CurrentUser() user: AuthUser) {
    return this.workspace.activity(requireTenant(user));
  }

  /* ---------------------------- WhatsApp ---------------------------- */

  @Get('whatsapp/status')
  whatsappStatus(@CurrentUser() user: AuthUser) {
    if (!user.tenantId) {
      return {
        connected: false,
        accounts: [],
        phones: [],
        config: {
          appId: process.env.META_APP_ID ?? null,
          configId: process.env.META_EMBEDDED_SIGNUP_CONFIG_ID ?? null,
          appIdConfigured: Boolean(process.env.META_APP_ID),
          appSecretConfigured: Boolean(process.env.META_APP_SECRET),
          verifyTokenConfigured: Boolean(process.env.META_WEBHOOK_VERIFY_TOKEN),
        },
      };
    }
    return this.workspace.whatsappStatus(user.tenantId);
  }

  @Post('whatsapp/connect')
  connect(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.workspace.connectWhatsapp(requireTenant(user), whatsappConnectSchema.parse(body));
  }

  @Post('whatsapp/connect/env')
  connectFromEnv(@CurrentUser() user: AuthUser, @Body() body?: { phoneNumberId?: string }) {
    return this.workspace.connectWhatsappFromEnv(requireTenant(user), body?.phoneNumberId);
  }

  @Post('whatsapp/phones/:phoneNumberId/refresh')
  refreshPhone(@CurrentUser() user: AuthUser, @Param('phoneNumberId') id: string) {
    return this.workspace.refreshPhoneStatus(requireTenant(user), id);
  }

  @Get('whatsapp/templates')
  templates(@CurrentUser() user: AuthUser) {
    return this.workspace.templates(requireTenant(user));
  }

  @Post('whatsapp/test-send')
  testSend(@CurrentUser() user: AuthUser, @Body() body: { phoneNumberId: string; to: string; message: string }) {
    return this.workspace.testSend(requireTenant(user), body.phoneNumberId, body.to, body.message);
  }

  @Post('campaigns/:id/dispatch')
  dispatchCampaign(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body?: { maxRecipients?: number },
  ) {
    return this.workspace.dispatchCampaign(requireTenant(user), id, body?.maxRecipients);
  }

  @Get('jobs')
  listJobs(@CurrentUser() user: AuthUser) {
    return this.workspace.listJobs(requireTenant(user));
  }

  /* ----------------------------- Archivos --------------------------- */

  @Get('media')
  media(@CurrentUser() user: AuthUser) {
    return this.workspace.listMedia(requireTenant(user));
  }

  @Post('media')
  async upload(@CurrentUser() user: AuthUser, @Req() req: Request, @Body() body: { kind?: string }) {
    return this.workspace.uploadMedia(requireTenant(user), (req as any).file as UploadedFile, user.id, body?.kind);
  }

  @Get('media/:id/download')
  async download(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() res: Response) {
    const file = await this.workspace.downloadMedia(requireTenant(user), id);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${file.filename.replace(/"/g, '')}"`);
    res.send(file.buffer);
  }

  @Delete('media/:id')
  deleteMedia(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.workspace.deleteMedia(requireTenant(user), id);
  }

  /* -------------------------- Suscripción --------------------------- */

  @Get('billing')
  tenantBilling(@CurrentUser() user: AuthUser) {
    return this.billing.tenantBilling(requireTenant(user));
  }

  @Get('billing/providers')
  billingProviders() {
    return { providers: this.paymentService.providers() };
  }

  @Patch('billing/plan')
  changePlan(@CurrentUser() user: AuthUser, @Body() body: { planKey: string }) {
    return this.workspace.changePlan(requireTenant(user), body.planKey);
  }

  @Get('billing/payments')
  payments(@CurrentUser() user: AuthUser) {
    return this.paymentService.listPayments(requireTenant(user));
  }

  @Get('billing/payments/export.csv')
  async exportPaymentsCsv(@CurrentUser() user: AuthUser, @Res() res: Response) {
    const data = await this.paymentService.listPayments(requireTenant(user));
    const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const header = 'referencia,plan,monto,moneda,estado,proveedor,fecha_pago,cliente\n';
    const rows = (data ?? [])
      .map((p: any) =>
        [p.reference, p.planKey, p.amount, p.currency, p.status, p.provider, p.paidAt ?? p.createdAt, p.metadata?.actorId ?? '']
          .map(escape)
          .join(','),
      )
      .join('\n');
    res.type('text/csv').send(header + rows);
  }

  @Post('billing/checkout')
  checkout(@CurrentUser() user: AuthUser, @Body() body: { planKey: string; provider?: string }) {
    return this.paymentService.createCheckout(requireTenant(user), body.planKey, body.provider ?? 'qr', user.id, user.email);
  }

  @Post('billing/checkout/start')
  startCheckout(@Body() body: { planKey: string; email: string; password: string; fullName?: string; provider?: string }) {
    return this.paymentService.startCheckout(body);
  }

  @Post('billing/checkout/verify')
  verifyCheckout(@Body() body: { intentId: string; code?: string }) {
    return this.paymentService.verifyCheckout(body.intentId, body.code);
  }

  @Post('billing/payments/:id/confirm')
  confirmPayment(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body?: { note?: string }) {
    return this.paymentService.confirmPayment(requireTenant(user), id, user.id, body?.note);
  }

  @Get('usage')
  usage(@CurrentUser() user: AuthUser) {
    return this.workspace.usage(requireTenant(user));
  }

  /* ------------------------------ Equipo ---------------------------- */

  @Get('users')
  users(@CurrentUser() user: AuthUser) {
    return withPlatform((tx) => tx.select({ id: users.id, email: users.email, fullName: users.fullName, status: users.status }).from(users).where(eq(users.tenantId, requireTenant(user))));
  }

  @Post('users')
  async invite(@CurrentUser() user: AuthUser, @Body() body: any) {
    const data = inviteUserSchema.parse(body);
    return withPlatform(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          tenantId: requireTenant(user),
          email: data.email.toLowerCase(),
          fullName: data.fullName,
          passwordHash: await bcrypt.hash(data.password, 12),
        })
        .returning();
      await tx.insert(tenantMemberships).values({ tenantId: requireTenant(user), userId: created.id, roleKey: data.role });
      return { id: created.id, email: created.email, fullName: created.fullName, role: data.role };
    });
  }

  @Post('workspace/create')
  async createWorkspaceForUser(@CurrentUser() user: AuthUser) {
    return withPlatform(async (tx) => {
      // Si ya tiene tenant, devolverlo
      if (user.tenantId) {
        const [t] = await tx.select().from(tenants).where(eq(tenants.id, user.tenantId)).limit(1);
        if (t) return { id: t.id, name: t.name, slug: t.slug, alreadyExisted: true };
      }
      // Crear un tenant por defecto para el usuario
      const [tenant] = await tx
        .insert(tenants)
        .values({ name: 'Mi Espacio de Trabajo', slug: `workspace-${Date.now()}` })
        .returning();

      await tx.insert(tenantMemberships).values({ tenantId: tenant.id, userId: user.id, roleKey: 'admin' });

      const adminRole = await tx.select().from(roles).where(eq(roles.key, 'admin')).limit(1);
      if (adminRole[0]) await tx.insert(userRoles).values({ userId: user.id, roleId: adminRole[0].id });

      await tx.insert(subscriptions).values({ tenantId: tenant.id, planKey: 'starter', status: 'trialing' });

      // Actualizar el usuario con el tenantId
      await tx.update(users).set({ tenantId: tenant.id }).where(eq(users.id, user.id));

      return { id: tenant.id, name: tenant.name, slug: tenant.slug, created: true };
    });
  }

  @Patch('users/:id/role')
  async changeRole(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { role: string }) {
    return withPlatform(async (tx) => {
      const [updated] = await tx
        .update(tenantMemberships)
        .set({ roleKey: body.role })
        .where(and(eq(tenantMemberships.tenantId, requireTenant(user)), eq(tenantMemberships.userId, id)))
        .returning();
      return updated ?? { ok: false };
    });
  }

  /* ----------------------- Administración SaaS ---------------------- */

  @Roles('superadmin')
  @Get('platform/overview')
  platformOverview() {
    return this.billing.overview();
  }

  @Roles('superadmin')
  @Get('platform/metrics')
  platformMetrics() {
    return this.billing.overview();
  }

  @Roles('superadmin')
  @Get('platform/tenants')
  platformTenants() {
    return this.billing.listTenantsBilling();
  }

  @Roles('superadmin')
  @Get('platform/tenants/:id/billing')
  platformTenantBilling(@Param('id') id: string) {
    return this.billing.tenantBilling(id);
  }

  @Roles('superadmin')
  @Post('platform/tenants/:id/activate')
  activateTenant(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { days?: number }) {
    return this.billing.activateTenant(id, body?.days, user.id);
  }

  @Roles('superadmin')
  @Post('platform/tenants/:id/suspend')
  suspendTenant(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { reason?: string }) {
    return this.billing.suspendTenant(id, user.id, body?.reason);
  }

  @Roles('superadmin')
  @Post('platform/tenants/bulk-activate')
  bulkActivate(@CurrentUser() user: AuthUser, @Body() body: { tenantIds: string[]; days?: number }) {
    return this.billing.bulkActivate(body.tenantIds ?? [], body?.days, user.id);
  }

  @Roles('superadmin')
  @Patch('platform/tenants/:id/status')
  setTenantStatus(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { status: string; days?: number; reason?: string }) {
    if (body.status === 'active') return this.billing.activateTenant(id, body.days, user.id, 'tenant.status.active');
    if (body.status === 'suspended') return this.billing.suspendTenant(id, user.id, body.reason);
    return this.workspace.setTenantStatus(id, body.status);
  }

  @Roles('superadmin')
  @Patch('platform/tenants/:id/payment-provider')
  setTenantPaymentProvider(@Param('id') id: string, @Body() body: { provider: string }) {
    return this.workspace.setTenantPaymentProvider(id, body.provider);
  }

  @Roles('superadmin')
  @Get('platform/payments')
  platformPayments(
    @Query('tenantId') tenantId?: string,
    @Query('status') status?: string,
    @Query('provider') provider?: string,
    @Query('limit') limit?: string,
  ) {
    return this.billing.listPayments({
      tenantId,
      status,
      provider,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Roles('superadmin')
  @Post('platform/payments/:id/confirm')
  confirmPlatformPayment(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { note?: string }) {
    return this.billing.confirmPayment(id, user.id, body?.note);
  }

  @Roles('superadmin')
  @Get('platform/tenants/:id/risk')
  tenantRisk(@Param('id') id: string) {
    return this.billing.risk(id);
  }

  @Roles('superadmin')
  @Post('platform/tenants/:id/reminder')
  tenantReminder(@Param('id') id: string) {
    return this.billing.reminder(id);
  }
}
