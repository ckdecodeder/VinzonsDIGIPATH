const { normalizeText } = require('./helpers');

const rateLimitBuckets = new Map();
const MAX_BUCKETS = 5000;
let lastSweepAt = 0;

const recordHit = (key, windowMs, now) => {
  const existing = rateLimitBuckets.get(key);
  const bucket = !existing || now > existing.resetAt
    ? { count: 0, resetAt: now + windowMs }
    : existing;
  bucket.count += 1;
  // Refresh insertion order so eviction drops oldest keys first.
  rateLimitBuckets.delete(key);
  rateLimitBuckets.set(key, bucket);

  if (rateLimitBuckets.size > MAX_BUCKETS) {
    if (now - lastSweepAt >= 60_000) {
      lastSweepAt = now;
      for (const [bucketKey, item] of rateLimitBuckets.entries()) {
        if (now > item.resetAt) rateLimitBuckets.delete(bucketKey);
      }
    }
    while (rateLimitBuckets.size > MAX_BUCKETS) {
      const oldestKey = rateLimitBuckets.keys().next().value;
      if (oldestKey === undefined) break;
      rateLimitBuckets.delete(oldestKey);
    }
  }
  return bucket;
};

const createRateLimiter = ({ windowMs, max, keyPrefix, keyGenerator, ipMax }) => (req, res, next) => {
  const now = Date.now();
  const rawIdentity = keyGenerator
    ? keyGenerator(req)
    : (typeof req.body?.username === 'string' ? normalizeText(req.body.username) : (typeof req.body?.deviceId === 'string' ? normalizeText(req.body.deviceId) : ''));
  const identity = typeof rawIdentity === 'string' ? rawIdentity : '';
  const checks = [
    { bucket: recordHit(`${keyPrefix}:${req.ip}:${identity}`, windowMs, now), limit: max },
  ];
  if (ipMax && identity) {
    checks.push({ bucket: recordHit(`${keyPrefix}:ip:${req.ip}`, windowMs, now), limit: ipMax });
  }
  const exceeded = checks.find(({ bucket, limit }) => bucket.count > limit);
  if (exceeded) {
    const retryAfter = Math.max(1, Math.ceil((exceeded.bucket.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(retryAfter));
    return res.status(429).json({ message: 'Too many requests. Please wait before trying again.' });
  }
  next();
};

const loginLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20, ipMax: 40, keyPrefix: 'login' });
const trackingLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 80, keyPrefix: 'tracking', keyGenerator: () => '' });
const deviceLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 300, keyPrefix: 'device' });
// Preview traffic has its own budget; 15–25 FPS must not exhaust control requests.
const streamFrameLimiter = createRateLimiter({ windowMs: 1000, max: 30, keyPrefix: 'stream-frame', keyGenerator: (req) => req.streamDeviceId || '' });

module.exports = { createRateLimiter, loginLimiter, trackingLimiter, deviceLimiter, streamFrameLimiter, _rateLimitBuckets: rateLimitBuckets };
