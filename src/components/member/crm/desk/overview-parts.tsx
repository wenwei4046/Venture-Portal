"use client";
/** What both drawings of the desktop Overview share (DeskOverview.tsx, IrDeskOverview.tsx): a figure's press, the Replies cell, a table's added columns. */
import { Fragment, type CSSProperties } from "react";
import { ReplyBar } from "../shared/reply-bar";
import type { DeskOverview as OV } from "./vm/overview";

export const TIGHT = "var(--font-display-rv), 'Inter Tight', Inter, sans-serif";
export const BTN: CSSProperties = { border: 0, background: "transparent", font: "inherit", color: "inherit", cursor: "pointer", textAlign: "left", margin: 0, boxSizing: "border-box" };
export const HEAD: CSSProperties = { display: "grid", padding: "8px 0", font: "500 11px Inter, sans-serif", letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--crm-faint)", borderBottom: "1px solid var(--crm-rule)" };
export const ROW: CSSProperties = { ...BTN, width: "100%", display: "grid", alignItems: "center", minHeight: "46px", font: "400 14px Inter, sans-serif", fontVariantNumeric: "tabular-nums", color: "var(--crm-ink)", borderBottom: "1px solid var(--crm-rule-soft)" };
export const R: CSSProperties = { textAlign: "right" };
/** An ad's Leads / Appt that open their customers (2026-11-27): their own press, never the row's fold. */
export const figPress = (open: (() => void) | undefined, what: string) => !open ? {} : {
  role: "button" as const, tabIndex: 0, title: `Click to see these ${what}`,
  onClick: (e: { stopPropagation(): void }) => { e.stopPropagation(); open(); },
  onKeyDown: (e: { key: string; preventDefault(): void; stopPropagation(): void }) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); open(); } } };
export const figLink = (open: (() => void) | undefined): CSSProperties => (open ? { cursor: "pointer", textDecoration: "underline", textUnderlineOffset: "3px", textDecorationColor: "var(--crm-faint-2)" } : {});
/** The Replies cell: after our template, replied (cyan) · no reply (yellow) — 2026-11-28. */
export function Replies({ a }: { a: OV["ads"][number] }) {
  return <span style={{ minWidth: 0, overflow: "hidden", paddingLeft: "16px" }}><ReplyBar replied={a.replied} noReply={a.noReply} appt={a.tplAppt} won={a.tplWon} openReplied={a.openReplied} openNoReply={a.openNoReply} openAppt={a.openTplAppt} openWon={a.openTplWon} compact bar={40} /></span>;
}

/**
 * An added column's head: its name and × to take it off (the owner, 2026-11-17: "此外是 + 数据，不是替换").
 */
export function ColHead({ c }: { c: OV["adCol"]["cols"][number] }) {
  return (
    <div data-ov-col={c.key} style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: "4px", minWidth: 0 }}>
      <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.label}</span>
      <button type="button" onClick={c.remove} aria-label={`Remove ${c.label}`} title={`Remove ${c.label}`}
        style={{ ...BTN, flex: "none", padding: 0, width: "14px", height: "14px", display: "grid", placeItems: "center", font: "400 12px/1 Inter, sans-serif", color: "var(--crm-faint)" }}>×</button>
    </div>
  );
}

/** The table's "+": the metrics not yet added, the CRM's then Meta Ads'; clicking outside closes the list. */
export function ColAdd({ c }: { c: OV["adCol"] }) {
  const groups = [...new Set(c.options.map(x => x.group))];
  return (
    <div data-ov-add="" style={{ position: "relative", display: "flex", justifyContent: "flex-end" }}>
      {c.options.length > 0 && <button type="button" onClick={c.toggle} aria-haspopup="listbox" aria-expanded={c.open} aria-label="Add a column" title="Add a column"
        style={{ ...BTN, padding: 0, width: "22px", height: "22px", borderRadius: "50%", display: "grid", placeItems: "center", font: "500 15px/1 Inter, sans-serif", background: c.open ? "var(--crm-ink)" : "var(--crm-field)", color: c.open ? "var(--crm-on)" : "var(--crm-ink)" }}>+</button>}
      {c.open && (<>
        <div onClick={c.close} style={{ position: "fixed", inset: 0, zIndex: 19 }} />
        <div role="listbox" aria-label="Add a column" style={{ position: "absolute", top: "calc(100% + 6px)", right: 0, zIndex: 20, minWidth: "190px", maxHeight: "360px", overflowY: "auto", padding: "6px", borderRadius: "10px", background: "var(--crm-card)", boxShadow: "0 8px 24px rgba(42,22,12,.18)",
          display: "flex", flexDirection: "column", textTransform: "none", letterSpacing: 0 }}>
          {groups.map(g => (
            <Fragment key={g}>
              <div style={{ padding: "8px 10px 4px", font: "600 10.5px Inter, sans-serif", letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--crm-faint)" }}>{g}</div>
              {c.options.filter(x => x.group === g).map(x => (
                <button key={x.label} type="button" role="option" aria-selected={false} onClick={x.pick}
                  style={{ ...BTN, padding: "8px 10px", borderRadius: "6px", font: "500 13px Inter, sans-serif", color: "var(--crm-ink)" }} className="crm4a-row">{x.label}</button>
              ))}
            </Fragment>
          ))}
        </div>
      </>)}
    </div>
  );
}
