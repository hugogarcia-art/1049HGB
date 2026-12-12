import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { and, eq } from 'drizzle-orm';
import { withTenant, tags as tagsTable } from '@sr/database';
import {
  automationCreateSchema,
  campaignCreateSchema,
  contactCreateSchema,
  contactUpdateSchema,
  segmentCreateSchema,
} from '@sr/shared';
import { AuthGuard, CurrentUser, requireTenant, RolesGuard, type AuthUser } from '../auth/guards';
import { CrmService } from './crm.service';
import type { UploadedFile } from '../types/upload';

@UseGuards(AuthGuard, RolesGuard)
@Controller()
export class CrmController {
  constructor(private readonly crm: CrmService) {}

  /* ---------------------------- Contactos --------------------------- */

  @Get('contacts')
  list(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.crm.listContacts(requireTenant(user), {
      search: query.search,
      classification: query.classification,
      tag: query.tag,
      archived: query.archived === 'true',
      page: Number(query.page ?? 1),
      pageSize: query.pageSize ? Number(query.pageSize) : undefined,
    });
  }

  @Get('contacts/export.csv')
  async exportCsv(@CurrentUser() user: AuthUser, @Res() res: Response) {
    const data = await this.crm.listContacts(requireTenant(user), { pageSize: 100_000 });
    const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const header = 'nombre,whatsapp,clasificacion,etiquetas,consentimiento,ultima_interaccion\n';
    const rows = data.items
      .map((c: any) =>
        [c.name, c.phoneE164, c.classification, (c.tags ?? []).join('|'), c.consentStatus, c.lastInteractionAt]
          .map(escape)
          .join(','),
      )
      .join('\n');
    res.type('text/csv').send(header + rows);
  }

  @Post('contacts/import')
  async importCsv(@CurrentUser() user: AuthUser, @Req() req: Request) {
    const file = (req as any).file as UploadedFile | undefined;
    if (!file) throw new Error('Archivo CSV requerido (campo "file")');
    const lines = file.buffer.toString('utf8').split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) throw new Error('El CSV debe tener encabezado y al menos una fila');
    const headers = lines[0].split(',').map((h) => h.trim().replace(/^\ufeff/, ''));
    const tenantId = requireTenant(user);
    let created = 0;
    let skipped = 0;
    for (const line of lines.slice(1)) {
      const values = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
      const row: Record<string, string> = {};
      headers.forEach((h, i) => (row[h] = values[i] ?? ''));
      const phone = row.phoneE164 ?? row.whatsapp ?? row.telefono;
      if (!phone?.startsWith('+')) {
        skipped++;
        continue;
      }
      try {
        await this.crm.createContact(tenantId, {
          name: row.name ?? row.nombre,
          phoneE164: phone,
          origin: 'csv_import',
          consentStatus: row.consentStatus === 'opted_in' ? 'opted_in' : 'unknown',
          productInterest: row.productInterest,
          tags: row.tags ? row.tags.split('|').filter(Boolean) : [],
        }, user.id);
        created++;
      } catch {
        skipped++;
      }
    }
    return { created, skipped };
  }

  @Post('contacts/bulk')
  bulk(@CurrentUser() user: AuthUser, @Body() body: { ids: string[]; action: { type: string; value?: string } }) {
    return this.crm.bulkAction(requireTenant(user), body.ids, body.action, user.id);
  }

  @Get('contacts/:id')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.crm.getContact(requireTenant(user), id);
  }

  @Post('contacts')
  create(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.crm.createContact(requireTenant(user), contactCreateSchema.parse(body), user.id);
  }

  @Patch('contacts/:id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.crm.updateContact(requireTenant(user), id, contactUpdateSchema.parse(body), user.id);
  }

  @Delete('contacts/:id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.crm.deleteContact(requireTenant(user), id, user.id);
  }

  @Post('contacts/:id/notes')
  note(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { body: string }) {
    return this.crm.addNote(requireTenant(user), id, body.body, user.id);
  }

  @Post('contacts/:id/sales')
  sale(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.crm.addSale(requireTenant(user), id, body, user.id);
  }

  @Post('contacts/:id/reclassify')
  reclassify(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.crm.reclassify(requireTenant(user), id);
  }

  /* ------------------------------ Tags ------------------------------ */

  @Get('tags')
  listTags(@CurrentUser() user: AuthUser) {
    return withTenant(requireTenant(user), (tx) => tx.select().from(tagsTable).where(eq(tagsTable.tenantId, requireTenant(user))));
  }

  @Post('tags')
  createTag(@CurrentUser() user: AuthUser, @Body() body: { name: string; color?: string }) {
    return withTenant(requireTenant(user), async (tx) => {
      const [tag] = await tx
        .insert(tagsTable)
        .values({ tenantId: requireTenant(user), name: body.name, color: body.color ?? '#3B82F6' })
        .onConflictDoNothing()
        .returning();
      return tag ?? { name: body.name, color: body.color };
    });
  }

  /* ---------------------------- Segmentos --------------------------- */

  @Get('segments')
  segments(@CurrentUser() user: AuthUser) {
    return this.crm.listSegments(requireTenant(user));
  }

  @Get('segments/:id/preview')
  segmentPreview(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.crm.segmentPreview(requireTenant(user), id);
  }

  @Post('segments')
  createSegment(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.crm.createSegment(requireTenant(user), segmentCreateSchema.parse(body));
  }

  @Patch('segments/:id')
  updateSegment(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.crm.updateSegment(requireTenant(user), id, body);
  }

  @Delete('segments/:id')
  deleteSegment(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.crm.deleteSegment(requireTenant(user), id);
  }

  /* ---------------------------- Campañas ---------------------------- */

  @Get('campaigns')
  campaigns(@CurrentUser() user: AuthUser) {
    return this.crm.listCampaigns(requireTenant(user));
  }

  @Get('campaigns/:id/stats')
  campaignStats(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.crm.campaignStats(requireTenant(user), id);
  }

  @Post('campaigns')
  createCampaign(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.crm.createCampaign(requireTenant(user), campaignCreateSchema.parse(body), user.id);
  }

  @Patch('campaigns/:id')
  updateCampaign(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.crm.updateCampaign(requireTenant(user), id, body);
  }

  @Post('campaigns/:id/launch')
  launch(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.crm.prepareRecipients(requireTenant(user), id);
  }

  @Post('campaigns/:id/duplicate')
  duplicate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.crm.duplicateCampaign(requireTenant(user), id, user.id);
  }

  /* ------------------------- Automatizaciones ----------------------- */

  @Get('automations')
  automations(@CurrentUser() user: AuthUser) {
    return this.crm.listAutomations(requireTenant(user));
  }

  @Post('automations')
  createAutomation(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.crm.createAutomation(requireTenant(user), automationCreateSchema.parse(body));
  }

  @Patch('automations/:id')
  updateAutomation(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.crm.updateAutomation(requireTenant(user), id, body);
  }

  @Post('automations/run')
  runAutomations(@CurrentUser() user: AuthUser) {
    return this.crm.runAutomations(requireTenant(user));
  }

  @Get('campaigns/export.csv')
  async exportCampaignsCsv(@CurrentUser() user: AuthUser, @Res() res: Response) {
    const data = await this.crm.listCampaigns(requireTenant(user));
    const escape = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const header = 'nombre,estado,presupuesto,moneda,contactos,enviados,entregados,leidos,creado_en\n';
    const rows = (data ?? [])
      .map((c: any) =>
        [c.name, c.status, c.budgetAmount, c.currency, c.recipientCount ?? 0, c.sentCount ?? 0, c.deliveredCount ?? 0, c.readCount ?? 0, c.createdAt]
          .map(escape)
          .join(','),
      )
      .join('\n');
    res.type('text/csv').send(header + rows);
  }

  @Get('tasks')
  tasks(@CurrentUser() user: AuthUser) {
    return this.crm.listTasks(requireTenant(user));
  }

  @Get('products')
  products(@CurrentUser() user: AuthUser) {
    return this.crm.listProducts(requireTenant(user));
  }

  @Post('products')
  createProduct(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.crm.createProduct(requireTenant(user), body);
  }

  @Patch('products/:id')
  updateProduct(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: any) {
    return this.crm.updateProduct(requireTenant(user), id, body);
  }

  @Delete('products/:id')
  deleteProduct(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.crm.deleteProduct(requireTenant(user), id);
  }

  @Get('team')
  team(@CurrentUser() user: AuthUser) {
    return this.crm.listTeam(requireTenant(user));
  }
}
