import { createHash, randomBytes } from 'node:crypto';
import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { userWebhookTokens, withPlatform, workspaceIntegrationSettings } from '@sr/database';
import { MetaSocialService } from '../social/meta-social.service';

type OpenAiSettingsInput = { apiKey?: string; model: string };

export function selectableGptModels(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  const ids = items
    .map((item) => (typeof item === 'object' && item !== null && 'id' in item && typeof item.id === 'string' ? item.id : null))
    .filter((id): id is string => Boolean(id))
    .filter((id) => /^gpt-[a-z0-9][a-z0-9.-]*$/i.test(id) && !/(image|audio|realtime|transcribe|tts|embedding|moderation|codex)/i.test(id));
  return [...new Set(ids)].sort((a, b) => a.localeCompare(b));
}

@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger(IntegrationsService.name);

  constructor(private readonly meta: MetaSocialService) {}

  webhookUrl() {
    const base = (process.env.API_PUBLIC_URL ?? process.env.API_URL ?? 'http://localhost:4000')
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/api$/i, '');
    return `${base}/api/webhooks/whatsapp`;
  }

  async getSettings(userId: string, tenantId: string) {
    const [token, settings] = await Promise.all([
      withPlatform((tx) =>
        tx.select({ userId: userWebhookTokens.userId })
          .from(userWebhookTokens)
          .where(eq(userWebhookTokens.userId, userId))
          .limit(1),
      ),
      this.getWorkspaceSettings(tenantId),
    ]);
    return {
      meta: {
        callbackUrl: this.webhookUrl(),
        hasVerifyToken: Boolean(token[0]),
        appSecretSource: settings?.metaAppSecretEncrypted ? 'workspace' : process.env.META_APP_SECRET ? 'server' : 'none',
      },
      openAi: this.openAiStatus(settings),
    };
  }

  async rotateWebhookToken(userId: string, tenantId: string) {
    const token = randomBytes(32).toString('base64url');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await withPlatform((tx) =>
      tx.insert(userWebhookTokens)
        .values({ userId, tenantId, tokenHash })
        .onConflictDoUpdate({
          target: userWebhookTokens.userId,
          set: { tenantId, tokenHash, updatedAt: new Date() },
        }),
    );
    return { token, callbackUrl: this.webhookUrl() };
  }

  async isWebhookTokenValid(token: string | undefined) {
    if (!token) return false;
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const [stored] = await withPlatform((tx) =>
      tx.select({ userId: userWebhookTokens.userId })
        .from(userWebhookTokens)
        .where(eq(userWebhookTokens.tokenHash, tokenHash))
        .limit(1),
    );
    return Boolean(stored);
  }

  async saveMetaAppSecret(tenantId: string, actorId: string, appSecret: string) {
    const metaAppSecretEncrypted = this.meta.encryptToken(appSecret);
    await this.upsertWorkspaceSettings(tenantId, actorId, { metaAppSecretEncrypted });
    return { configured: true };
  }

  async getMetaAppSecret(tenantId: string) {
    const settings = await this.getWorkspaceSettings(tenantId);
    if (!settings?.metaAppSecretEncrypted) return process.env.META_APP_SECRET?.trim() ?? '';
    return this.decryptRequired(settings.metaAppSecretEncrypted, 'App Secret de Meta');
  }

  async getOpenAiCredentials(tenantId: string) {
    const settings = await this.getWorkspaceSettings(tenantId);
    const apiKey = settings?.openAiApiKeyEncrypted
      ? this.decryptRequired(settings.openAiApiKeyEncrypted, 'API key de OpenAI')
      : this.serverOpenAiKey();
    return {
      apiKey,
      model: settings?.openAiModel ?? process.env.AI_MODEL ?? process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
    };
  }

  async listOpenAiModels(tenantId: string, apiKeyOverride?: string) {
    const apiKey = apiKeyOverride?.trim() || (await this.getOpenAiCredentials(tenantId)).apiKey;
    if (!apiKey) throw new BadRequestException('Guarda una API key de OpenAI o configúrala en el servidor para consultar modelos.');
    return this.fetchOpenAiModels(apiKey);
  }

  async saveOpenAiSettings(tenantId: string, actorId: string, input: OpenAiSettingsInput) {
    const current = await this.getWorkspaceSettings(tenantId);
    const newApiKey = input.apiKey?.trim();
    const apiKey = newApiKey
      || (current?.openAiApiKeyEncrypted ? this.decryptRequired(current.openAiApiKeyEncrypted, 'API key de OpenAI') : '')
      || this.serverOpenAiKey();
    if (!apiKey) throw new BadRequestException('Añade una API key de OpenAI antes de guardar el modelo.');
    const models = await this.fetchOpenAiModels(apiKey);
    if (!models.includes(input.model)) {
      throw new BadRequestException('El modelo seleccionado no está disponible para esta API key. Vuelve a cargar los modelos.');
    }

    await this.upsertWorkspaceSettings(tenantId, actorId, {
      ...(newApiKey ? { openAiApiKeyEncrypted: this.meta.encryptToken(newApiKey) } : {}),
      openAiModel: input.model,
    });
    return this.openAiStatus(await this.getWorkspaceSettings(tenantId));
  }

  private openAiStatus(settings: Awaited<ReturnType<IntegrationsService['getWorkspaceSettings']>>) {
    const hasWorkspaceKey = Boolean(settings?.openAiApiKeyEncrypted);
    const hasServerKey = Boolean(this.serverOpenAiKey());
    return {
      hasApiKey: hasWorkspaceKey || hasServerKey,
      keySource: hasWorkspaceKey ? 'workspace' : hasServerKey ? 'server' : 'none',
      model: settings?.openAiModel ?? process.env.AI_MODEL ?? process.env.OPENAI_MODEL ?? 'gpt-4o-mini',
    };
  }

  private serverOpenAiKey() {
    return (process.env.AI_API_KEY ?? process.env.OPENAI_API_KEY ?? '').trim();
  }

  private decryptRequired(payload: string, label: string) {
    try {
      const value = this.meta.decryptToken(payload);
      if (value) return value;
    } catch (error) {
      this.logger.error(`Unable to decrypt ${label}: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
    throw new ServiceUnavailableException(`No se pudo descifrar el ${label} guardado.`);
  }

  private async fetchOpenAiModels(apiKey: string) {
    let response: Response;
    try {
      response = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(12_000),
      });
    } catch (error) {
      this.logger.warn(`OpenAI model listing failed: ${error instanceof Error ? error.message : 'network error'}`);
      throw new ServiceUnavailableException('No se pudo conectar con OpenAI para consultar los modelos.');
    }

    if (response.status === 401 || response.status === 403) {
      throw new BadRequestException('OpenAI rechazó la API key. Revísala e inténtalo de nuevo.');
    }
    if (!response.ok) throw new ServiceUnavailableException(`OpenAI respondió ${response.status} al consultar los modelos.`);
    const payload: unknown = await response.json();
    const models = selectableGptModels(
      typeof payload === 'object' && payload !== null && 'data' in payload ? payload.data : null,
    );
    if (!models.length) throw new BadRequestException('La API key no tiene modelos GPT de texto disponibles.');
    return models;
  }

  private async getWorkspaceSettings(tenantId: string) {
    const [settings] = await withPlatform((tx) =>
      tx.select().from(workspaceIntegrationSettings)
        .where(eq(workspaceIntegrationSettings.tenantId, tenantId))
        .limit(1),
    );
    return settings;
  }

  private async upsertWorkspaceSettings(
    tenantId: string,
    actorId: string,
    values: Partial<typeof workspaceIntegrationSettings.$inferInsert>,
  ) {
    await withPlatform((tx) =>
      tx.insert(workspaceIntegrationSettings)
        .values({ tenantId, updatedBy: actorId, ...values })
        .onConflictDoUpdate({
          target: workspaceIntegrationSettings.tenantId,
          set: { ...values, updatedBy: actorId, updatedAt: new Date() },
        }),
    );
  }
}
