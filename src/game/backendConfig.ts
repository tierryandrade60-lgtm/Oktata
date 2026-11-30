interface HeroesPixelRuntimeConfig {
  backendUrl?: string;
}

declare global {
  interface Window {
    __HEROES_PIXEL_CONFIG__?: HeroesPixelRuntimeConfig;
  }
}

function normalizeHttpOrigin(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Resolves an optional remote backend origin for static HTML5 CDN builds
 * (e.g. CrazyGames / Poki ZIP hosting connecting to a standalone game server).
 * Returns `''` when using same-origin `/api/*` on integrated Node hosting.
 */
export function getBackendBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const runtimeOrigin = normalizeHttpOrigin(window.__HEROES_PIXEL_CONFIG__?.backendUrl);
    if (runtimeOrigin) {
      return runtimeOrigin;
    }
  }
  const envUrl =
    typeof import.meta !== 'undefined'
      ? (import.meta.env?.VITE_BACKEND_URL as string | undefined)
      : undefined;
  return normalizeHttpOrigin(envUrl) ?? '';
}

export function resolveBackendApiUrl(apiPath: string): string {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  const base = getBackendBaseUrl();
  return base ? `${base}${cleanPath}` : cleanPath;
}

export function getSocketServerUrl(): string {
  const configured = getBackendBaseUrl();
  if (configured) {
    return configured;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'http://localhost:3000';
}
