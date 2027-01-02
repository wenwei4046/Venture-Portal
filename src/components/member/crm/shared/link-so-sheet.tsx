"use client";
/**
 * Link to SO: the sheet a chat's ⋮ opens, and the pop-up that asks for the orders of one's own Won customers (link-so.ts).
 * Mounted once by CrmApp, and by DeskScreens on a computer.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { CrmCustomer, CrmData } from "@/lib/member/crm-data";
import type { CrmOrder } from "@/lib/member/crm-orders";
import type { SalesActions } from "../sales/actions";
import { money } from "../sales/vm/common";
import { useBackCloses } from "./back";
import { freeOrders, isSamePhone, linkedTo, phoneOrders, soWaiting } from "./link-so";
import { oneAtATime } from "./once";
import { typePx } from "./type";
import { Frame } from "./won-later";

type Ask = { customerId: string; act: Pick<SalesActions, "linkSo" | "toast">; readOnly: boolean };
let ask: Ask | null = null;
const subs = new Set<() => void>();
const put = (a: Ask | null) => { ask = a; subs.forEach(f => f()); };
export const askLinkSo = (a: Ask) => put(a);

const btn: CSSProperties = { font: "inherit", minHeight: "48px", borderRadius: "24px", fontSize: typePx(15), fontWeight: 650, flex: "none", cursor: "pointer" };
const plain: CSSProperties = { ...btn, border: "1px solid var(--crm-line)", background: "var(--crm-card)", color: "var(--crm-ink)" };
const small: CSSProperties = { fontSize: typePx(13), color: "var(--crm-muted)", lineHeight: 1.45 };
const day = (d: string) => new Date(`${d}T04:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
const SETTLE_MS = 400;
const VIEWING = "Read-only while viewing as";

/**
 * The pop-up (the user, 2026-12-29: "当他们mark as won 之后，就要开始有pop up notification"): at once when one of theirs is marked Won,
 * over the chat too; and for every one still waiting each time the CRM is opened, until its order is linked. *Later* rests it
 * for this visit.
 */
export function LinkSoHost({ data, act, staffId, readOnly = false, chat = false, form = false }: {
  data: CrmData | null; act: Ask["act"];
  /** Whose CRM is on screen: the pop-up asks about their own customers. */
  staffId: string | null;
  /** View as: shown, and nothing is sent. */
  readOnly?: boolean;
  /** A chat is open: only somebody marked Won just now is asked about over it. */
  chat?: boolean;
  /** A form or a booking is being filled in: the pop-up waits for it. */
  form?: boolean;
}) {
  const a = useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => ask, () => null);
  useEffect(() => () => put(null), []);
  const [busy, setBusy] = useState(false);
  const [later, setLater] = useState<string[]>([]);
  // Not on the first drawing: a computer draws the phone's screens until it is measured, and the pop-up of those, taken away
  // with its Back step, closed the one that followed.
  const [settled, setSettled] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSettled(true), SETTLE_MS); return () => clearTimeout(t); }, []);
  // Marked Won while the CRM is open: not Won on the last drawing, Won and waiting on this one.
  const [fresh, setFresh] = useState<string[]>([]);
  const before = useRef<{ staffId: string | null; open: Set<string> } | null>(null);
  useEffect(() => { setLater([]); setFresh([]); before.current = null; }, [staffId]);
  useEffect(() => {
    if (!data || !staffId) return;
    const was = before.current, now = soWaiting(data, staffId).filter(c => c.status === "won").map(c => c.id);
    if (was) { const won = now.filter(id => was.open.has(id)); if (won.length) { setFresh(f => [...new Set([...f, ...won])]); setLater(l => l.filter(id => !won.includes(id))); } }
    before.current = { staffId, open: new Set(data.customers.filter(c => c.status !== "won").map(c => c.id)) };
  }, [data, staffId]);
  const customer = a && data ? data.customers.find(c => c.id === a.customerId) : undefined;
  const asked = settled && data && staffId && !a && !form ? soWaiting(data, staffId).filter(c => !later.includes(c.id) && (!chat || fresh.includes(c.id))) : [];
  const popup = asked.length > 0;
  const shut = () => {
    if (busy) return;
    if (a) { put(null); return; }
    setLater(was => [...new Set([...was, ...asked.map(c => c.id)])]);
  };
  useBackCloses(!!customer || popup, shut, "crmLinkSo");
  const open = !!customer || popup;
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") shut(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  if (!open || !data || typeof document === "undefined") return null;
  return createPortal(a && customer
    ? <LinkSheet key={customer.id} a={a} c={customer} data={data} busy={busy} setBusy={setBusy} close={shut} />
    : <Waiting list={asked} data={data} pick={id => put({ customerId: id, act, readOnly })} later={shut} />, document.body);
}

/** The pop-up: one's Won customers with no order linked, each a tap from its sheet. */
function Waiting({ list, data, pick, later }: { list: CrmCustomer[]; data: CrmData; pick: (id: string) => void; later: () => void }) {
  const one = list.length === 1, won = list.every(c => c.status === "won" && !linkedTo(data, c.id).length);
  return (
    <Frame title="Link the sales order" name={won ? `${one ? "This customer is" : `${list.length} customers are`} Won with no SO linked. The amount shows once it is.` : `${one ? "This customer has" : `${list.length} customers have`} a sales order to link.`} close={later}>
      <div data-so-waiting="" style={{ display: "flex", flexDirection: "column", overflowY: "auto", maxHeight: "46vh", margin: "4px 0" }}>
        {list.map((c, i) => {
          const n = freeOrders(data, c).filter(o => o.seller === c.assignedTo || o.holders.some(h => h.id === c.assignedTo)).length;
          const same = phoneOrders(data, c);
          return (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "10px 0", borderTop: i ? "1px solid var(--crm-rule)" : 0 }}>
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" }}>
                <strong style={{ fontSize: typePx(16), color: "var(--crm-ink)", overflowWrap: "anywhere" }}>{c.name}</strong>
                {same.map(o => <span key={o.doc} data-so-same-phone={o.doc} style={{ ...small, color: "var(--crm-ink-soft)", overflowWrap: "anywhere" }}>Same phone number: {o.doc} · {o.customer || "No name"} · {money(o.total)}</span>)}
                {!same.length && <span style={small}>{n ? `${n} SO to choose from` : "No SO from the ERP yet"}</span>}
              </span>
              <button type="button" aria-label={`Link to SO: ${c.name}`} onClick={() => pick(c.id)}
                style={{ ...btn, minHeight: "44px", padding: "0 16px", borderRadius: "22px", fontSize: typePx(14), border: 0, background: "var(--crm-rust)", color: "var(--crm-on)" }}>Link to SO</button>
            </div>
          );
        })}
      </div>
      <button type="button" onClick={later} style={plain}>Later</button>
    </Frame>
  );
}

function LinkSheet({ a, c, data, busy, setBusy, close }: { a: Ask; c: CrmCustomer; data: CrmData; busy: boolean; setBusy: (b: boolean) => void; close: () => void }) {
  // One order with their phone is picked already; the press that links it is the salesperson's.
  const [query, setQuery] = useState(""), [doc, setDoc] = useState<string | null>(() => { const same = phoneOrders(data, c); return same.length === 1 ? same[0].doc : null; });
  const has = linkedTo(data, c.id), all = freeOrders(data, c), rows = query.trim() ? freeOrders(data, c, query) : all;
  // An order somebody else linked meanwhile is no longer here to link.
  const picked = all.some(o => o.doc === doc) ? doc : null;
  const send = async (d: string, on: boolean) => {
    if (busy || a.readOnly) return;
    setBusy(true);
    try {
      const ok = await oneAtATime(`so:${d}`, () => a.act.linkSo(d, on ? c.id : null));
      // Refused (its own toast says why): the choice stays, to try again.
      if (ok) { a.act.toast(on ? `${d} linked to ${c.name}` : `${d} is no longer linked to ${c.name}`); if (on) { if (ask === a) put(null); } else setDoc(null); }
    } finally { setBusy(false); }
  };
  const line = (o: CrmOrder) => [day(o.date), o.project, o.sellerName].filter(Boolean).join(" · ");
  const text = (o: CrmOrder) => (<>
    <span style={{ display: "flex", justifyContent: "space-between", gap: "10px", fontSize: typePx(15), fontWeight: 650, color: "var(--crm-ink)" }}><span>{o.doc}</span><span style={{ whiteSpace: "nowrap" }}>{money(o.total)}</span></span>
    <span style={{ fontSize: typePx(14), color: "var(--crm-ink-soft)", overflowWrap: "anywhere" }}>{o.customer || "No name"}</span>
    <span style={small}>{o.stopped ? `${o.stopped} · ` : ""}{line(o)}</span>
    {isSamePhone(o, c.id) && <strong style={{ ...small, fontWeight: 650, color: "var(--crm-brown)" }}>Same phone number</strong>}
  </>);
  const box: CSSProperties = { font: "inherit", textAlign: "left", display: "flex", flexDirection: "column", gap: "2px", padding: "11px 14px", borderRadius: "14px", flex: "none" };
  return (
    <Frame title="Link to SO" name={c.name} close={close}>
      {has.map(o => (
        <div key={o.doc} data-so-linked={o.doc} style={{ ...box, background: "var(--crm-tint-follow)", border: "1px solid transparent" }}>
          {text(o)}
          <button type="button" disabled={busy || a.readOnly} onClick={() => void send(o.doc, false)}
            style={{ font: "inherit", fontSize: typePx(14), fontWeight: 650, alignSelf: "flex-start", minHeight: "44px", padding: 0, border: 0, background: "none", color: "var(--crm-oxblood)", cursor: a.readOnly ? "default" : "pointer", opacity: a.readOnly ? 0.5 : 1 }}>Remove link</button>
        </div>
      ))}
      {all.length > 5 && <input type="search" value={query} onChange={e => setQuery(e.target.value)} aria-label="Search an SO number or a name" placeholder="Search an SO number or a name"
        style={{ flex: "none", height: "48px", boxSizing: "border-box", padding: "0 14px", borderRadius: "14px", border: "1px solid var(--crm-line)", background: "var(--crm-card)", outline: "none", font: "inherit", fontSize: typePx(16), color: "var(--crm-ink)" }} />}
      {!!rows.length && (
        <div role="radiogroup" aria-label="Sales orders" style={{ display: "flex", flexDirection: "column", gap: "8px", overflowY: "auto", maxHeight: "44vh" }}>
          {rows.map(o => {
            const on = picked === o.doc;
            return <button key={o.doc} type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => setDoc(on ? null : o.doc)}
              style={{ ...box, cursor: "pointer", border: `1px solid ${on ? "var(--crm-rust)" : "var(--crm-line)"}`, background: on ? "var(--crm-tint-attention)" : "var(--crm-card)" }}>{text(o)}</button>;
          })}
        </div>
      )}
      {!rows.length && <p style={{ ...small, fontSize: typePx(14), margin: "4px 0" }}>{all.length ? "No sales order by that number or name."
        : `No ${has.length ? "other " : ""}sales order to link. One opened in The Conts ERP shows here in about 5–10 minutes, with you as its Salesperson.`}</p>}
      {!!all.length && <button type="button" disabled={busy || a.readOnly || !picked} onClick={() => { if (picked) void send(picked, true); }}
        style={{ ...btn, marginTop: "6px", border: 0, background: busy || (picked && !a.readOnly) ? "var(--crm-rust)" : "var(--crm-line)", color: picked && !a.readOnly ? "var(--crm-on)" : "var(--crm-muted)", cursor: picked && !a.readOnly ? "pointer" : "default" }}>
        {a.readOnly ? VIEWING : busy ? "Linking…" : picked ? `Link ${picked}` : "Pick the sales order"}</button>}
      <button type="button" disabled={busy} onClick={close} style={plain}>{all.length ? "Cancel" : "Close"}</button>
    </Frame>
  );
}

/** What stands under the menu's *Link to SO*: the orders the customer has. */
export const soSub = (data: Pick<CrmData, "orders">, customerId: string): string => linkedTo(data, customerId).map(o => o.doc).join(", ") || "No SO linked yet";
