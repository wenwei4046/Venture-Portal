"use client";

import { useEffect, useRef, useState } from "react";
import type { ContsCustomer, ContsOrder } from "@/lib/member/conts-book";
import Sheet, { SheetHandle } from "../../Sheet";
import { ICON, Svg } from "../../icons";
import { klDate, shortDay } from "../../format";
import { money } from "./conts-model";
import p from "../../profile/profile.module.css";
import t from "../share/share.module.css";
import c from "./conts.module.css";

type Outcome<T> = { ok: true; data: T } | { ok: false; error: string };
/** Read this long after the last letter typed. */
const WAIT_MS = 250;
const STATUS: Record<string, string> = { new: "New", follow_up: "Follow up", appointment: "Appointment", won: "Won", lost: "Lost" };

/**
 * Link to chat (2026-12-26 — the user: "Sales Person 可以选择已经开了单的 Sales Order，去 linkage with 其中一个 chat 或者 contact。
 * 这样我就知道这个 contact 是来自于哪一个 lead 的，也就知道是哪一个广告带来的顾客成功开完单了"): the CRM customer this order is
 * of — the likeliest first, or searched for by name or phone. Linked, they are Won at the order's own figure.
 */
export default function LinkChatSheet({ order, readOnly, search, onLink, onLinked, onClose }: {
  /** The order being linked; null, the sheet is shut. */
  order: ContsOrder | null;
  /** View as: the list shows, its button sends nothing. */
  readOnly: boolean;
  search: (query: string, order: ContsOrder) => Promise<Outcome<ContsCustomer[]>>;
  onLink: (doc: string, contactId: string) => Promise<Outcome<unknown>>;
  onLinked: (doc: string, customer: ContsCustomer) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [list, setList] = useState<{ query: string; rows: ContsCustomer[] } | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [pick, setPick] = useState<ContsCustomer | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const doc = order?.doc ?? null;
  // The sheet slides away with what it showed.
  const shown = useRef(order);
  if (order) shown.current = order;
  const latest = useRef({ order, search });
  latest.current = { order, search };

  useEffect(() => { setQuery(""); setList(null); setListError(null); setPick(null); setFailed(null); setBusy(false); }, [doc]);
  const typed = query.trim();
  useEffect(() => {
    if (!doc) return;
    let live = true;
    const timer = setTimeout(() => {
      const now = latest.current;
      if (!now.order) return;
      void now.search(typed, now.order).then(res => {
        if (!live) return;
        if (res.ok) { setList({ query: typed, rows: res.data }); setListError(null); } else setListError(res.error);
      }).catch(() => { if (live) setListError("The CRM's customers could not be read. Try again."); });
    }, typed ? WAIT_MS : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [doc, typed]);

  const link = async () => {
    if (!order || !pick || busy || readOnly) return;
    setBusy(true);
    setFailed(null);
    const res = await onLink(order.doc, pick.id).catch(() => ({ ok: false as const, error: "It could not be linked. Try again." }));
    setBusy(false);
    if (res.ok) onLinked(order.doc, pick); else setFailed(res.error);
  };

  const rows = list?.rows ?? [], o = shown.current, linkedTo = order?.chat?.contact ?? null;
  return (
    <Sheet open={order !== null} onClose={onClose} z={23} maxHeight="92%" scroll className={`${p.sheetBody} ${t.body}`} label="Link to chat">
      <SheetHandle />
      <div>
        <h2 className={t.title}>Link to chat</h2>
        {o && <span className={t.ctx}>{[o.doc, o.customer, money(o.total)].filter(Boolean).join(" · ")}</span>}
      </div>
      <div>
        <input className={t.search} type="search" placeholder="Search a name or phone" value={query} onChange={e => { setQuery(e.target.value); setPick(null); }} aria-label="Search a name or phone" />
        <div className={c.people} role="radiogroup" aria-label="Whose order it is" aria-busy={!list && !listError}>
          {rows.map(r => {
            const on = pick?.id === r.id, now = r.id === linkedTo;
            return (
              <button key={r.id} className={`${t.member} ${on ? t.memberOn : ""}`} role="radio" aria-checked={on} disabled={now} onClick={() => { setFailed(null); setPick(on ? null : r); }}>
                <span className={`${t.tick} ${on ? t.tickOn : ""}`}>{on && <Svg d={ICON.check} size={14} sw={2.6} />}</span>
                <span className={t.memberText}>
                  <span className={t.memberName}>{r.name}</span>
                  <span className={t.memberSub}>{[r.channel === "messenger" ? "Messenger" : "WhatsApp", shortDay(klDate(r.since)), r.ad || "No ad"].join(" · ")}</span>
                  {(r.phone || r.holder) && <span className={t.memberSub}>{[r.phone, r.holder].filter(Boolean).join(" · ")}</span>}
                </span>
                <span className={`${c.said} ${r.status === "won" && !r.linked && !now ? c.saidWon : ""}`}>{now ? "Linked now" : r.linked ? "Has an order" : STATUS[r.status] ?? ""}</span>
              </button>
            );
          })}
          {!rows.length && <p className={t.none}>{listError ?? (!list || list.query !== typed ? "Loading the CRM’s customers…" : typed ? "No customer by that name or phone." : "No customers in your CRM yet.")}</p>}
        </div>
      </div>
      {failed && <p className={p.formError}>{failed}</p>}
      <button className={p.primary} onClick={() => void link()} disabled={busy || readOnly || !pick}>
        {readOnly ? "Read-only while viewing as" : busy ? "Linking…" : pick ? `Link to ${pick.name}` : "Pick the customer"}
      </button>
      <button className={p.done} onClick={onClose}>Cancel</button>
    </Sheet>
  );
}
