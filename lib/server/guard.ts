/**
 * Shared guards for the API routes: a per-IP rate limit (in memory, plus a cookie
 * throttle so one browser cannot hammer a cold instance), a SHA-256 keyed cache,
 * and a time limit on every outside call.
 */
import { createHash } from "node:crypto";

export const TIMEOUT_MS = 8000;
const WINDOW_MS = 60_000;
const PER_WINDOW = 20;

const hits = new Map<string, number[]>();

export function sha256(input: string | Uint8Array): string {
  return createHash("sha256").update(input).digest("hex");
}

function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

/** Returns a 429 response when the caller is over the limit, else null. */
export function rateLimit(req: Request): Response | null {
  const now = Date.now();
  const ip = clientIp(req);
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  const cookie = /(?:^|;\s*)ec_rl=(\d+)\.(\d+)/.exec(req.headers.get("cookie") ?? "");
  const cookieCount = cookie && now - Number(cookie[1]) < WINDOW_MS ? Number(cookie[2]) : 0;
  if (recent.length >= PER_WINDOW || cookieCount >= PER_WINDOW) {
    return Response.json({ error: "Too many checks in the last minute. Wait a minute, then try again." }, { status: 429, headers: { "retry-after": "60" } });
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.delete(hits.keys().next().value!);
  return null;
}

/** Cookie that counts this browser's calls in the current window. */
export function throttleCookie(req: Request): string {
  const now = Date.now();
  const m = /(?:^|;\s*)ec_rl=(\d+)\.(\d+)/.exec(req.headers.get("cookie") ?? "");
  const fresh = !m || now - Number(m[1]) >= WINDOW_MS;
  const start = fresh ? now : Number(m![1]);
  const count = fresh ? 1 : Number(m![2]) + 1;
  return `ec_rl=${start}.${count}; Path=/api; Max-Age=60; HttpOnly; SameSite=Strict`;
}

/** Small LRU cache keyed by the SHA-256 of the input. */
export class Cache<T> {
  private map = new Map<string, T>();
  constructor(private max = 300) {}
  get(key: string): T | undefined {
    const v = this.map.get(key);
    if (v !== undefined) {
      this.map.delete(key);
      this.map.set(key, v);
    }
    return v;
  }
  set(key: string, v: T) {
    this.map.set(key, v);
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value!);
  }
}

export function json(req: Request, body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("set-cookie", throttleCookie(req));
  headers.set("cache-control", "no-store");
  return Response.json(body, { ...init, headers });
}
