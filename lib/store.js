// Pluggable shared state store for rate limits, deduplication, and channel preferences.
// Uses bounded in-memory Maps by default and supports zero-dependency Redis REST
// (REDIS_REST_URL + REDIS_REST_TOKEN) so stateless containers share state safely.

const DEFAULT_TIMEOUT_MS = 800;

export function createMemoryStore({ maxKeys = 10_000 } = {}) {
  const counters = new Map();
  const kv = new Map();

  function pruneExpired(map, now) {
    if (map.size <= maxKeys) return;
    for (const [k, v] of map) {
      if (v.expiresAt && v.expiresAt <= now) map.delete(k);
    }
    while (map.size > maxKeys) map.delete(map.keys().next().value);
  }

  return {
    shared: false,
    incrementWindow(key, windowMs, now = Date.now()) {
      const entry = counters.get(key);
      if (!entry || entry.expiresAt <= now) {
        counters.set(key, { count: 1, expiresAt: now + windowMs });
        pruneExpired(counters, now);
        return 1;
      }
      entry.count += 1;
      return entry.count;
    },
    get(key, now = Date.now()) {
      const entry = kv.get(key);
      if (!entry) return null;
      if (entry.expiresAt && entry.expiresAt <= now) {
        kv.delete(key);
        return null;
      }
      // Refresh LRU insertion order.
      kv.delete(key);
      kv.set(key, entry);
      return entry.value;
    },
    set(key, value, { ttlMs = 0, now = Date.now() } = {}) {
      kv.delete(key);
      kv.set(key, { value, expiresAt: ttlMs > 0 ? now + ttlMs : 0 });
      pruneExpired(kv, now);
      return true;
    },
    markOnce(key, ttlMs, now = Date.now()) {
      const existing = kv.get(key);
      if (existing && (!existing.expiresAt || existing.expiresAt > now)) return false;
      kv.set(key, { value: "1", expiresAt: ttlMs > 0 ? now + ttlMs : 0 });
      pruneExpired(kv, now);
      return true;
    }
  };
}

export function createRedisRestStore({ url, token, fetchImpl = fetch, prefix = "secondear", timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const baseUrl = String(url || "").replace(/\/+$/, "");
  const memoryFallback = createMemoryStore();
  if (!baseUrl || !token) return memoryFallback;

  async function pipeline(commands) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`${baseUrl}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(commands),
        signal: controller.signal
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    shared: true,
    async incrementWindow(key, windowMs, now = Date.now()) {
      const bucket = Math.floor(now / windowMs);
      const rKey = `${prefix}:win:${key}:${bucket}`;
      const results = await pipeline([
        ["INCR", rKey],
        ["PEXPIRE", rKey, String(windowMs), "NX"]
      ]);
      const val = Number(results?.[0]?.result);
      if (!Number.isFinite(val)) return memoryFallback.incrementWindow(key, windowMs, now);
      return val;
    },
    async get(key, now = Date.now()) {
      const results = await pipeline([["GET", `${prefix}:kv:${key}`]]);
      if (!results) return memoryFallback.get(key, now);
      const val = results[0]?.result;
      return val === null || val === undefined ? memoryFallback.get(key, now) : String(val);
    },
    async set(key, value, { ttlMs = 0, now = Date.now() } = {}) {
      memoryFallback.set(key, value, { ttlMs, now });
      const cmd = ttlMs > 0
        ? ["SET", `${prefix}:kv:${key}`, String(value), "PX", String(ttlMs)]
        : ["SET", `${prefix}:kv:${key}`, String(value)];
      await pipeline([cmd]);
      return true;
    },
    async markOnce(key, ttlMs, now = Date.now()) {
      if (!memoryFallback.markOnce(key, ttlMs, now)) return false;
      const results = await pipeline([
        ["SET", `${prefix}:once:${key}`, "1", "PX", String(ttlMs), "NX"]
      ]);
      if (!results) return true;
      return results[0]?.result === "OK";
    }
  };
}

export function createDefaultStore({ env = process.env, fetchImpl = fetch } = {}) {
  const url = env.REDIS_REST_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.REDIS_REST_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return createRedisRestStore({ url, token, fetchImpl });
  return createMemoryStore();
}
