// Response headers that make the browser refuse common attacks.
//
// The web app is plain files from Vite's build: scripts and styles come only
// from our own origin, images also from data: URLs (favicon, signatures). React
// sets style props through the DOM, which a CSP does not restrict.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export function securityHeaders(req, res, next) {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    // Share links carry their token in the path, so no page sends its address on.
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=15552000');
  if (req.path.startsWith('/api')) {
    // Answers hold personal data and front-desk computers are shared: never store them.
    res.set('Cache-Control', 'no-store');
  } else {
    res.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  }
  next();
}

// TRUST_PROXY: behind a reverse proxy, how many proxies sit in front of the
// server ("1"), or "true"/"loopback"/an address. Without it req.ip is the
// proxy's address and every visitor would share one sign-in limit.
export function trustProxySetting(value) {
  if (!value) return false;
  if (value === 'true' || value === 'false') return value === 'true';
  return /^\d+$/.test(value) ? Number(value) : value;
}
