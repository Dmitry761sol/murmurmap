// A small in-memory cache with a time to live, one request in flight per key, and stale answers when the source
// fails. Per server process: enough for one site on one box.

interface Entry<T> {
  value: T;
  at: number;
  ttl: number;
}

export class TtlCache<T> {
  private map = new Map<string, Entry<T>>();
  private inflight = new Map<string, Promise<T>>();
  constructor(private max = 500) {}

  get(key: string): T | undefined {
    const e = this.map.get(key);
    return e && Date.now() - e.at < e.ttl ? e.value : undefined;
  }

  set(key: string, value: T, ttl: number) {
    this.map.delete(key);
    this.map.set(key, { value, at: Date.now(), ttl });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value as string);
  }

  /** The cached value while fresh; otherwise run fn once (callers share it). If fn fails, the last value, stale. */
  async wrap(key: string, ttl: number, fn: () => Promise<T>): Promise<{ value: T; cached: boolean; stale: boolean }> {
    const hit = this.map.get(key);
    if (hit && Date.now() - hit.at < hit.ttl) return { value: hit.value, cached: true, stale: false };
    let p = this.inflight.get(key);
    if (!p) {
      p = fn().finally(() => this.inflight.delete(key));
      this.inflight.set(key, p);
    }
    try {
      const value = await p;
      this.set(key, value, ttl);
      return { value, cached: false, stale: false };
    } catch (e) {
      if (hit) return { value: hit.value, cached: true, stale: true };
      throw e;
    }
  }
}
