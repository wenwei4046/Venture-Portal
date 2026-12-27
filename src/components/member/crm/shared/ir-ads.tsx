"use client";
/**
 * Ads Performance in IR's simpler phone CRM (ir-simple.ts; 2026-12-27, the owner: "Ads Performance 也改成简化版"): one figure
 * large with its days as one line, the other chosen figures under it — a tap makes one the large figure, its line and the
 * ads' column — and an ad's name, its run line and that figure alone until the ad is opened. phone-ads-perf.tsx reads and
 * works everything out as before and hands it over; which figures show, and the marketing fee, are behind "Change figures".
 */
import { useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { FeeEdit } from "./fee-edit";
import { Ic } from "./icons4a";
import { BTN, CUT, GLASS, NUM, RULE, WORDS, fs } from "./ir-pages";
import { ReplyBar } from "./reply-bar";

type Change = { t: string; good: boolean } | null;
interface Opt { key: string; label: string; on: boolean; pick: () => void; n?: number }
export interface IrAd {
  id: string; name: string; url: string; run: string;
  value: (k: string) => string; change: (k: string) => Change; leads: string[]; appts: string[];
  replies: { replied: string[]; noReply: string[]; appt: string[]; won: string[] };
}
export interface IrAdsPerfProps {
  head?: ReactNode; keys: string[]; setKeys: (k: string[]) => void; max: number; label: (k: string) => string;
  offer: [string, [string, string, string][]][];
  value: (k: string) => string; change: (k: string) => Change; days: string[]; series: Record<string, (number | null)[]>; show: (k: string, v: number | null) => string;
  period: { word: string; opts: Opt[] }; source: { word: string; brands: Opt[]; opts: Opt[] }; status: { word: string; n: number; opts: Opt[] };
  menu: "per" | "src" | "st" | null; setMenu: (m: "per" | "src" | "st" | null) => void;
  cmp?: { words: string; clear: () => void }; fee?: { value: number; save?: (n: number) => void };
  ads: IrAd[]; openList?: (title: string, ids: string[]) => void; live: boolean;
}
const LINK: CSSProperties = { ...BTN, minHeight: "44px", display: "flex", alignItems: "center", gap: "4px", fontSize: fs(15), fontWeight: 600, color: "var(--crm-rust)" };
const tone = (c: Change) => (c?.good ? "var(--crm-st-won)" : "var(--crm-warn)");
/** "2026-12-09" → "9 Dec". */
const dayOf = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }).replace("Sept", "Sep"); };
/** "3 (25%)" reads "3", its rate said apart. */
const parts = (v: string) => { const m = /^(.+?) \(([^()]+%)\)$/.exec(v); return m ? { n: m[1], pct: m[2] } : { n: v, pct: "" }; };
const EXTRA = ["leads", "appt", "showup", "won", "spend", "cpl"];

export function IrAdsPerf(p: IrAdsPerfProps) {
  const [at, setAt] = useState(p.keys[0]), [ad, setAd] = useState<string | null>(null), [edit, setEdit] = useState(false);
  // A figure taken off while it was the large one: the first of the rest.
  const k = p.keys.includes(at) ? at : p.keys[0], big = parts(p.value(k)), d = p.change(k), rm = /^RM\s*/.test(big.n);
  const word = (id: "per" | "src" | "st", say: string, text: string) => (
    <button type="button" aria-label={say} aria-expanded={p.menu === id} onClick={() => p.setMenu(p.menu === id ? null : id)} style={{ ...BTN, flex: "0 1 auto", minWidth: 0, height: "44px", display: "flex", alignItems: "center", gap: "5px", color: p.menu === id ? "var(--crm-ink)" : "inherit" }}><span style={CUT}>{text}</span><span style={{ flex: "none", display: "flex" }}><Ic name="chevron-down" size={15} /></span></button>
  );
  const choices = (name: string, opts: Opt[]) => (
    <div role="group" aria-label={name} style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
      {opts.map(o => <button key={o.key} type="button" aria-pressed={o.on} onClick={() => { p.setMenu(null); o.pick(); }}
        style={{ ...BTN, ...NUM, minHeight: "40px", padding: "0 14px", borderRadius: "20px", fontSize: fs(14), fontWeight: 600, background: o.on ? "var(--crm-rust)" : "var(--crm-field)", color: o.on ? "var(--crm-on)" : "var(--crm-ink)" }}>{o.label}{o.n != null && ` ${o.n}`}</button>)}
    </div>
  );
  return (
    <main data-ir-ads="" style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", scrollbarWidth: "none", padding: "6px 20px 28px", display: "flex", flexDirection: "column", gap: "14px" }}>
      {p.head}
      <div data-ads-filters="" style={{ flex: "none", display: "flex", flexDirection: "column" }}>
        <div style={{ ...NUM, display: "flex", alignItems: "center", gap: "16px", fontSize: fs(15), color: WORDS }}>
          {word("per", `Period: ${p.period.word}`, p.period.word)}{word("src", `Source: ${p.source.word}`, p.source.word)}{word("st", `Status: ${p.status.word}`, `${p.status.word} ${p.status.n}`)}
        </div>
        {p.menu && <div style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "2px 0 8px" }}>
          {p.menu === "per" && choices("Period", p.period.opts)}
          {p.menu === "src" && p.source.brands.length > 1 && choices("Brand", p.source.brands)}
          {p.menu === "src" && choices("Source", p.source.opts)}
          {p.menu === "st" && choices("Status", p.status.opts)}
        </div>}
      </div>

      <section style={{ flex: "none", display: "flex", flexDirection: "column", gap: "4px" }}>
        <div data-ads-big="" style={{ ...NUM, display: "flex", alignItems: "baseline", gap: "8px" }}>
          {rm && <span style={{ fontSize: fs(22), fontWeight: 500, color: "var(--crm-rust)" }}>RM</span>}
          <span style={{ fontSize: fs(big.n.length > 12 ? 44 : 58), fontWeight: 300, letterSpacing: "-0.045em", lineHeight: 1.05 }}>{big.n.replace(/^RM\s*/, "")}</span>
          {big.pct && <span style={{ fontSize: fs(17), color: WORDS }}>{big.pct}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: "6px", fontSize: fs(15), color: WORDS }}>
          <span>{p.label(k)}</span>
          {d && <span data-delta="" style={{ fontWeight: 600, color: tone(d) }}>{d.t}</span>}
          {p.cmp && <span style={{ ...NUM, display: "flex", alignItems: "center" }}>{p.cmp.words}<button type="button" aria-label="Stop comparing" onClick={p.cmp.clear} style={{ ...BTN, width: "44px", height: "44px", margin: "-10px 0", display: "grid", placeItems: "center" }}><Ic name="x" size={15} /></button></span>}
        </div>
        <Days key={k} days={p.days} v={p.series[k] ?? []} say={i => `${dayOf(p.days[i])}: ${p.show(k, p.series[k]?.[i] ?? null)}`} name={p.label(k)} />
      </section>

      {p.keys.length > 1 && <div data-ads-figures="" role="group" aria-label="Figures" style={{ ...GLASS, display: "grid", gridTemplateColumns: `repeat(${p.keys.length - 1}, minmax(0,1fr))`, padding: "4px 0" }}>
        {p.keys.filter(x => x !== k).map((x, i) => { const v = parts(p.value(x)), c = p.change(x); return (
          <button key={x} type="button" aria-label={`${p.label(x)} ${p.value(x)}, show it large`} onClick={() => setAt(x)} style={{ ...BTN, ...NUM, minWidth: 0, minHeight: "64px", padding: "8px 6px 8px 14px", borderLeft: i ? RULE : 0, display: "flex", flexDirection: "column", justifyContent: "center", gap: "2px" }}>
            <span style={{ ...CUT, fontSize: fs(13), color: WORDS }}>{p.label(x)}</span>
            <span style={{ ...CUT, fontSize: fs(v.n.length > 9 ? 15 : 18), fontWeight: 600 }}>{v.n}{v.pct && <span style={{ marginLeft: "5px", fontSize: fs(13), fontWeight: 400, color: WORDS }}>{v.pct}</span>}</span>
            {c && <span style={{ fontSize: fs(12), fontWeight: 600, color: tone(c) }}>{c.t}</span>}
          </button>); })}
      </div>}
      <button type="button" onClick={() => setEdit(true)} style={{ ...LINK, flex: "none", alignSelf: "flex-start", margin: "-8px 0" }}>{p.fee ? "Change figures and fee" : "Change figures"}<Ic name="chevron-right" size={16} /></button>

      <section data-ads-list="" style={{ flex: "none", display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", minHeight: "44px", fontSize: fs(13), color: WORDS }}>
          <h2 style={{ margin: 0, fontSize: fs(17), fontWeight: 600, color: "var(--crm-ink)" }}>Ads <span style={{ ...NUM, fontWeight: 400, color: WORDS }}>{p.ads.length}</span></h2><span>{p.label(k)}</span>
        </div>
        {!p.ads.length && <p style={{ margin: "4px 0 0", fontSize: fs(14), color: WORDS }}>No leads from an ad in this period.</p>}
        {p.ads.map(a => { const on = ad === a.id, c = a.change(k), go = (t: string, ids: string[]) => (p.openList && ids.length ? () => p.openList!(`${t} · ${a.name} · ${p.period.word}`, ids) : undefined);
          return (
            <div key={a.id} data-ad-row="" style={{ borderTop: RULE }}>
              <button type="button" aria-expanded={on} onClick={() => setAd(on ? null : a.id)} style={{ ...BTN, width: "100%", minHeight: "58px", padding: "8px 0", display: "flex", alignItems: "center", gap: "12px" }}>
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" }}>
                  <span style={on ? { fontSize: fs(16), fontWeight: 600, overflowWrap: "anywhere" } : { ...CUT, fontSize: fs(16) }}>{a.name}</span>
                  {a.run && <span data-ad-run="" style={{ ...CUT, fontSize: fs(13), color: WORDS }}>{a.run}</span>}
                </span>
                <span style={{ ...NUM, flex: "none", display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
                  <span style={{ fontSize: fs(17), fontWeight: 600 }}>{parts(a.value(k)).n}</span>
                  {c && <span style={{ fontSize: fs(12), fontWeight: 600, color: tone(c) }}>{c.t}</span>}
                </span>
              </button>
              {on && <div style={{ ...GLASS, margin: "2px 0 14px", padding: "6px 14px 8px", display: "flex", flexDirection: "column" }}>
                {[...new Set([...p.keys, ...EXTRA])].map(x => <Line key={x} label={p.label(x)} value={a.value(x)} c={a.change(x)} go={x === "leads" ? go("Leads", a.leads) : x === "appt" ? go("Appointments", a.appts) : undefined} />)}
                {a.replies.replied.length + a.replies.noReply.length > 0 && <div data-ad-replies="" style={{ minHeight: "44px", display: "flex", alignItems: "center" }}>
                  <ReplyBar replied={a.replies.replied} noReply={a.replies.noReply} appt={a.replies.appt} won={a.replies.won} size={11} bar={44}
                    openReplied={go("Replied", a.replies.replied)} openNoReply={go("No reply", a.replies.noReply)} openAppt={go("Appointments", a.replies.appt)} openWon={go("Won", a.replies.won)} />
                </div>}
                {a.url && <a href={a.url} target="_blank" rel="noopener noreferrer" aria-label="View ad" style={{ ...LINK, textDecoration: "none" }}>View ad<Ic name="arrow-up-right" size={16} /></a>}
              </div>}
            </div>); })}
      </section>
      {!p.live && <span style={{ fontSize: fs(13), color: WORDS }}>Spend and costs come from Ads Manager on the live CRM.</span>}
      {edit && <Figures p={p} close={() => setEdit(false)} />}
    </main>
  );
}

/** One of an ad's own figures; one with customers behind it opens them. */
function Line({ label, value, c, go }: { label: string; value: string; c: Change; go?: () => void }) {
  const st: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", width: "100%", minHeight: go ? "44px" : "36px", fontSize: fs(14) };
  const inner = <><span style={{ color: WORDS }}>{label}</span><span style={{ ...NUM, display: "flex", alignItems: "center", gap: "8px", fontWeight: 600 }}>{c && <span style={{ fontSize: fs(12), color: tone(c) }}>{c.t}</span>}{value}{go && <Ic name="chevron-right" size={14} />}</span></>;
  return go ? <button type="button" onClick={go} style={{ ...BTN, ...st }}>{inner}</button> : <div style={st}>{inner}</div>;
}

/** The large figure day by day; a finger along the line says a day's figure. */
function Days({ days, v, say, name }: { days: string[]; v: (number | null)[]; say: (i: number) => string; name: string }) {
  const [on, setOn] = useState<number | null>(null);
  const H = 104, n = days.length, top = Math.max(0, ...v.map(x => x ?? 0));
  if (!top || n < 2) return <p style={{ margin: "6px 0 0", fontSize: fs(13), color: WORDS }}>{!top ? "Nothing day by day yet." : say(0)}</p>;
  const x = (i: number) => (i / (n - 1)) * 100, y = (i: number) => H - 6 - ((v[i] ?? 0) / top) * (H - 14);
  // A day with no figure of its own (a rate with nothing to divide by) is skipped, not drawn as nought.
  const path = v.flatMap((d, i) => (d == null ? [] : [`${x(i).toFixed(2)} ${y(i).toFixed(1)}`])), first = v.findIndex(d => d != null), last = v.length - 1 - [...v].reverse().findIndex(d => d != null);
  const at = (e: PointerEvent<HTMLDivElement>) => { const b = e.currentTarget.getBoundingClientRect(); if (b.width) setOn(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - b.left) / b.width) * (n - 1))))); };
  return (
    <div data-ads-days="" style={{ marginTop: "8px" }}>
      <div role="img" aria-label={`${name} day by day`} onPointerDown={at} onPointerMove={at} style={{ position: "relative", height: `${H}px`, touchAction: "pan-y", cursor: "pointer" }}>
        <svg aria-hidden viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          <path d={`M${path.join("L")}L${x(last)} ${H}L${x(first)} ${H}Z`} fill="var(--crm-rust)" opacity=".13" />
          <path d={`M${path.join("L")}`} fill="none" stroke="var(--crm-rust)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        {on != null && <span aria-hidden style={{ position: "absolute", left: `${x(on)}%`, top: 0, bottom: 0, width: "1px", background: "var(--crm-line)" }} />}
        {on != null && v[on] != null && <span aria-hidden style={{ position: "absolute", left: `${x(on)}%`, top: `${y(on)}px`, width: "10px", height: "10px", margin: "-5px 0 0 -5px", borderRadius: "50%", background: "var(--crm-rust)" }} />}
      </div>
      <div style={{ ...NUM, display: "flex", justifyContent: "space-between", minHeight: "24px", alignItems: "center", fontSize: fs(13), color: WORDS }}>
        <span>{dayOf(days[0])}</span><span aria-live="polite" style={{ fontWeight: 600, color: "var(--crm-ink)" }}>{on != null && say(on)}</span><span>{dayOf(days[n - 1])}</span>
      </div>
    </div>
  );
}

/** Which figures the page shows (one at least, four at most), and the viewer's own marketing fee. */
function Figures({ p, close }: { p: IrAdsPerfProps; close: () => void }) {
  return (
    <div onClick={close} style={{ position: "absolute", inset: 0, zIndex: 20, display: "flex", flexDirection: "column", justifyContent: "flex-end", background: "rgba(0,0,0,.45)" }}>
      <div role="dialog" aria-label="Figures" onClick={e => e.stopPropagation()} style={{ maxHeight: "82%", display: "flex", flexDirection: "column", borderRadius: "24px 24px 0 0", background: "var(--crm-card)" }}>
        <div style={{ flex: "none", display: "flex", alignItems: "center", gap: "10px", padding: "14px 9px 6px 20px" }}>
          <span style={{ flex: 1, fontSize: fs(18), fontWeight: 600 }}>Figures</span>
          <span style={{ ...NUM, fontSize: fs(14), color: WORDS }}>{p.keys.length} of {p.max}</span>
          <button type="button" aria-label="Close" onClick={close} style={{ ...BTN, width: "44px", height: "44px", display: "grid", placeItems: "center", color: WORDS }}><Ic name="x" size={20} /></button>
        </div>
        <div style={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: "0 20px calc(20px + var(--safe-bottom, 0px))" }}>
          {p.fee && <div style={{ ...GLASS, ...NUM, minHeight: "96px", marginBottom: "10px", padding: "13px 16px", background: "var(--crm-field)", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "6px" }}><FeeEdit tile value={p.fee.value} save={p.fee.save} size={15} /></div>}
          {p.keys.length >= p.max && <p style={{ margin: "4px 0", fontSize: fs(14), color: WORDS }}>{`${p.max} at most. Take one off to add another.`}</p>}
          {p.offer.map(([g, list]) => <section key={g} style={{ paddingTop: "8px" }}>
            <h2 style={{ margin: 0, padding: "6px 0", fontSize: fs(14), fontWeight: 600, color: WORDS }}>{g}</h2>
            {list.map(([key, name, about]) => { const on = p.keys.includes(key), rest = on ? p.keys.length <= 1 : p.keys.length >= p.max; return (
              <button key={key} type="button" aria-pressed={on} disabled={rest} onClick={() => p.setKeys(on ? p.keys.filter(x => x !== key) : [...p.keys, key])}
                style={{ ...BTN, width: "100%", minHeight: "56px", padding: "8px 0", borderTop: RULE, display: "flex", alignItems: "center", gap: "12px", opacity: !on && rest ? .45 : 1, cursor: rest ? "default" : "pointer" }}>
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: "1px" }}><span style={{ fontSize: fs(16) }}>{name}</span><span style={{ fontSize: fs(13), lineHeight: 1.35, color: WORDS, whiteSpace: "normal" }}>{about}</span></span>
                <span aria-hidden style={{ flex: "none", width: "24px", height: "24px", borderRadius: "50%", display: "grid", placeItems: "center", background: on ? "var(--crm-rust)" : "var(--crm-field)", color: "var(--crm-on)" }}>{on && <Ic name="check" size={14} />}</span>
              </button>); })}
          </section>)}
        </div>
      </div>
    </div>
  );
}
