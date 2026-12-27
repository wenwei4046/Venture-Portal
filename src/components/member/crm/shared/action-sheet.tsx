"use client";

import { useEffect, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { typePx } from "./type";
import { useBackCloses } from "./back";

/**
 * A small bottom sheet of choices — a title, a line under it, and its buttons (the owner, 2026-10-14: after Book visit
 * the Team chat's ⋮ › Appointment "無法修改 & cancel 預約": it only ever opened a new booking). Mounted once by CrmApp;
 * a tap outside or Esc closes it. A choice may carry its words under its label (the Team chat's templates, 2026-10-15:
 * the message each one sends); a long list scrolls inside the sheet.
 */
/** `now`: run in the tap itself, as the sheet closes — a choice that opens the phone's file picker needs the tap (else the
 * choice runs once the sheet's Back step is taken back, notes/10 §1). */
export type SheetAction = { label: string; danger?: boolean; primary?: boolean; detail?: string; run: () => void; now?: boolean };
/** A row of filter chips under the line (cold lead templates' categories, 2026-12-11): one is on; a tap picks another. */
export type SheetChip = { label: string; on: boolean; pick: () => void };
export type ActionSheet = { title: string; sub?: string; chips?: SheetChip[]; actions: SheetAction[] };

let state: ActionSheet | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());
export function openActions(s: ActionSheet) { state = s; emit(); }
const close = () => { state = null; emit(); };
/** The sheet on screen — a sheet waiting on a read replaces itself only while it is still this one. */
export const actionsOnScreen = () => state;
export function closeActions() { close(); }

export function ActionSheetHost() {
  const s = useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => state, () => null);
  // A bottom sheet holds its own Back step (notes/10 §1): the phone's Back closes it, not the screen under it.
  const closeThen = useBackCloses(!!s, close, "crmActions");
  useEffect(() => {
    if (!s) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [s]);
  if (!s || typeof document === "undefined") return null;
  return createPortal(
    <div onClick={close} role="dialog" aria-modal="true" aria-label={s.title} style={{ position: "fixed", inset: 0, zIndex: 2147480000, background: "rgba(42,22,12,.32)", display: "flex", flexDirection: "column", justifyContent: "flex-end", fontFamily: "Inter, -apple-system, 'Segoe UI', sans-serif", animation: "fadeIn 200ms ease-out" }}>
      <div onClick={e => e.stopPropagation()} style={{ maxHeight: "88%", boxSizing: "border-box", background: "var(--crm-card)", borderRadius: "24px 24px 0 0", padding: "10px 18px calc(var(--safe-bottom, 0px) + 18px)", display: "flex", flexDirection: "column", gap: "10px", animation: "sheetUp 320ms cubic-bezier(.2,.8,.2,1)" }}>
        <span style={{ flex: "none", alignSelf: "center", width: "36px", height: "4px", borderRadius: "2px", background: "var(--crm-rule)" }} />
        <strong style={{ flex: "none", fontSize: typePx(18), color: "var(--crm-ink)", marginTop: "4px" }}>{s.title}</strong>
        {!!s.sub && <span style={{ flex: "none", fontSize: typePx(14), color: "var(--crm-muted)", lineHeight: 1.45, marginTop: "-4px", whiteSpace: "pre-line" }}>{s.sub}</span>}
        {!!s.chips?.length && (
          <div role="group" aria-label="Filter" style={{ flex: "none", display: "flex", gap: "6px", overflowX: "auto", scrollbarWidth: "none", marginTop: "2px" }}>
            {s.chips.map((c, i) => (
              <button key={i} type="button" aria-pressed={c.on} onClick={c.pick}
                style={{ flex: "none", height: "32px", padding: "0 14px", borderRadius: "16px", fontSize: typePx(13), fontWeight: 650, cursor: "pointer", whiteSpace: "nowrap",
                  border: c.on ? "1px solid var(--crm-rust)" : "1px solid var(--crm-line)", background: c.on ? "var(--crm-rust)" : "var(--crm-card)", color: c.on ? "var(--crm-on)" : "var(--crm-ink)" }}>{c.label}</button>
            ))}
          </div>
        )}
        <div style={{ minHeight: 0, overflowY: "auto", scrollbarWidth: "none", display: "flex", flexDirection: "column", gap: "8px", marginTop: "6px" }}>
          {s.actions.map((a, i) => (
            <button key={i} type="button" onClick={() => { if (a.now) { close(); a.run(); } else closeThen(a.run); }}
              style={a.detail
                ? { flex: "none", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "4px", padding: "12px 16px", borderRadius: "16px", border: "1px solid var(--crm-line)", background: "var(--crm-card)", color: "var(--crm-ink)", textAlign: "left", fontSize: typePx(15), fontWeight: 650, cursor: "pointer" }
                : { flex: "none", height: "46px", borderRadius: "23px", border: a.primary ? 0 : "1px solid var(--crm-line)", background: a.primary ? "var(--crm-rust)" : "var(--crm-card)", color: a.primary ? "var(--crm-on)" : a.danger ? "var(--crm-oxblood)" : "var(--crm-ink)", fontSize: typePx(15), fontWeight: 650, cursor: "pointer" }}>
              {a.label}
              {!!a.detail && <span style={{ fontSize: typePx(14), fontWeight: 400, lineHeight: 1.45, color: "var(--crm-muted)", whiteSpace: "pre-wrap" }}>{a.detail}</span>}
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
