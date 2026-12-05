// Safe server-side short-link expander with SSRF protection.
import dns from "node:dns/promises";
import net from "node:net";

export const SHORTENERS = new Set([
  "bit.ly", "tinyurl.com", "t.co", "cutt.ly", "rb.gy", "is.gd",
  "shorturl.at", "ow.ly", "goo.su", "rebrand.ly", "surl.li", "tiny.cc"
]);

const URL_RE = /(?:https?:\/\/)?(?:www\.)?([a-z0-9-]+\.[a-z]{2,}(?:\/[^\s<>"')\]]*)?)/gi;
const MAX_URLS = 3;
const MAX_HOPS = 3;
const TIMEOUT_MS = 1200;

/** True when an IPv4/IPv6 address is private, loopback, link-local, or reserved. */
export function isPrivateIp(ip) {
  const clean = String(ip || "").toLowerCase().replace(/^::ffff:/, "");
  if (net.isIPv4(clean)) {
    const [a, b] = clean.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean === "::1" || clean === "::") return true;
    if (/^(fc|fd|fe[89ab]|ff)/.test(clean)) return true;
    return false;
  }
  return true;
}

/** Check protocol, hostname, and DNS resolution so internal/metadata hosts are never fetched. */
export async function isSafePublicUrl(rawUrl, lookupImpl = dns.lookup) {
  let u;
  try { u = new URL(rawUrl); } catch { return false; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || /\.(local|internal|localhost)$/.test(host)) return false;
  if (net.isIP(host)) return !isPrivateIp(host);
  try {
    const records = await lookupImpl(host, { all: true });
    return Array.isArray(records) && records.length > 0 && records.every(r => !isPrivateIp(r.address));
  } catch {
    return false;
  }
}

/** Extract shortened URLs from text (adding https:// when omitted). */
export function extractShortUrls(text) {
  const found = [];
  const seen = new Set();
  for (const m of String(text || "").matchAll(URL_RE)) {
    const cleaned = m[0].replace(/[.,!?;:]+$/, "");
    const raw = /^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`;
    try {
      const u = new URL(raw);
      const host = u.hostname.toLowerCase().replace(/^www\./, "");
      if (SHORTENERS.has(host) && !seen.has(u.href)) {
        seen.add(u.href);
        found.push(u.href);
        if (found.length >= MAX_URLS) break;
      }
    } catch { /* ignore invalid */ }
  }
  return found;
}

/**
 * Resolve shortened links safely (max 3 hops, manual redirect, SSRF-checked).
 * Never throws; returns [] if offline, blocked, or timed out.
 */
export async function expandShortLinks(text, deps = {}) {
  const urls = extractShortUrls(text);
  if (!urls.length) return [];
  const fetchImpl = deps.fetchImpl || (process.env.NODE_ENV === "test" ? null : fetch);
  if (!fetchImpl) return [];
  const lookupImpl = deps.lookupImpl || dns.lookup;
  const timeoutMs = deps.timeoutMs || TIMEOUT_MS;

  const resolveOne = async startUrl => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    timer.unref?.();
    let current = startUrl;
    const probeRedirect = async url => {
      for (const method of ["HEAD", "GET"]) {
        try {
          const res = await fetchImpl(url, { method, redirect: "manual", signal: controller.signal });
          if (method === "GET") res.body?.cancel?.();
          const loc = res.headers?.get?.("location");
          if (res.status >= 300 && res.status < 400 && loc) return loc;
          // Retry with GET when shorteners reject HEAD or hide redirects on HEAD.
          if (method === "HEAD" && (res.status >= 400 || !loc)) continue;
          return null;
        } catch {
          if (method === "GET") return null;
        }
      }
      return null;
    };
    try {
      for (let hop = 0; hop < MAX_HOPS; hop++) {
        if (!(await isSafePublicUrl(current, lookupImpl))) return null;
        const loc = await probeRedirect(current);
        if (loc) {
          current = new URL(loc, current).href;
          continue;
        }
        return current !== startUrl ? { short: startUrl, resolved: current } : null;
      }
      return current !== startUrl && (await isSafePublicUrl(current, lookupImpl)) ? { short: startUrl, resolved: current } : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const results = await Promise.all(urls.map(resolveOne));
  return results.filter(Boolean);
}
