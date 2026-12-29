// Production sits behind a reverse proxy (docs/STROYPLANT_SPEC.md section 14), so the socket address
// is the proxy's. Only an X-Forwarded-For relayed by one of these addresses is believed. Private
// ranges rather than the proxy's own container IP, which changes on every network recreate. Shared by
// Fastify (request.ip, the rate-limit key) and BetterAuth's limiter so both see the same client.
//
// The client is the rightmost address that isn't listed here. With a CDN in front of the reverse
// proxy, that is the CDN's address unless the reverse proxy itself restores the real one.
export const TRUSTED_PROXIES = ['127.0.0.1', '::1', '10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16'];
