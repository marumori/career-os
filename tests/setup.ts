// In-memory Web Storage so the real storage modules run under Node.
class MemoryStorage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return Array.from(this.m.keys())[i] ?? null; }
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}
const g = globalThis as unknown as { localStorage: MemoryStorage; sessionStorage: MemoryStorage };
g.localStorage = new MemoryStorage();
g.sessionStorage = new MemoryStorage();

import { beforeEach } from 'vitest';
beforeEach(() => {
  g.localStorage.clear();
  g.sessionStorage.clear();
});
