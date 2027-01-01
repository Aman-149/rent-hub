/**
 * In-memory sliding-window limiter. Counts reset when the server restarts and
 * are not shared between instances.
 */
export class RateLimiter {
  private log = new Map<string, number[]>();

  constructor(private readonly limit: number, private readonly windowMs: number) {
    // Drop stale entries so the map does not grow without bound.
    setInterval(() => {
      for (const key of this.log.keys()) {
        const recent = this.recent(key);
        if (recent.length) this.log.set(key, recent);
        else this.log.delete(key);
      }
    }, windowMs).unref();
  }

  private recent(key: string) {
    const now = Date.now();
    return (this.log.get(key) || []).filter(t => now - t < this.windowMs);
  }

  /** Records an attempt. Returns false, recording nothing, once the limit is reached. */
  allow(key: string): boolean {
    const recent = this.recent(key);
    if (recent.length >= this.limit) return false;
    this.log.set(key, [...recent, Date.now()]);
    return true;
  }

  /** Takes back the latest attempt. */
  undo(key: string) {
    this.log.set(key, this.recent(key).slice(0, -1));
  }

  reset(key: string) {
    this.log.delete(key);
  }
}
