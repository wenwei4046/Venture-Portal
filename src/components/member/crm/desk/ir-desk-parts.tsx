"use client";
/** The desktop CRM's pieces in IR's own look (desk-root.module.css › IR'S OWN LOOK ON THE DESKTOP CRM draws the glass). */
import { useState, type CSSProperties, type ReactNode } from "react";
import { BTN, TIGHT } from "./overview-parts";
import { isoOf, scaled } from "./vm/adschart";

/** A glass card. */
export function IrCard({ children, pad = "20px 24px" }: { children: ReactNode; pad?: string }) {
  return <section data-ir-card="" style={{ flex: "none", minWidth: 0, boxSizing: "border-box", padding: pad, display: "flex", flexDirection: "column", borderRadius: "18px", background: "var(--crm-card)" }}>{children}</section>;
}
/** A card's title and the way to the page it is about. */
export function IrTitle({ title, go, goLabel }: { title: string; go?: () => void; goLabel?: string }) {
  return (
    <div style={{ display: "flex", alignItems: "baseline", paddingBottom: "8px" }}>
      <h2 style={{ margin: 0, font: `600 18px ${TIGHT}`, color: "var(--crm-ink)" }}>{title}</h2>
      {go && <button type="button" onClick={go} style={{ ...BTN, marginLeft: "auto", padding: "4px 0", font: "600 13px Inter, sans-serif", color: "var(--crm-rust)" }}>{goLabel} ›</button>}
    </div>
  );
}
/** One of a few, side by side. */
export function IrSegs({ label, items }: { label: string; items: { label: string; on: boolean; pick: () => void }[] }) {
  return (
    <div role="group" aria-label={label} style={{ height: "36px", padding: "3px", boxSizing: "border-box", borderRadius: "11px", background: "var(--crm-field)", display: "flex", gap: "2px", font: "500 13px Inter, sans-serif" }}>
      {items.map(s => <button key={s.label} type="button" onClick={s.pick} aria-pressed={s.on} style={{ ...BTN, padding: "0 14px", borderRadius: "8px", font: "inherit", whiteSpace: "nowrap", background: s.on ? "var(--crm-card)" : "transparent", color: s.on ? "var(--crm-ink)" : "var(--crm-muted)" }}>{s.label}</button>)}
    </div>
  );
}

export const WORDS = "var(--crm-muted)";
export const NUM: CSSProperties = { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
export const CUT: CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
/** A table's head: words, never capitals, on a hairline. */
export const IR_HEAD: CSSProperties = { minHeight: "34px", font: "400 13px Inter, sans-serif", color: WORDS, borderBottom: "1px solid var(--crm-rule)", whiteSpace: "nowrap" };

/** The figure a page is about: its word, then the figure large. RM stands small in the main colour. */
export function IrBig({ label, value, unit, under }: { label: ReactNode; value: string; unit?: string; under?: ReactNode }) {
  const rm = /^RM\s*/.test(value), v = value.replace(/^RM\s*/, "");
  return (<>
    <span style={{ font: "400 14px Inter, sans-serif", color: WORDS }}>{label}</span>
    <span style={{ ...NUM, display: "flex", alignItems: "baseline", gap: "8px", font: `400 ${v.length > 11 ? 42 : 54}px/1.1 ${TIGHT}`, letterSpacing: "-0.04em", color: "var(--crm-ink)" }}>
      {rm && <span style={{ font: `500 22px ${TIGHT}`, letterSpacing: 0, color: "var(--crm-rust)" }}>RM</span>}<span data-ir-figure="">{v}{unit && <span style={{ fontSize: ".45em", letterSpacing: 0, marginLeft: "3px" }}>{unit}</span>}</span>
    </span>
    {under && <span style={{ font: "500 14px Inter, sans-serif", color: WORDS }}>{under}</span>}
  </>);
}

/** One figure day by day: the pointer says the day it is on; the days still to come are left out. */
export function IrDays({ name, days, values, say }: { name: string; days: { iso: string; label: string }[]; values: (number | null)[]; say: (v: number | null) => string }) {
  const [at, setAt] = useState<number | null>(null);
  const today = isoOf(Date.now()), past = days.filter(d => d.iso <= today).length, n = past || days.length, H = 96;
  const s = scaled(values.slice(0, n)), x = (i: number) => (n <= 1 ? 50 : (i / (n - 1)) * 100), y = (v: number) => 8 + (1 - v) * (H - 14);
  let d = "", pen = false;
  s.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(i).toFixed(2)} ${y(v).toFixed(1)}`; pen = true; });
  const whole = n > 1 && s.every(v => v != null), on = at != null && at < n ? at : null, dot = on ?? n - 1;
  return (
    <div data-ir-days="" style={{ marginTop: "14px" }}>
      <div style={{ position: "relative", height: `${H}px`, borderBottom: "1px solid var(--crm-rule)" }} onMouseLeave={() => setAt(null)}
        onMouseMove={e => { const r = e.currentTarget.getBoundingClientRect(); setAt(n <= 1 || !r.width ? 0 : Math.max(0, Math.min(n - 1, Math.round(((e.clientX - r.left) / r.width) * (n - 1))))); }}>
        <svg role="img" aria-label={`${name} by day`} viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {whole && <path d={`${d}L100 ${H}L0 ${H}Z`} fill="var(--crm-rust)" opacity=".13" />}
          <path d={d} fill="none" stroke="var(--crm-rust)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {s[dot] != null && <span aria-hidden style={{ position: "absolute", left: `${x(dot)}%`, top: `${y(s[dot]!)}px`, width: "8px", height: "8px", margin: "-4px 0 0 -4px", borderRadius: "50%", background: "var(--crm-rust)" }} />}
      </div>
      <div style={{ ...NUM, display: "flex", justifyContent: "space-between", paddingTop: "8px", font: "400 12.5px Inter, sans-serif", color: WORDS }}>
        <span>{days[0]?.label}</span>{on != null && <span style={{ fontWeight: 600, color: "var(--crm-ink)" }}>{days[on].label}: {say(values[on])}</span>}<span>{n > 1 ? days[n - 1]?.label : ""}</span>
      </div>
    </div>
  );
}

/** One thing among others: its name, a bar of its share, the count and the share in words. */
export function IrShare({ label, color, share, n, pct, open }: { label: ReactNode; color: string; share: number; n: ReactNode; pct?: string; open?: () => void }) {
  const row: CSSProperties = { ...BTN, ...NUM, width: "100%", display: "grid", gridTemplateColumns: `minmax(0,152px) minmax(0,1fr) 44px${pct === undefined ? "" : " 40px"}`, alignItems: "center", gap: "12px", minHeight: "40px", padding: 0, font: "400 14px Inter, sans-serif", color: "var(--crm-ink)" };
  const body = <>
    <span style={CUT}>{label}</span>
    <span aria-hidden style={{ width: `${Math.max(share ? 4 : 1, Math.min(100, share * 100))}%`, height: "10px", borderRadius: "5px", background: share ? color : "var(--crm-rule)" }} />
    <span style={{ textAlign: "right", fontWeight: 600 }}>{n}</span>{pct !== undefined && <span style={{ textAlign: "right", fontSize: "13px", color: WORDS }}>{pct}</span>}
  </>;
  return open ? <button type="button" onClick={open} className="crm4a-row" style={row}>{body}</button> : <div style={{ ...row, cursor: "default" }}>{body}</div>;
}
