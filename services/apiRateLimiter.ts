/**
 * services/apiRateLimiter.ts
 * Simple sliding-window rate limiter keyed by API key id.
 * No external deps — uses an in-memory Map that resets every minute.
 */

interface Window {
  count: number;
  windowStart: number;
}

const windows = new Map<number, Window>();

export function checkRateLimit(keyId: number, limitPerMin: number): { allowed: boolean; remaining: number; resetInMs: number } {
  const now = Date.now();
  const windowMs = 60_000;

  let win = windows.get(keyId);
  if (!win || now - win.windowStart >= windowMs) {
    win = { count: 0, windowStart: now };
    windows.set(keyId, win);
  }

  const resetInMs = windowMs - (now - win.windowStart);

  if (win.count >= limitPerMin) {
    return { allowed: false, remaining: 0, resetInMs };
  }

  win.count++;
  return { allowed: true, remaining: limitPerMin - win.count, resetInMs };
}