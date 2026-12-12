/**
 * Cliente HTTP de la web. Todas las peticiones van al mismo backend con
 * credenciales (cookie httpOnly). Nunca se guarda un token en el navegador.
 */
// En producciÃ³n todas las llamadas pasan por el proxy mismo-origen de Next.
// Evita que la cookie HttpOnly quede ligada Ãºnicamente al dominio de la API.
const BASE = '';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Options = Omit<RequestInit, 'body'> & { body?: unknown };

async function request<T>(path: string, options: Options = {}): Promise<T> {
  const { body, headers, ...rest } = options;
  const isForm = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`${BASE}/api${path}`, {
      credentials: 'include',
      ...rest,
      headers: {
        ...(isForm ? {} : { 'Content-Type': 'application/json' }),
        ...headers,
      },
      ...(body === undefined ? {} : { body: isForm ? body : JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError(0, 'No se pudo conectar con la API. Verifica que el servidor estÃ© en marcha.');
  }

  const contentType = response.headers.get('content-type') ?? '';
  const payload = contentType.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    const message =
      typeof payload === 'string'
        ? payload
        : Array.isArray(payload?.message)
          ? payload.message.join(', ')
          : payload?.message ?? `Error ${response.status}`;
    throw new ApiError(response.status, String(message));
  }
  return payload as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) => request<T>(path, { method: 'POST', body }),
  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PATCH', body }),
  put: <T>(path: string, body?: unknown) => request<T>(path, { method: 'PUT', body }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, file: File, extra?: Record<string, string>) => {
    const form = new FormData();
    form.append('file', file);
    for (const [key, value] of Object.entries(extra ?? {})) form.append(key, value);
    return request<T>(path, { method: 'POST', body: form });
  },
  csvUrl: (path: string) => `${BASE}/api${path}`,
};

export interface AuthUser {
  id: string;
  publicId: number | null;
  tenantId: string | null;
  email: string;
  username: string | null;
  role: 'superadmin' | 'admin' | 'supervisor' | 'agent';
  isSuperAdmin: boolean;
  fullName: string;
  preferredCountry: string;
  preferredCurrency: string;
  preferredLanguage: 'es' | 'en' | 'pt' | 'fr';
  tenant: { id: string; name: string; slug: string; currency: string } | null;
}

export interface Contact {
  id: string;
  name: string | null;
  phoneE164: string;
  waId: string | null;
  origin: string;
  campaignOrigin: string | null;
  productInterest: string | null;
  classification: string;
  classificationReason: string | null;
  interestLevel: number;
  score: number;
  commercialStage: string;
  consentStatus: string;
  lastInteractionAt: string | null;
  lastEvaluatedAt: string | null;
  nextAction: string | null;
  createdAt: string;
  tags: string[];
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface Campaign {
  id: string;
  name: string;
  status: string;
  type: string;
  templateName: string | null;
  content: Record<string, unknown>;
  scheduledAt: string | null;
  rateLimitPerMinute: number;
  createdAt: string;
  stats?: { total: number; sent: number; delivered: number; read: number; failed: number };
}

export interface Segment {
  id: string;
  name: string;
  description: string | null;
  conditions: Record<string, unknown>;
  isDynamic: boolean;
}

export interface Automation {
  id: string;
  name: string;
  trigger: { type: string; inactiveDays?: number };
  conditions: Record<string, unknown>;
  actions: Array<{ type: string; value?: string }>;
  enabled: boolean;
}

