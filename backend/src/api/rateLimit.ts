import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance } from 'fastify';
import { isBackendPath } from './backendPaths.js';

export const RATE_LIMIT_MAX = 100;

// Global floor across the whole API surface — the MCP discovery/tool-call routes have no rate
// limiting of their own otherwise. BetterAuth's own limiter separately covers /api/auth/*
// (including the MCP OAuth register/authorize/token endpoints, all under /api/auth/mcp/*).
//
// The frontend build is exempt: @fastify/static registers one route per file, so each page load
// used to spend dozens of requests of this quota on JS/fonts, and a handful of quick reloads was
// enough to get a 429 on the session check (found 2026-12-29). Matched on the route pattern, not
// the raw URL, so an oddly encoded path can't dodge the limit.
export async function registerRateLimit(app: FastifyInstance): Promise<void> {
  await app.register(rateLimit, {
    global: true,
    max: RATE_LIMIT_MAX,
    timeWindow: '1 minute',
    allowList: (request) => !isBackendPath(request.routeOptions.url ?? request.url),
  });
}
