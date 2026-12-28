// Quote settings is one document of ~1.7 MB, most of it the Master list. Copying and comparing the whole of it at every
// letter typed is what made editing slow (2026-12-28, the user: "要改东西的时候很慢"): an edit copies only the parts it touches,
// and a part nobody touched is known to be the same without being read.
type Cfg = Record<string, unknown>;

const copy = <T,>(v: T): T => (v && typeof v === "object" ? (JSON.parse(JSON.stringify(v)) as T) : v);

/**
 * `fn` edits what reads as a full copy of the settings; the original is never changed. A part (packages, catalog, doc …) is
 * copied when `fn` first reaches it, the others are the original's own. `sync` (the prices that follow the Master list) runs
 * only when the room types or the Master list were reached.
 */
export function editCfg<C extends object>(cfg: C, fn: (c: C) => void, sync?: (c: C) => void): C {
  const next = { ...cfg } as unknown as Cfg, reached = new Set<string>();
  const part = (k: string) => {
    if (!reached.has(k)) { reached.add(k); next[k] = copy(next[k]); }
    return next[k];
  };
  fn(new Proxy(next, {
    get: (t, k) => (typeof k === "string" && Object.prototype.hasOwnProperty.call(t, k) ? part(k) : Reflect.get(t, k)),
    set: (t, k, v) => { if (typeof k === "string") reached.add(k); return Reflect.set(t, k, v); },
  }) as unknown as C);
  if (sync && (reached.has("packages") || reached.has("catalog"))) { part("packages"); sync(next as unknown as C); }
  return next as unknown as C;
}

/** Whether a part of the settings differs from what was published; the same two parts are compared once. */
export function cfgDiffer() {
  const seen = new Map<string, { a: unknown; b: unknown; differs: boolean }>();
  return (key: string, a: unknown, b: unknown): boolean => {
    if (a === b) return false;
    const hit = seen.get(key);
    if (hit && hit.a === a && hit.b === b) return hit.differs;
    const differs = JSON.stringify(a) !== JSON.stringify(b);
    seen.set(key, { a, b, differs });
    return differs;
  };
}

/** The published settings, read once for as long as they are the same text. */
export function savedReader() {
  let text: string | null = null, value: Cfg = {};
  return (json: string): Cfg => {
    if (json !== text) { value = JSON.parse(json) as Cfg; text = json; }
    return value;
  };
}
