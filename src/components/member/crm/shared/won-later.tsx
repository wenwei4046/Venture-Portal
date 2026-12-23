"use client";
/**
 * Won after the visit (the owner, 2026-12-23: "AFTER APPT MEET CUSTOMER APP CANT PICK WON"). The Calendar asks what happened
 * once; a visit marked Follow up then left every list and nothing could make the customer Won. A chat's ⋮ now offers
 * *Mark as Won* for a customer whose visit has been: the same amount, quotation and bank slip as the Calendar's Won, on the
 * same visit (crm_set_won_files → crm_visit_outcome, mig 20261223150000). Mounted once by CrmApp.
 */
import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { CrmCustomer, CrmData, CrmVisit } from "@/lib/member/crm-data";
import type { SalesActions } from "../sales/actions";
import { amountOf } from "../sales/vm/add-customer";
import { money } from "../sales/vm/common";
import { useBackCloses } from "./back";
import { oneAtATime } from "./once";
import { typePx } from "./type";
import { WonFiles } from "./won-files";

export const WON_ICON = "m5 12 5 5 9-10";

/** The visit a Won goes on: the newest one that came and was marked Follow up, or one whose time has come and nobody marked
 * yet (not while its showroom still wants the photo of the key returned — the Calendar takes that). None once Won. */
export function wonVisitOf(c: Pick<CrmCustomer, "id" | "status"> | undefined, data: Pick<CrmData, "visits" | "rooms">, now: Date): CrmVisit | undefined {
  if (!c || c.status === "won") return undefined;
  const began = (v: CrmVisit) => new Date(v.start) <= now;
  const keyDue = (v: CrmVisit) => !!data.rooms.find(r => r.id === v.showroomId)?.keys && !v.keyBack;
  return data.visits
    .filter(v => v.customerId === c.id && ((v.state === "attended" && v.outcome === "follow_up") || (v.state === "booked" && began(v) && !keyDue(v))))
    .sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime())[0];
}

type WonAsk = { visitId: string; name: string; act: Pick<SalesActions, "wonFiles" | "outcome" | "toast"> };
let ask: WonAsk | null = null;
const subs = new Set<() => void>();
const put = (a: WonAsk | null) => { ask = a; subs.forEach(f => f()); };
export const askWon = (a: WonAsk) => put(a);

export function WonLaterHost() {
  const a = useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => ask, () => null);
  // Leaving the CRM leaves the question.
  useEffect(() => () => put(null), []);
  const [busy, setBusy] = useState(false);
  const close = () => { if (!busy) put(null); };
  useBackCloses(!!a, () => put(null), "crmWonLater");
  useEffect(() => {
    if (!a || busy) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") put(null); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [a, busy]);
  if (!a || typeof document === "undefined") return null;
  return createPortal(<Sheet key={a.visitId} a={a} busy={busy} setBusy={setBusy} close={close} />, document.body);
}

function Sheet({ a, busy, setBusy, close }: { a: WonAsk; busy: boolean; setBusy: (b: boolean) => void; close: () => void }) {
  const [amount, setAmount] = useState(""), [quote, setQuote] = useState<File | null>(null), [slip, setSlip] = useState<File | null>(null);
  const amt = amountOf(amount), ok = amt > 0 && !!quote && !!slip && !busy;
  const save = async () => {
    if (!ok || !quote || !slip) return;
    setBusy(true);
    try {
      const saved = await oneAtATime(`won:${a.visitId}`, async () => (await a.act.wonFiles(a.visitId, quote, slip)) && a.act.outcome(a.visitId, true, "won", { amount: amt }));
      // Refused (its own toast says why): what was typed and picked stays, to try again.
      if (saved) { if (ask === a) put(null); a.act.toast(`${a.name} marked Won · ${money(amt)}`); }
    } finally { setBusy(false); }
  };
  const btn: CSSProperties = { font: "inherit", height: "48px", borderRadius: "24px", fontSize: typePx(15), fontWeight: 650 };
  return (
    <div onClick={close} role="dialog" aria-modal="true" aria-label="Mark as Won"
      style={{ position: "fixed", inset: 0, zIndex: 2147480000, boxSizing: "border-box", padding: "24px", background: "rgba(42,22,12,.40)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "Inter, -apple-system, 'Segoe UI', sans-serif", animation: "fadeIn 180ms ease-out" }}>
      <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: "340px", maxHeight: "100%", overflowY: "auto", boxSizing: "border-box", background: "#fff", borderRadius: "24px", padding: "22px 18px 18px", display: "flex", flexDirection: "column", gap: "10px", boxShadow: "0 24px 48px rgba(42,22,12,.24)", animation: "popIn 220ms cubic-bezier(.2,.8,.2,1)" }}>
        <strong style={{ fontSize: typePx(19), color: "var(--crm-ink)", letterSpacing: "-.01em" }}>Mark as Won</strong>
        <span style={{ fontSize: typePx(14), color: "var(--crm-muted)" }}>{a.name}</span>
        <label style={{ display: "flex", alignItems: "center", gap: "8px", height: "52px", boxSizing: "border-box", padding: "0 14px", borderRadius: "14px", border: "1px solid var(--crm-line)" }}>
          <span style={{ fontSize: typePx(16), fontWeight: 650, color: "var(--crm-muted)" }}>RM</span>
          <input value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d,.]/g, ""))} inputMode="decimal" placeholder="0" aria-label="Amount"
            style={{ flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", font: "inherit", fontSize: typePx(18), fontWeight: 650, color: "var(--crm-ink)" }} />
        </label>
        <WonFiles v={{ quote: { label: "Quotation", name: quote?.name ?? null, pick: setQuote }, slip: { label: "Bank slip", name: slip?.name ?? null, pick: setSlip } }} />
        <button type="button" disabled={!ok} onClick={() => void save()} style={{ ...btn, marginTop: "6px", border: 0, background: ok || busy ? "var(--crm-brown)" : "var(--crm-line)", color: "#fff", cursor: ok ? "pointer" : "default" }}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" disabled={busy} onClick={close} style={{ ...btn, border: "1px solid var(--crm-line)", background: "#fff", color: "var(--crm-ink)", cursor: "pointer" }}>Cancel</button>
      </div>
    </div>
  );
}
