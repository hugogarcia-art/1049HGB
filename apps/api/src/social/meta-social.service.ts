import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { socialConnections, withPlatform, withTenant } from '@sr/database';

type MetaConfig = {
  appId: string;
  appSecret: string;
  graphVersion: string;
  redirectUri: string;
  token: string;
  adAccountId: string;
  pageId: string;
  instagramAccountId: string;
};

@Injectable()
export class MetaSocialService {
  private encryptionKey() {
    const raw = process.env.TOKEN_ENCRYPTION_KEY ?? process.env.JWT_SECRET ?? '';
    if (!raw) throw new ServiceUnavailableException('TOKEN_ENCRYPTION_KEY no configurado');
    return createHash('sha256').update(raw).digest();
  }

  encryptToken(token: string) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(token, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
  }

  decryptToken(payload: string | null | undefined) {
    if (!payload) return '';
    const [ivB64, tagB64, dataB64] = String(payload).split('.');
    if (!ivB64 || !tagB64 || !dataB64) return '';
    const decipher = createDecipheriv('aes-256-gcm', this.encryptionKey(), Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
    return decrypted.toString('utf8');
  }

  private sanitizeConnection<T extends { accessTokenEncrypted?: string | null; metadata?: Record<string, unknown> | null }>(connection: T) {
    const metadata = { ...(connection.metadata ?? {}) };
    delete metadata.pageAccessTokensEncrypted;
    return {
      ...connection,
      accessTokenEncrypted: undefined,
      hasToken: Boolean(connection.accessTokenEncrypted),
      metadata,
    };
  }

  config(): MetaConfig {
    return {
      appId: (process.env.META_APP_ID ?? '').trim(),
      appSecret: (process.env.META_APP_SECRET ?? '').trim(),
      graphVersion: (process.env.META_GRAPH_VERSION ?? 'v21.0').trim(),
      redirectUri: (process.env.META_OAUTH_REDIRECT_URI ?? `${process.env.APP_PUBLIC_URL ?? 'http://localhost:3000'}/meta/callback`).trim(),
      token: (process.env.META_ADS_ACCESS_TOKEN || process.env.META_SYSTEM_USER_TOKEN || '').trim(),
      adAccountId: (process.env.META_AD_ACCOUNT_ID ?? '').replace(/^act_/, '').trim(),
      pageId: (process.env.META_PAGE_ID ?? '').trim(),
      instagramAccountId: (process.env.META_INSTAGRAM_ACCOUNT_ID ?? '').trim(),
    };
  }

  missingPublishConfig(connection?: {
    accessTokenEncrypted?: string | null;
    selectedPageId?: string | null;
    selectedAdAccountId?: string | null;
  }) {
    const cfg = this.config();
    const missing: string[] = [];
    if (!cfg.token && !connection?.accessTokenEncrypted) missing.push('META_ADS_ACCESS_TOKEN o META_SYSTEM_USER_TOKEN');
    if (!cfg.adAccountId && !connection?.selectedAdAccountId) missing.push('META_AD_ACCOUNT_ID');
    if (!cfg.pageId && !connection?.selectedPageId) missing.push('META_PAGE_ID');
    return missing;
  }

  async getConnection(tenantId: string) {
    return withTenant(tenantId, async (tx) => {
      const [row] = await tx.select().from(socialConnections).where(and(eq(socialConnections.tenantId, tenantId), eq(socialConnections.provider, 'meta'))).limit(1);
      if (!row) return { provider: 'meta', status: 'disconnected', configured: false, missing: this.missingPublishConfig() };
      return {
        ...this.sanitizeConnection(row),
        missing: this.missingPublishConfig(row),
      };
    });
  }

  async selectPage(tenantId: string, pageId: string) {
    const selectedId = pageId.trim();
    if (!selectedId) throw new BadRequestException('Selecciona una página de Facebook');

    return withTenant(tenantId, async (tx) => {
      const [connection] = await tx
        .select()
        .from(socialConnections)
        .where(and(eq(socialConnections.tenantId, tenantId), eq(socialConnections.provider, 'meta')))
        .limit(1);
      if (!connection || connection.status !== 'connected') {
        throw new BadRequestException('Conecta primero una cuenta de Facebook');
      }

      const pages = Array.isArray(connection.pages) ? connection.pages as Array<{ id?: string }> : [];
      if (!pages.some((page) => String(page.id ?? '') === selectedId)) {
        throw new BadRequestException('La página seleccionada no está disponible en esta conexión');
      }

      const [updated] = await tx
        .update(socialConnections)
        .set({ selectedPageId: selectedId, updatedAt: new Date() })
        .where(eq(socialConnections.id, connection.id))
        .returning();
      return this.sanitizeConnection(updated);
    });
  }

  async selectAdAccount(tenantId: string, adAccountId: string) {
    const selectedId = adAccountId.trim().replace(/^act_/, '');
    if (!selectedId) throw new BadRequestException('Selecciona una cuenta publicitaria');

    return withTenant(tenantId, async (tx) => {
      const [connection] = await tx
        .select()
        .from(socialConnections)
        .where(and(eq(socialConnections.tenantId, tenantId), eq(socialConnections.provider, 'meta')))
        .limit(1);
      if (!connection || connection.status !== 'connected') {
        throw new BadRequestException('Conecta primero una cuenta de Meta');
      }

      const accounts = Array.isArray(connection.adAccounts)
        ? connection.adAccounts as Array<{ id?: string; accountId?: string }>
        : [];
      const selectedAccount = accounts.find((account) =>
        (account.accountId ?? account.id ?? '').replace(/^act_/, '') === selectedId);
      if (!selectedAccount) {
        throw new BadRequestException('La cuenta publicitaria seleccionada no está disponible en esta conexión');
      }

      const [updated] = await tx
        .update(socialConnections)
        .set({ selectedAdAccountId: selectedId, updatedAt: new Date() })
        .where(eq(socialConnections.id, connection.id))
        .returning();
      return this.sanitizeConnection(updated);
    });
  }

  async upsertConnection(tenantId: string, patch: Record<string, unknown>) {
    return withTenant(tenantId, async (tx) => {
      const [existing] = await tx.select().from(socialConnections).where(and(eq(socialConnections.tenantId, tenantId), eq(socialConnections.provider, 'meta'))).limit(1);
      const values: any = {
        tenantId,
        provider: 'meta',
        status: String(patch.status ?? existing?.status ?? 'disconnected'),
        displayName: (patch.displayName as string | undefined) ?? existing?.displayName ?? null,
        metaUserId: (patch.metaUserId as string | undefined) ?? existing?.metaUserId ?? null,
        accessTokenEncrypted: patch.accessToken ? this.encryptToken(String(patch.accessToken)) : existing?.accessTokenEncrypted ?? null,
        tokenExpiresAt: patch.tokenExpiresAt ? new Date(String(patch.tokenExpiresAt)) : existing?.tokenExpiresAt ?? null,
        scopes: (patch.scopes as string[] | undefined) ?? existing?.scopes ?? null,
        pages: (patch.pages as any[] | undefined) ?? existing?.pages ?? null,
        adAccounts: (patch.adAccounts as any[] | undefined) ?? existing?.adAccounts ?? null,
        instagramAccounts: (patch.instagramAccounts as any[] | undefined) ?? existing?.instagramAccounts ?? null,
        selectedPageId: (patch.selectedPageId as string | undefined) ?? existing?.selectedPageId ?? null,
        selectedAdAccountId: (patch.selectedAdAccountId as string | undefined) ?? existing?.selectedAdAccountId ?? null,
        selectedInstagramAccountId: (patch.selectedInstagramAccountId as string | undefined) ?? existing?.selectedInstagramAccountId ?? null,
        lastError: (patch.lastError as string | null | undefined) ?? null,
        metadata: (patch.metadata as Record<string, unknown> | undefined) ?? existing?.metadata ?? null,
        connectedAt: patch.status === 'connected' ? new Date() : existing?.connectedAt ?? null,
        updatedAt: new Date(),
      };
      if (existing) {
        const [row] = await tx.update(socialConnections).set(values).where(eq(socialConnections.id, existing.id)).returning();
        return this.sanitizeConnection(row);
      }
      const [row] = await tx.insert(socialConnections).values(values).returning();
      return this.sanitizeConnection(row);
    });
  }

  async getActiveToken(tenantId: string) {
    const cfg = this.config();
    const conn = await withTenant(tenantId, async (tx) => {
      const [row] = await tx.select().from(socialConnections).where(and(eq(socialConnections.tenantId, tenantId), eq(socialConnections.provider, 'meta'))).limit(1);
      return row;
    });
    const token = this.decryptToken(conn?.accessTokenEncrypted) || cfg.token;
    if (!token) throw new ServiceUnavailableException('Meta no está configurado. Conecta Facebook o configura META_ADS_ACCESS_TOKEN/META_SYSTEM_USER_TOKEN.');
    const pageId = conn?.selectedPageId ?? cfg.pageId;
    const instagramAccountId = Array.isArray(conn?.instagramAccounts)
      ? conn.instagramAccounts.find((account: any) => String(account.pageId ?? '') === String(pageId))?.id
      : undefined;
    return {
      token,
      pageId,
      adAccountId: (conn?.selectedAdAccountId ?? cfg.adAccountId).replace(/^act_/, ''),
      instagramAccountId: instagramAccountId ?? (conn?.selectedPageId ? undefined : conn?.selectedInstagramAccountId ?? cfg.instagramAccountId),
      connection: conn ? this.sanitizeConnection(conn) : null,
    };
  }

  async getPageAccessToken(tenantId: string, pageId: string) {
    const conn = await withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .select()
        .from(socialConnections)
        .where(and(eq(socialConnections.tenantId, tenantId), eq(socialConnections.provider, 'meta')))
        .limit(1);
      return row;
    });
    const metadata = (conn?.metadata ?? {}) as Record<string, unknown>;
    const pageTokens = Array.isArray(metadata.pageAccessTokensEncrypted)
      ? metadata.pageAccessTokensEncrypted as Array<{ pageId?: string; token?: string }>
      : [];
    const encryptedPageToken = pageTokens.find((item) => item.pageId === pageId)?.token;
    const pageToken = this.decryptToken(encryptedPageToken);
    if (pageToken) return pageToken;
    const userToken = this.decryptToken(conn?.accessTokenEncrypted) || this.config().token;
    if (!userToken) throw new ServiceUnavailableException('No hay un token válido para publicar en la página seleccionada');
    return userToken;
  }

  async exchangeCodeForConnection(tenantId: string, code: string, redirectUri?: string) {
    const cfg = this.config();
    if (!cfg.appId || !cfg.appSecret) {
      throw new ServiceUnavailableException('Faltan META_APP_ID/META_APP_SECRET para conectar Facebook.');
    }
    const uri = redirectUri || cfg.redirectUri;
    const tokenRes = await fetch(`https://graph.facebook.com/${cfg.graphVersion}/oauth/access_token?` + new URLSearchParams({
      client_id: cfg.appId,
      client_secret: cfg.appSecret,
      redirect_uri: uri,
      code,
    }).toString());
    const tokenJson: any = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok) throw new BadRequestException(tokenJson?.error?.message ?? 'No se pudo intercambiar el código de Facebook');
    const shortToken = String(tokenJson.access_token ?? '');
    if (!shortToken) throw new BadRequestException('Facebook no devolvió access_token');

    // Try exchange to long-lived token; fallback to short token.
    let accessToken = shortToken;
    let expiresAt: string | null = null;
    try {
      const longRes = await fetch(`https://graph.facebook.com/${cfg.graphVersion}/oauth/access_token?` + new URLSearchParams({
        grant_type: 'fb_exchange_token',
        client_id: cfg.appId,
        client_secret: cfg.appSecret,
        fb_exchange_token: shortToken,
      }).toString());
      const longJson: any = await longRes.json().catch(() => ({}));
      if (longRes.ok && longJson.access_token) {
        accessToken = String(longJson.access_token);
        if (longJson.expires_in) expiresAt = new Date(Date.now() + Number(longJson.expires_in) * 1000).toISOString();
      }
    } catch { /* ignore */ }

    const me = await this.graphGet('me', accessToken, { fields: 'id,name' });
    const pages = await this.graphGet('me/accounts', accessToken, { fields: 'id,name,access_token,instagram_business_account{id,username,name}' }).catch(() => ({ data: [] }));
    const adAccounts = await this.graphGet('me/adaccounts', accessToken, { fields: 'id,account_id,name,currency,account_status' }).catch(() => ({ data: [] }));

    const pageData = Array.isArray(pages?.data) ? pages.data.map((p: any) => ({
      id: String(p.id), name: p.name, accessToken: p.access_token, instagramBusinessAccount: p.instagram_business_account ?? null,
    })) : [];
    const igAccounts = pageData.filter((p: any) => p.instagramBusinessAccount?.id).map((p: any) => ({ id: String(p.instagramBusinessAccount.id), username: p.instagramBusinessAccount.username, pageId: p.id, pageName: p.name }));
    const adAccountData = Array.isArray(adAccounts?.data) ? adAccounts.data.map((a: any) => ({ id: String(a.id), accountId: String(a.account_id ?? ''), name: a.name, currency: a.currency, accountStatus: a.account_status })) : [];

    return this.upsertConnection(tenantId, {
      status: 'connected',
      displayName: me?.name ?? 'Facebook conectado',
      metaUserId: me?.id,
      accessToken,
      tokenExpiresAt: expiresAt,
      pages: pageData.map((p: any) => ({ id: p.id, name: p.name, instagramBusinessAccount: p.instagramBusinessAccount })),
      adAccounts: adAccountData,
      instagramAccounts: igAccounts,
      selectedPageId: pageData[0]?.id ?? cfg.pageId,
      selectedAdAccountId: adAccountData[0]?.accountId ?? cfg.adAccountId,
      selectedInstagramAccountId: igAccounts[0]?.id ?? cfg.instagramAccountId,
      metadata: {
        connectedBy: 'oauth_code',
        pageAccessTokensEncrypted: pageData.filter((page: any) => page.accessToken).map((page: any) => ({
          pageId: page.id,
          token: this.encryptToken(String(page.accessToken)),
        })),
      },
    });
  }

  async graphGet(path: string, token: string, params: Record<string, string> = {}) {
    const cfg = this.config();
    const url = new URL(`https://graph.facebook.com/${cfg.graphVersion}/${path.replace(/^\//, '')}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set('access_token', token);
    const res = await fetch(url.toString());
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new ServiceUnavailableException(json?.error?.message ?? `Meta Graph GET ${path} falló`);
    return json;
  }

  async graphPost(path: string, token: string, body: Record<string, unknown>) {
    const cfg = this.config();
    const form = new URLSearchParams();
    form.set('access_token', token);
    for (const [key, value] of Object.entries(body)) {
      if (value === undefined || value === null) continue;
      form.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
    }
    const res = await fetch(`https://graph.facebook.com/${cfg.graphVersion}/${path.replace(/^\//, '')}`, {
      method: 'POST',
      body: form.toString(),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new ServiceUnavailableException(json?.error?.message ?? `Meta Graph POST ${path} falló`);
    return json;
  }

  async disconnect(tenantId: string) {
    return this.upsertConnection(tenantId, {
      status: 'disconnected',
      accessToken: '',
      lastError: null,
      metadata: { disconnectedAt: new Date().toISOString() },
    });
  }
}