/**
 * Asks every few seconds, while the page is in front, whether The Conts' SKUs changed (2026-12-23, the user: "erp 改了价格，crm
 * 马上改"). `ask` takes what was last seen and answers what is seen now; a failed ask keeps the last. Coming back to the page asks at once.
 */
export const WATCH_MS = 10_000;

export function watchConts(ask: (seen: string | null) => Promise<string | null>, seen: string | null, atOnce = false): () => void {
  let asking = false;
  const run = async () => {
    if (asking || document.hidden) return;
    asking = true;
    try { seen = await ask(seen); } catch { /* asked again in a few seconds */ } finally { asking = false; }
  };
  const back = () => void run();
  const t = setInterval(back, WATCH_MS);
  document.addEventListener("visibilitychange", back);
  if (atOnce) back();
  return () => { clearInterval(t); document.removeEventListener("visibilitychange", back); };
}
