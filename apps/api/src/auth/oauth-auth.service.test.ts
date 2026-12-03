import { afterEach, describe, expect, it, vi } from 'vitest';
import { OAuthAuthService } from './oauth-auth.service';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('OAuthAuthService.authorizationUrl', () => {
  const service = new OAuthAuthService();

  it('creates a Google authorization URL with the verified email scopes and exact callback', () => {
    vi.stubEnv('WEB_URL', 'https://reenwhats-web.onrender.com');
    vi.stubEnv('GOOGLE_CLIENT_ID', 'google-client-id');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'google-client-secret');

    const url = new URL(service.authorizationUrl('google', 'state-token'));

    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://reenwhats-web.onrender.com/api/auth/oauth/google/callback',
    );
    expect(url.searchParams.get('scope')).toBe('openid email profile');
    expect(url.searchParams.get('state')).toBe('state-token');
  });

  it('uses the Meta app credentials as the Facebook Login fallback', () => {
    vi.stubEnv('WEB_URL', 'https://reenwhats-web.onrender.com');
    vi.stubEnv('FACEBOOK_APP_ID', '');
    vi.stubEnv('FACEBOOK_APP_SECRET', '');
    vi.stubEnv('META_APP_ID', 'meta-app-id');
    vi.stubEnv('META_APP_SECRET', 'meta-app-secret');

    const url = new URL(service.authorizationUrl('facebook', 'state-token'));

    expect(url.searchParams.get('client_id')).toBe('meta-app-id');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://reenwhats-web.onrender.com/api/auth/oauth/facebook/callback',
    );
    expect(url.searchParams.get('scope')).toBe('email,public_profile');
  });

  it('reports missing Google credentials instead of returning an unusable URL', () => {
    vi.stubEnv('WEB_URL', 'https://reenwhats-web.onrender.com');

    expect(() => service.authorizationUrl('google', 'state-token')).toThrow(
      /GOOGLE_CLIENT_ID/,
    );
  });
});
