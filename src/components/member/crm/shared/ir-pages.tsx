"use client";
/**
 * Assignment, Calendar, Profile and one's own Insight in IR's simpler phone CRM (ir-simple.ts; 2026-12-27, the owner:
 * "四页都做"): plain titles, word tabs, a glass card a thing. phone4a.tsx picks these over its own drawings on IR's view
 * and hands them the same props, so every row, figure and press is the same. Assignment's title, tabs and lists are the
 * generated PanelApp's, restyled in the last block of crm.module.css; the Team calendar is PhoneLeaveCal.tsx's.
 */
import { useState, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { Ic, type Icon4a } from "./icons4a";
import { IrTabs } from "./ir-insight";
import type { ActiveVM } from "./locked";
import { PHONE_TYPE, typePx } from "./type";

export const fs = (px: number) => typePx(Math.round((px / PHONE_TYPE) * 100) / 100);
export const BTN: CSSProperties = { border: 0, background: "transparent", font: "inherit", color: "inherit", cursor: "pointer", padding: 0, margin: 0, boxSizing: "border-box", textAlign: "left" };
export const NUM: CSSProperties = { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
export const CUT: CSSProperties = { minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
export const GLASS: CSSProperties = { flex: "none", borderRadius: "20px", background: "var(--rv-glass-card)", boxShadow: "var(--rv-glass-edge)", boxSizing: "border-box" };
export const RULE = "1px solid var(--crm-rule)", WORDS = "var(--crm-muted)";
/** A person's switch — the whole row is the button. */
export const irSwitch = (on: boolean) => (
  <span style={{ flex: "none", position: "relative", width: "48px", height: "28px", borderRadius: "14px", background: on ? "var(--crm-today)" : "var(--crm-line)", transition: "background 160ms" }}>
    <span style={{ position: "absolute", top: "3px", left: on ? "23px" : "3px", width: "22px", height: "22px", borderRadius: "50%", background: "rgb(255 255 255)", transition: "left 160ms" }} />
  </span>
);
const ICON: CSSProperties = { ...BTN, flex: "none", width: "44px", height: "44px", display: "grid", placeItems: "center" };
const MAIN: CSSProperties = { flex: "1 1 auto", minHeight: 0, overflowY: "auto", scrollbarWidth: "none", padding: "6px 20px 24px", display: "flex", flexDirection: "column", gap: "14px" };
const TITLE: CSSProperties = { flex: 1, minWidth: 0, margin: 0, fontSize: fs(28), fontWeight: 600, letterSpacing: "-0.025em", lineHeight: 1.2 };
const H2: CSSProperties = { margin: 0, fontSize: fs(17), fontWeight: 600 };
const Head = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div style={{ flex: "none", display: "flex", alignItems: "center", minHeight: "44px", marginRight: "-11px" }}><h1 style={TITLE}>{title}</h1>{children}</div>
);

type ProfRow = { label: string; icon: Icon4a; open: () => void; n: string; badge: boolean };
export interface ProfileProps { ini: string; name: string; sub: string; house: boolean; exit: () => void; viewAs?: () => void; groups: { title: string; rows: ProfRow[] }[]; flush?: boolean }
/** Profile: the person in one line, View as, and the groups as plain lists. */
export function IrProfile({ p }: { p: ProfileProps }) {
  const row = (icon: Icon4a, label: string, open: () => void, line: boolean, end?: ReactNode, sub?: string) => (
    <button key={label} type="button" onClick={open} style={{ ...BTN, width: "100%", minHeight: "54px", padding: "6px 14px 6px 16px", display: "flex", alignItems: "center", gap: "14px", borderTop: line ? RULE : 0 }}>
      <span style={{ flex: "none", display: "flex", color: WORDS }}><Ic name={icon} size={20} /></span>
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "1px" }}>
        <span style={{ fontSize: fs(16) }}>{label}</span>
        {sub && <span style={{ fontSize: fs(13), color: WORDS }}>{sub}</span>}
      </span>
      {end}
      <span style={{ flex: "none", display: "flex", color: WORDS }}><Ic name="chevron-right" size={16} /></span>
    </button>
  );
  return (
    // flush: inside a page that pads itself (Mine's Profile) — it takes that padding back.
    <main data-ir-profile="" style={{ ...MAIN, margin: p.flush ? "-14px -20px -24px" : 0, gap: "18px" }}>
      <Head title="Profile">{p.house && <button type="button" onClick={p.exit} title="Back to Revenue app" aria-label="Back to Revenue app" style={ICON}><Ic name="house" size={22} sw={1.8} /></button>}</Head>
      <div style={{ flex: "none", display: "flex", alignItems: "center", gap: "14px" }}>
        <span style={{ flex: "none", width: "56px", height: "56px", borderRadius: "50%", display: "grid", placeItems: "center", background: "var(--rv-glass-card)", boxShadow: "var(--rv-glass-edge)", fontSize: fs(19), fontWeight: 600 }}>{p.ini}</span>
        <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" }}>
          <span style={{ fontSize: fs(18), fontWeight: 600, overflowWrap: "anywhere" }}>{p.name}</span>
          <span style={{ fontSize: fs(14), color: WORDS }}>{p.sub}</span>
        </span>
      </div>
      {p.viewAs && <div style={{ ...GLASS, overflow: "hidden" }}>{row("users", "View as a team member", p.viewAs, false, undefined, "Open anyone's CRM · reply and book for them")}</div>}
      {p.groups.filter(g => g.rows.length).map(g => (
        <section key={g.title} style={{ flex: "none", display: "flex", flexDirection: "column", gap: "8px" }}>
          <h2 style={{ ...H2, fontSize: fs(15), color: WORDS }}>{g.title}</h2>
          <div style={{ ...GLASS, overflow: "hidden" }}>
            {g.rows.map((r, i) => row(r.icon, r.label, r.open, i > 0, r.n ? (r.badge
              ? <span style={{ ...NUM, flex: "none", minWidth: "22px", height: "22px", padding: "0 6px", boxSizing: "border-box", borderRadius: "11px", display: "grid", placeItems: "center", background: "var(--crm-rust)", color: "var(--crm-on)", fontSize: fs(12), fontWeight: 600 }}>{r.n}</span>
              : <span style={{ ...NUM, flex: "none", fontSize: fs(15), color: WORDS }}>{r.n}</span>) : undefined))}
          </div>
        </section>
      ))}
    </main>
  );
}

export interface InsightMineProps {
  periods: { label: string; on: boolean; pick: () => void }[]; range: string;
  hero: { label: string; value: string; delta: string; good: boolean }[];
  counts: { label: string; n: number; open: (e: MouseEvent<HTMLElement>) => void }[]; reply: { n: string; unit: string };
  status: { label: string; n: number; c: string; hot: boolean; open: () => void }[]; total: number;
}
/** One's own Insight: the counts that open a list, the three rates and the reply as rows, the leads by status. */
export function IrInsightMine({ p }: { p: InsightMineProps }) {
  const [lead, ...rest] = p.counts;
  return (
    <main style={MAIN}>
      <div style={{ flex: "none" }}><Head title="Insight" /><IrTabs items={p.periods} />{p.range && <span style={{ fontSize: fs(14), color: WORDS }}>{p.range}</span>}</div>
      <section style={{ ...GLASS, padding: "6px 16px 14px" }}>
        {lead && <button type="button" onClick={lead.open} style={{ ...BTN, width: "100%", minHeight: "84px", display: "flex", alignItems: "center" }}>
          <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: "2px" }}>
            <span style={{ fontSize: fs(15), color: WORDS }}>{lead.label}</span>
            <span style={{ ...NUM, fontSize: fs(38), fontWeight: 600, letterSpacing: "-0.03em", lineHeight: 1.1 }}>{lead.n}</span>
          </span>
          <Ic name="chevron-right" size={18} />
        </button>}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
          {rest.map(c => (
            <button key={c.label} type="button" onClick={c.open} style={{ ...BTN, minHeight: "58px", padding: "8px 12px", borderRadius: "14px", background: "var(--crm-field)", display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: fs(14), color: WORDS }}>{c.label}</span><span style={{ ...NUM, fontSize: fs(20), fontWeight: 600 }}>{c.n}</span>
            </button>
          ))}
        </div>
      </section>
      <section style={{ ...GLASS, padding: "2px 16px" }}>
        {[...p.hero, { label: "Average reply", value: [p.reply.n, p.reply.unit].filter(Boolean).join(" "), delta: "", good: true }].map((m, i) => (
          <div key={m.label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", minHeight: "54px", borderTop: i ? RULE : 0 }}>
            <span style={{ fontSize: fs(16) }}>{m.label}</span>
            <span style={{ ...NUM, display: "flex", alignItems: "baseline", gap: "10px" }}>
              {m.delta && <span style={{ fontSize: fs(13), color: m.good ? "var(--crm-st-won)" : "var(--crm-warn)" }}>{m.delta}</span>}
              <span style={{ fontSize: fs(18), fontWeight: 600 }}>{m.value}</span>
            </span>
          </div>
        ))}
      </section>
      <section style={{ flex: "none", display: "flex", flexDirection: "column", gap: "10px" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}><h2 style={H2}>Leads by status</h2><span style={{ ...NUM, fontSize: fs(17), fontWeight: 600 }}>{p.total}</span></div>
        <div style={{ ...GLASS, padding: "14px 16px 4px" }}>
          <div style={{ display: "flex", gap: "2px", height: "8px", marginBottom: "6px", borderRadius: "4px", overflow: "hidden", background: "var(--crm-track)" }}>
            {p.status.filter(s => s.n).map(s => <span key={s.label} style={{ flex: s.n, background: s.c }} />)}
          </div>
          {p.status.map((s, i) => (
            <button key={s.label} type="button" onClick={s.open} title="Open these leads in Inbox" style={{ ...BTN, width: "100%", minHeight: "46px", display: "flex", alignItems: "center", gap: "10px", fontSize: fs(16), borderTop: i ? RULE : 0 }}>
              <span style={{ flex: "none", width: "9px", height: "9px", borderRadius: "50%", background: s.c }} />
              <span style={{ flex: 1, color: s.hot ? "var(--crm-oxblood)" : "inherit" }}>{s.label}</span>
              <span style={{ ...NUM, fontWeight: 600 }}>{s.n}</span>
              <span style={{ display: "flex", color: WORDS }}><Ic name="chevron-right" size={15} /></span>
            </button>
          ))}
        </div>
        <span style={{ fontSize: fs(13), color: WORDS }}>Tap a status to open those leads in Inbox.</span>
      </section>
    </main>
  );
}

/** One's own Calendar: the title with Book appt, then Month · Week · Day as words. */
export function IrCalHead({ v }: { v: { calViews: { label: string; weight: number; pick: () => void }[]; calBook?: () => void } }) {
  return (
    <div style={{ flex: "none", padding: "0 20px" }}>
      <Head title="Calendar">{v.calBook && <button type="button" onClick={v.calBook} data-book-appt="" aria-label="Book appt" title="Book appt" style={ICON}><Ic name="plus" size={24} /></button>}</Head>
      <IrTabs items={v.calViews.map(o => ({ label: o.label, on: o.weight > 600, pick: o.pick }))} />
    </div>
  );
}

export interface CalMonthProps { cal4: { month: string; prev: () => void; next: () => void }; calToday: (e: MouseEvent<HTMLElement>) => void; calWk: string[];
  calCells: { n: number; pick: () => void; isT: boolean; isS: boolean; inM: boolean; has: boolean; evC: string }[];
  calSwDown: (e: PointerEvent<HTMLElement>) => void; calSwUp: (e: PointerEvent<HTMLElement>) => void }
export function IrCalMonth({ v }: { v: CalMonthProps }) {
  return (
    <div style={{ ...GLASS, margin: "0 20px", padding: "4px 8px 10px" }}>
      <div data-drag-scroll="" style={{ display: "flex", alignItems: "center", paddingLeft: "8px" }}>
        <h2 style={{ ...H2, flex: 1 }}>{v.cal4.month}</h2>
        <button type="button" onClick={v.calToday} style={{ ...BTN, height: "44px", padding: "0 10px", fontSize: fs(15), fontWeight: 600, color: "var(--crm-rust)" }}>Today</button>
        <button type="button" onClick={v.cal4.prev} title="Previous month" style={{ ...ICON, width: "40px" }}><Ic name="chevron-left" size={20} /></button>
        <button type="button" onClick={v.cal4.next} title="Next month" style={{ ...ICON, width: "40px" }}><Ic name="chevron-right" size={20} /></button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0,1fr))" }}>
        {v.calWk.map((w, i) => <span key={i} style={{ textAlign: "center", fontSize: fs(13), color: WORDS, padding: "4px 0" }}>{w}</span>)}
      </div>
      <div onPointerDown={v.calSwDown} onPointerUp={v.calSwUp} style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0,1fr))", touchAction: "pan-y", userSelect: "none" }}>
        {v.calCells.map((c, i) => (
          <button key={i} type="button" onClick={c.pick} style={{ ...BTN, height: "46px", display: "flex", flexDirection: "column", alignItems: "center", gap: "2px", visibility: c.inM ? "visible" : "hidden" }}>
            <span style={{ ...NUM, width: "36px", height: "36px", borderRadius: "50%", display: "grid", placeItems: "center", fontSize: fs(16), fontWeight: c.isT ? 600 : 400,
              background: c.isT ? "var(--crm-rust)" : c.isS ? "var(--crm-sel)" : "transparent", color: c.isT ? "var(--crm-on)" : "inherit" }}>{c.n}</span>
            <span style={{ width: "5px", height: "5px", borderRadius: "50%", background: c.has ? c.evC : "transparent" }} />
          </button>
        ))}
      </div>
    </div>
  );
}

export interface IrVisit { name: string; room: string; open: () => void; t: string; ap: string; btns: { label: string; kind?: "main" | "green"; on: () => void }[]; keys?: ReactNode }
/** The lists' days come in capitals ("SUN 27 DEC"); here they are words. */
const plain = (t: string) => t.replace(/\b[A-Z]{3,}\b/g, w => w[0] + w.slice(1).toLowerCase());
/** The visits a day at a time: one card a day, a visit's own buttons under it. */
export function IrCalLists({ days, none }: { days: { title: string; today?: boolean; items: IrVisit[] }[]; none?: string }) {
  return (
    <section data-ir-visits="" style={{ flex: "none", display: "flex", flexDirection: "column", gap: "10px", padding: "10px 20px 0" }}>
      {days.map(d => (
        <div key={d.title} style={{ display: "flex", flexDirection: "column", gap: "8px", paddingBottom: "8px" }}>
          <h2 style={H2}>{plain(d.title)}</h2>
          <div style={{ ...GLASS, padding: "0 16px" }}>
            {d.items.map((a, i) => (
              <div key={i} style={{ padding: "8px 0 14px", borderTop: i ? RULE : 0 }}>
                <button type="button" onClick={a.open} style={{ ...BTN, width: "100%", minHeight: "54px", display: "flex", alignItems: "center", gap: "14px" }}>
                  <span style={{ ...NUM, flex: "none", width: "68px", fontSize: fs(16), fontWeight: 600, color: d.today ? "var(--crm-st-won)" : "inherit" }}>{a.t} <span style={{ fontSize: fs(13), fontWeight: 400, color: WORDS }}>{a.ap}</span></span>
                  <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "1px" }}>
                    <span style={{ ...CUT, fontSize: fs(16), fontWeight: 600 }}>{a.name}</span><span style={{ ...CUT, fontSize: fs(14), color: WORDS }}>{a.room}</span>
                  </span>
                </button>
                {a.keys}
                <div style={{ display: "flex", gap: "8px" }}>
                  {a.btns.map(b => <button key={b.label} type="button" onClick={b.on} style={{ ...BTN, flex: "1 1 0", minWidth: 0, height: "44px", borderRadius: "22px", textAlign: "center", fontSize: fs(14), fontWeight: 600, whiteSpace: "nowrap",
                    background: b.kind === "green" ? "var(--crm-today)" : b.kind === "main" ? "var(--crm-rust)" : "var(--crm-field)", color: b.kind ? "var(--crm-on)" : "inherit" }}>{b.label}</button>)}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
      {none && <><h2 style={H2}>{none}</h2><span style={{ fontSize: fs(15), color: WORDS }}>No upcoming appointments.</span></>}
    </section>
  );
}

/** An ad on Assignment: its name, then its channel and leads in words; what needs doing on the right. */
export function IrAdCard({ a }: { a: { name: string; head: string; wa: boolean; leads: number; setUp: boolean; held?: boolean; heldTxt?: string; edit: () => void } }) {
  const note = a.held ? a.heldTxt : a.setUp ? "Not set up" : "";
  return (
    <button type="button" data-ir-ad="" onClick={a.edit} title={a.head || undefined} style={{ ...BTN, ...GLASS, width: "100%", minHeight: "66px", padding: "10px 14px 10px 16px", display: "flex", alignItems: "center", gap: "12px" }}>
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" }}>
        <span style={{ ...CUT, fontSize: fs(16), fontWeight: 600 }}>{a.name}</span>
        <span style={{ ...NUM, display: "flex", alignItems: "center", gap: "5px", fontSize: fs(14), color: WORDS }}><Ic name={a.wa ? "phone" : "message-circle"} size={13} />{a.wa ? "WhatsApp" : "Messenger"} · {a.leads} {a.leads === 1 ? "lead" : "leads"}</span>
      </span>
      {note && <span style={{ flex: "none", fontSize: fs(14), fontWeight: 600, color: "var(--crm-warn)" }}>{note}</span>}
      <span style={{ flex: "none", display: "flex", color: WORDS }}><Ic name="chevron-right" size={16} /></span>
    </button>
  );
}

/** Assignment › Active: a card a team, folded at first as the other drawing's; a person's switch takes their new leads off. */
export function IrActive({ v }: { v: ActiveVM }) {
  const [opened, setOpened] = useState<Record<string, boolean>>({});
  return (
    <section style={{ flex: "none", display: "flex", flexDirection: "column", gap: "10px" }}>
      {v.groups.map(g => { const on = !!opened[g.name]; return (
        <div key={g.name} style={{ ...GLASS, padding: "0 16px" }}>
          <button type="button" aria-expanded={on} onClick={() => setOpened(x => ({ ...x, [g.name]: !on }))} style={{ ...BTN, width: "100%", minHeight: "54px", display: "flex", alignItems: "center", gap: "10px" }}>
            <span style={{ flex: "none", width: "9px", height: "9px", borderRadius: "50%", background: g.color }} />
            <span style={{ ...CUT, flex: 1, fontSize: fs(16), fontWeight: 600 }}>{g.name}</span>
            <span style={{ ...NUM, fontSize: fs(14), color: WORDS }}>{g.count}</span>
            <span style={{ display: "flex", color: WORDS, transform: on ? "rotate(180deg)" : "none", transition: "transform 160ms" }}><Ic name="chevron-down" size={16} /></span>
          </button>
          {on && g.people.map(p => (
            <button key={p.id} type="button" aria-pressed={p.active} onClick={p.toggle} style={{ ...BTN, width: "100%", minHeight: "56px", display: "flex", alignItems: "center", gap: "12px", borderTop: RULE }}>
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "1px" }}>
                <span style={{ ...CUT, fontSize: fs(16) }}>{p.name}</span>
                <span style={{ fontSize: fs(13), color: p.active ? WORDS : "var(--crm-warn)" }}>{p.active ? p.role : "Locked · no new leads"}</span>
              </span>
              {irSwitch(p.active)}
            </button>
          ))}
        </div>
      ); })}
    </section>
  );
}
