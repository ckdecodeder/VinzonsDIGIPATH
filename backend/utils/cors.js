/**
 * Shared CORS policy for every Express HTTP route, including API and uploads.
 * Allows configured origins, the production Vercel host, localhost, and private LAN IPs.
 */

const STATIC_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://localhost',
  'http://localhost',
  'https://digipath-zeta.vercel.app',
  'https://vinzons-digipath.vercel.app',
]);

function extraOriginsFromEnv() {
  const raw = process.env.CORS_ORIGINS?.trim() || process.env.CORS_ORIGIN?.trim();
  const origins = raw ? raw.split(',').map((origin) => origin.trim()).filter(Boolean) : [];
  const publicApiUrl = process.env.PUBLIC_API_URL?.trim();
  if (publicApiUrl) {
    try { origins.push(new URL(publicApiUrl).origin); } catch { /* ignore invalid URL */ }
  }
  return origins;
}

function isAllowedCorsOrigin(origin) {
  if (!origin) return true;

  if (STATIC_ORIGINS.has(origin)) return true;

  for (const extra of extraOriginsFromEnv()) {
    if (origin === extra) return true;
  }

  // Local dev — any localhost port
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;

  // Private LAN (office / store WiFi)
  if (/^https?:\/\/192\.168\.\d{1,3}\.\d{1,3}(:\d+)?$/i.test(origin)) return true;
  if (/^https?:\/\/10\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?$/i.test(origin)) return true;
  if (/^https?:\/\/172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}(:\d+)?$/i.test(origin)) return true;

  // Permissive override for explicit staging only
  if (process.env.CORS_ALLOW_ALL === '1') return true;

  return false;
}

function corsOriginCallback(origin, callback) {
  if (isAllowedCorsOrigin(origin)) {
    callback(null, origin || true);
    return;
  }

  console.warn(`CORS blocked for origin: ${origin}`);
  callback(null, false);
}

module.exports = {
  isAllowedCorsOrigin,
  corsOriginCallback,
};
