const BACKEND_PREFIXES = ['/api/', '/mcp', '/.well-known/'];

// Everything the backend answers itself, as opposed to the frontend build it also serves. Shared by
// the SPA fallback (staticFrontend.ts) and the rate limiter (rateLimit.ts) so the two can't
// disagree: a new backend route must live under one of these prefixes, or be added here.
export function isBackendPath(url: string): boolean {
  return BACKEND_PREFIXES.some((prefix) => url.startsWith(prefix));
}
