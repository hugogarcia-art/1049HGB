const API_BASE = 'http://localhost:4000/api';

async function request(path: string, options: RequestInit = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    credentials: 'include', // envía cookies httpOnly (sr_session)
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API error ${res.status}: ${text}`);
  }

  return res.json();
}

/* ============ ReenAds ============ */

export interface AdVariant {
  id?: string;
  name?: string;
  angle?: string;
  headline?: string;
  primaryText?: string;
  description?: string;
  cta?: string;
  imageUrl?: string;
  targetUrl?: string;
  status?: string;
  copies?: AdCopy[];
}

export interface AdCopy {
  id?: string;
  headline?: string;
  primaryText?: string;
  description?: string;
  cta?: string;
  isSelected?: boolean;
}

export interface AdStrategy {
  id?: string;
  name?: string;
  strategyKey?: string;
  strategyLabel?: string;
  status?: string;
  audience?: Record<string, unknown>;
  budget?: Record<string, unknown>;
  placements?: Record<string, unknown>;
  optimizationGoal?: string;
  billingEvent?: string;
}

export interface ReenAdsCampaign {
  id: string;
  name: string;
  status: string;
  prompt?: string;
  imageUrl?: string;
  variants?: AdVariant[];
  strategies?: AdStrategy[];
  createdAt?: string;
}

export async function reenAdsGenerate(body: {
  prompt: string;
  imageUrl?: string;
  name?: string;
  objective?: string;
  targetUrl?: string;
  cta?: string;
  audience?: Record<string, unknown>;
  budget?: Record<string, unknown>;
}) {
  return request('/reenads/campaigns/generate', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function reenAdsList() {
  return request<ReenAdsCampaign[]>('/reenads/campaigns');
}

export async function reenAdsGet(id: string) {
  return request<ReenAdsCampaign>(`/reenads/campaigns/${id}`);
}

export async function reenAdsUpdate(id: string, body: any) {
  return request(`/reenads/campaigns/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export async function reenAdsCreateStrategies(id: string, variantId?: string) {
  return request(`/reenads/campaigns/${id}/strategies`, {
    method: 'POST',
    body: JSON.stringify({ variantId }),
  });
}

export async function reenAdsPublish(id: string, body: {
  adAccountId?: string;
  pageId?: string;
  publishToMeta?: boolean;
  strategyId?: string;
  variantId?: string;
}) {
  return request(`/reenads/campaigns/${id}/publish`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/* ============ ReenManager ============ */

export interface SocialContentItem {
  id: string;
  prompt: string;
  imageUrl?: string;
  title?: string;
  placements?: string[];
  status: string;
  variants?: SocialContentVariant[];
  createdAt?: string;
}

export interface SocialContentVariant {
  id?: string;
  placement: string;
  preview?: string;
  caption?: string;
  cta?: string;
  hashtags?: string[];
  selected?: boolean;
}

export async function reenManagerGenerate(body: {
  prompt: string;
  imageUrl?: string;
  title?: string;
  placements?: ('feed' | 'story' | 'reel' | 'post' | 'all')[];
}) {
  return request('/reenmanager/content/generate', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function reenManagerList() {
  return request<SocialContentItem[]>('/reenmanager/content');
}

export async function reenManagerGet(id: string) {
  return request<SocialContentItem>(`/reenmanager/content/${id}`);
}

export async function reenManagerUpdate(id: string, body: any) {
  return request(`/reenmanager/content/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
}

export async function reenManagerPublish(id: string, body: {
  placements?: ('feed' | 'story' | 'reel' | 'post' | 'all')[];
  pageId?: string;
  instagramAccountId?: string;
}) {
  return request(`/reenmanager/content/${id}/publish`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}
