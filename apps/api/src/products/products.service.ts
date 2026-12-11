import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { products, withTenant } from '@sr/database';

@Injectable()
export class ProductsService {
  async list(tenantId: string) {
    return withTenant(tenantId, (tx) =>
      tx.select().from(products).where(eq(products.tenantId, tenantId)).orderBy(desc(products.updatedAt)),
    );
  }

  async create(tenantId: string, input: any) {
    return withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .insert(products)
        .values({
          tenantId,
          name: input.name,
          sku: input.sku ?? null,
          description: input.description ?? null,
          details: input.details ?? null,
          mediaIds: input.mediaIds ?? [],
          price: input.price !== undefined && input.price !== '' ? String(input.price) : null,
          currency: (input.currency || 'BOB').toUpperCase(),
          active: input.active ?? true,
          aiEnabled: input.aiEnabled ?? true,
          updatedAt: new Date(),
        })
        .returning();
      return row;
    });
  }

  async update(tenantId: string, id: string, input: any) {
    return withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .update(products)
        .set({
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.sku !== undefined ? { sku: input.sku ?? null } : {}),
          ...(input.description !== undefined ? { description: input.description ?? null } : {}),
          ...(input.details !== undefined ? { details: input.details ?? null } : {}),
          ...(input.mediaIds !== undefined ? { mediaIds: input.mediaIds ?? [] } : {}),
          ...(input.price !== undefined ? { price: input.price === '' || input.price === null ? null : String(input.price) } : {}),
          ...(input.currency !== undefined ? { currency: String(input.currency || 'BOB').toUpperCase() } : {}),
          ...(input.active !== undefined ? { active: Boolean(input.active) } : {}),
          ...(input.aiEnabled !== undefined ? { aiEnabled: Boolean(input.aiEnabled) } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(products.tenantId, tenantId), eq(products.id, id)))
        .returning();
      return row;
    });
  }

  async remove(tenantId: string, id: string) {
    return withTenant(tenantId, async (tx) => {
      const [row] = await tx.delete(products).where(and(eq(products.tenantId, tenantId), eq(products.id, id))).returning({ id: products.id });
      return { ok: Boolean(row) };
    });
  }
}
