/**
 * A rate drawn with its count: "3 (25%)" — the count at the figure's size, the % smaller and lighter beside it (the owner,
 * 2026-12-08: "数字大， %小点"). The figures stay strings ("3 (25%)") in the view models; only drawing splits them.
 */
import type { CSSProperties } from "react";

const COUNT_PCT = /^(.+?) \(([^()]+%)\)$/;

/** "3 (25%)" → { n: "3", pct: "25%" }; anything else → null. */
export function splitCntPct(s: string): { n: string; pct: string } | null {
  const m = COUNT_PCT.exec(s ?? "");
  return m ? { n: m[1], pct: m[2] } : null;
}

/** Ads performance's way of writing a %: Appt rate and Show-up whole, the rest to one decimal. */
export function tidyPct(p: string, id: string): string {
  if (!/%$/.test(p)) return p;
  return id === "showrate" || id === "apptrate" ? `${Math.round(parseFloat(p))}%` : p.replace(/(\.\d)\d%$/, "$1%");
}

/** A cell's text tidied: "1 (50.00%)" → "1 (50%)" for a rate column, "50.00%" → "50%". The count is never parsed as the %. */
export function tidyCell(v: string, id: string): string {
  const s = splitCntPct(v);
  if (s) return `${s.n} (${tidyPct(s.pct, id)})`;
  return tidyPct(v, id);
}

const SMALL: CSSProperties = { fontSize: "0.78em", fontWeight: 400, opacity: 0.62, marginLeft: "0.25em" };

/** Draws "3 (25%)" as a big 3 and a small (25%); any other text as it is. */
export function CntPct({ text }: { text: string }) {
  const s = splitCntPct(text);
  if (!s) return <>{text}</>;
  return <>{s.n}<span data-cnt-pct="" style={SMALL}>({s.pct})</span></>;
}
