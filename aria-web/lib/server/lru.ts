// SERVER ONLY. A tiny in-memory cache: keeps the most recently used `max` entries, each for `ttlMs`.
// (A Map remembers insertion order, so the first key is always the least recently used one.)
export class LruCache<V> {
  private map = new Map<string, { value: V; expires: number }>();
  constructor(private max: number, private ttlMs: number) {}

  get(key: string): V | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expires < Date.now()) {
      this.map.delete(key);
      return undefined;
    }
    // Move to the "recently used" end.
    this.map.delete(key);
    this.map.set(key, hit);
    return hit.value;
  }

  set(key: string, value: V, ttlMs = this.ttlMs) {
    this.map.delete(key);
    this.map.set(key, { value, expires: Date.now() + ttlMs });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }
}

// Keep one cache per name across hot reloads in dev.
export function sharedCache<V>(name: string, max: number, ttlMs: number): LruCache<V> {
  const g = globalThis as unknown as Record<string, LruCache<V> | undefined>;
  const key = `__aria_cache_${name}`;
  if (!g[key]) g[key] = new LruCache<V>(max, ttlMs);
  return g[key]!;
}
