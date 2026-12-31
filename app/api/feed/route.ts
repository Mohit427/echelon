/**
 * Reads a feed address for the watcher when the browser may not (no CORS header on the other side).
 * Returns the text as it came. On the hosted site only public addresses are read, so it cannot be used
 * to look inside a private network; on a laptop it can also read a feed on the same machine or room network.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { z } from "zod";
import { json, rateLimit, TIMEOUT_MS } from "@/lib/server/guard";

const Input = z.object({ url: z.url({ protocol: /^https?$/ }).max(2000) });
const MAX_BYTES = 5 * 1024 * 1024;
const HOSTED = Boolean(process.env.VERCEL);

function isPrivate(ip: string): boolean {
  const v4 = ip.replace(/^::ffff:/i, "");
  if (isIP(v4) === 4) {
    const [a, b] = v4.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168);
  }
  return !/^[23]/.test(ip);
}

export async function POST(req: Request) {
  const limited = rateLimit(req);
  if (limited) return limited;
  const parsed = Input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json(req, { error: "Give a web address that starts with http:// or https://." }, { status: 400 });
  const url = new URL(parsed.data.url);
  try {
    if (HOSTED) {
      const ips = await lookup(url.hostname.replace(/^\[|\]$/g, ""), { all: true });
      if (ips.some((x) => isPrivate(x.address))) return json(req, { error: "That address is on a private network, so it was not read." }, { status: 400 });
    }
    // A redirect could lead anywhere, so it is not followed.
    const res = await fetch(url, { redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok || !res.body) return json(req, { error: res.status >= 300 && res.status < 400 ? "That address sends readers somewhere else. Give the final address." : `That address answered ${res.status}.` }, { status: 502 });
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += c.length;
      if (size > MAX_BYTES) return json(req, { error: "That feed is over 5 MB." }, { status: 413 });
      chunks.push(c);
    }
    return new Response(Buffer.concat(chunks), { headers: { "content-type": /csv|json/.exec(res.headers.get("content-type") ?? "") ? res.headers.get("content-type")! : "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  } catch {
    return json(req, { error: "That address could not be reached." }, { status: 502 });
  }
}
