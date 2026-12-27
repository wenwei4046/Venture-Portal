"use client";
/**
 * Insight › Overview in IR's simpler phone CRM (ir-simple.ts): the sales as one figure, Leads → Appointments → Showed up →
 * Won as four rows, the ads and the teams by their leads, appointments and won. Everything else the Overview had is one tap away:
 * every figure with its change, the sales by month, the marketing fee and the brands on All figures; an ad's spend, per lead, appointments,
 * replies and teams, and a team's reply, appointments and people, on its own row. The figures are PhoneOverview's own.
 */
import { useState, type CSSProperties, type ReactNode } from "react";
import type { SourcePick } from "@/lib/member/crm-source";
import { FeeEdit } from "./fee-edit";
import { Ic } from "./icons4a";
import { ReplyBar } from "./reply-bar";
import { PHONE_TYPE, typePx } from "./type";
import { mins, pctOf, rm, rm2, type OverviewFigures, type SalesMonth, type overviewTiles } from "./insight-overview";

const fs = (px: number) => typePx(Math.round((px / PHONE_TYPE) * 100) / 100);
const BTN: CSSProperties = { border: 0, background: "transparent", font: "inherit", color: "inherit", cursor: "pointer", padding: 0, margin: 0, boxSizing: "border-box", textAlign: "left" };
const NUM: CSSProperties = { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
const CUT: CSSProperties = { minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
const COLS = "minmax(0,1fr) 50px 48px 42px";
const GLASS: CSSProperties = { borderRadius: "20px", background: "var(--rv-glass-card)", boxShadow: "var(--rv-glass-edge)", boxSizing: "border-box" };
const WORDS = "var(--crm-muted)", GOOD = "var(--crm-st-won)";

type Tile = ReturnType<typeof overviewTiles>[number];
export interface OvPeriod { label: string; dates: string; vs: string; open: () => void; cmp: () => void }

/** "+12%" → "12% more"; a time → "15 min faster"; points stay points. */
export function changeWords(t: Pick<Tile, "label" | "d">): string {
  if (!t.d || t.d === "—") return "";
  const m = /^([+−])(.+)$/.exec(t.d);
  if (!m) return t.d === "0 min" ? "Same as before" : t.d === "New" ? "None before" : t.d;
  if (/pts$/.test(m[2])) return m[2] === "0 pts" ? "Same rate" : `${m[2].replace(/ pts$/, m[2] === "1 pts" ? " point" : " points")} ${m[1] === "+" ? "higher" : "lower"}`;
  if (/min$/.test(m[2])) return `${m[2]} ${m[1] === "+" ? "slower" : "faster"}`;
  return m[2] === "0%" ? "Same as before" : `${m[2]} ${m[1] === "+" ? "more" : "less"}`;
}

/** "vs Nov" in a sentence: "with Nov". */
const against = (vs: string) => vs.replace(/^vs /, "with ");

/** The plain title row and the words under it that move between Insight's sides. */
export function IrInsightHead({ title, house, exit, tabs }: { title: string; house: boolean; exit: () => void; tabs: { label: string; on: boolean; pick: () => void; aria?: string }[] }) {
  return (
    <div data-team-head="" style={{ flex: "none", display: "flex", flexDirection: "column", gap: "6px" }}>
      <div style={{ display: "flex", alignItems: "center", minHeight: "44px", marginRight: "-11px" }}>
        <h1 title={title} style={{ flex: 1, minWidth: 0, margin: 0, fontSize: fs(28), fontWeight: 600, letterSpacing: "-0.025em", lineHeight: 1.2 }}>Insight</h1>
        {house && <button type="button" onClick={exit} title="Back to Revenue app" aria-label="Back to Revenue app" style={{ ...BTN, width: "44px", height: "44px", display: "grid", placeItems: "center" }}><Ic name="house" size={22} sw={1.8} /></button>}
      </div>
      {tabs.length > 0 && <IrTabs items={tabs} />}
    </div>
  );
}
export function IrTabs({ items }: { items: { label: string; on: boolean; pick: () => void; aria?: string; n?: number | string }[] }) {
  return (
    <div data-drag-scroll="1" style={{ display: "flex", alignItems: "center", gap: "22px", margin: "0 -20px", padding: "0 20px", overflowX: "auto", scrollbarWidth: "none", userSelect: "none" }}>
      {items.map(t => (
        <button key={t.label} type="button" onClick={t.pick} aria-pressed={t.on} aria-label={t.aria} style={{ ...BTN, flex: "none", height: "44px", display: "flex", alignItems: "center", gap: "6px", fontSize: fs(15), fontWeight: t.on ? 650 : 500, whiteSpace: "nowrap", color: t.on ? "var(--crm-ink)" : WORDS }}>
          {t.label}{t.n != null && <span style={{ ...NUM, fontWeight: 500, color: WORDS }}>{t.n}</span>}
        </button>
      ))}
    </div>
  );
}

export interface IrOverviewProps {
  f: OverviewFigures; tiles: Tile[]; months: SalesMonth[]; money: boolean; src: SourcePick; setSrc: (s: SourcePick) => void; brands: [SourcePick, string][];
  period?: OvPeriod; fee?: { value: number; save?: (n: number) => void };
  all: boolean; setAll: (on: boolean) => void;
  openAds?: () => void; openTeam?: () => void; openList?: (title: string, ids: string[]) => void;
  colourOf: (key: string) => string;
}

export function IrOverview(p: IrOverviewProps) {
  const { f, tiles, money } = p, w = f.work;
  const [ad, setAd] = useState<string | null>(null), [team, setTeam] = useState<string | null>(null), [allAds, setAllAds] = useState(false), [pickBrand, setPickBrand] = useState(false);
  const tile = (label: string) => tiles.find(t => t.label === label);
  const sales = tile("Total sales")!, salesWords = changeWords(sales);
  const steps: [string, number, string][] = [["Leads", w.leads, ""], ["Appointments", w.booked, w.leads ? pctOf(w.apptRate) : ""], ["Showed up", w.came, w.due ? pctOf(w.showRate) : ""], ["Won", w.won, w.came ? pctOf((w.won / w.came) * 100) : ""]];
  const top = Math.max(1, ...steps.map(s => s[1]));
  const brandName = p.src === "all" ? "All brands" : p.brands.find(b => b[0] === p.src)?.[1] ?? "All brands";

  /** The period and the brand, one line: the dates open the date sheet, the brand its three choices under it. */
  const range = (more?: ReactNode) => (
    <div style={{ flex: "none", display: "flex", flexDirection: "column" }}>
      <div data-ov-period="" style={{ display: "flex", alignItems: "center", gap: "16px", minHeight: "44px", fontSize: fs(15), color: WORDS }}>
        {p.period && <button type="button" onClick={p.period.open} aria-label={`Period: ${p.period.label}`} style={{ ...BTN, ...CUT, height: "44px", display: "flex", alignItems: "center", gap: "5px" }}><span style={CUT}>{p.period.dates || p.period.label}</span><Ic name="chevron-down" size={15} /></button>}
        <button type="button" onClick={() => setPickBrand(!pickBrand)} aria-expanded={pickBrand} aria-label={`Brand: ${brandName}`} style={{ ...BTN, flex: "none", height: "44px", display: "flex", alignItems: "center", gap: "5px" }}>{brandName}<Ic name="chevron-down" size={15} /></button>
        {more}
      </div>
      {pickBrand && <div role="group" aria-label="Brand" data-ov-brand="" style={{ display: "flex", gap: "8px", flexWrap: "wrap", paddingBottom: "10px" }}>
        {p.brands.map(([k, label]) => <button key={k} type="button" aria-pressed={p.src === k} onClick={() => { p.setSrc(k); setPickBrand(false); }}
          style={{ ...BTN, height: "40px", padding: "0 16px", borderRadius: "20px", fontSize: fs(14), fontWeight: 600, background: p.src === k ? "var(--crm-rust)" : "var(--crm-field)", color: p.src === k ? "var(--crm-on)" : "var(--crm-ink)" }}>{label}</button>)}
      </div>}
    </div>
  );
  const head = (title: string, go: (() => void) | undefined, aria: string) => (
    <div style={{ display: "grid", gridTemplateColumns: COLS, alignItems: "center", fontSize: fs(13), color: WORDS }}>
      <h2 style={{ margin: 0, fontSize: fs(17), fontWeight: 600, color: "var(--crm-ink)" }}>
        {go ? <button type="button" onClick={go} aria-label={aria} style={{ ...BTN, height: "44px", display: "flex", alignItems: "center", gap: "4px" }}>{title}<Ic name="chevron-right" size={16} /></button> : <span style={{ display: "flex", alignItems: "center", height: "44px" }}>{title}</span>}
      </h2>
      <span style={{ textAlign: "right" }}>Leads</span><span style={{ textAlign: "right" }}>Appt</span><span style={{ textAlign: "right" }}>Won</span>
    </div>
  );
  const row = (key: string, name: ReactNode, leads: number, appt: number, won: number, open: boolean, toggle: () => void, more: ReactNode) => (
    <div key={key} style={{ display: "flex", flexDirection: "column" }}>
      <button type="button" onClick={toggle} aria-expanded={open} style={{ ...BTN, ...NUM, display: "grid", gridTemplateColumns: COLS, alignItems: "center", width: "100%", minHeight: "46px", fontSize: fs(16) }}>
        <span style={{ ...CUT, paddingRight: "8px", fontWeight: open ? 600 : 400 }}>{name}</span>
        <span style={{ textAlign: "right" }}>{leads}</span><span style={{ textAlign: "right" }}>{appt}</span><span style={{ textAlign: "right", fontWeight: 600, color: "var(--crm-rust)" }}>{won}</span>
      </button>
      {open && <div style={{ ...GLASS, margin: "2px 0 12px", padding: "6px 14px 12px", display: "flex", flexDirection: "column" }}>{more}</div>}
    </div>
  );
  /** A line of a row's own figures: words left, the figure right; a figure with customers behind it opens them. */
  const line = (label: string, value: string, go?: () => void) => {
    const inner = <><span style={{ color: WORDS }}>{label}</span><span style={{ ...NUM, display: "flex", alignItems: "center", gap: "4px", fontWeight: 600 }}>{value}{go && <Ic name="chevron-right" size={14} />}</span></>;
    const st: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", width: "100%", minHeight: go ? "44px" : "36px", fontSize: fs(14) };
    return go ? <button key={label} type="button" onClick={go} style={{ ...BTN, ...st }}>{inner}</button> : <div key={label} style={st}>{inner}</div>;
  };
  const list = (title: string, ids: string[]) => (p.openList && ids.length ? () => p.openList!(title, ids) : undefined);
  const small = (cols: string, heads: string[], rows: { key: string; name: string; dot?: string; v: string[] }[]) => (
    <div style={{ display: "flex", flexDirection: "column", paddingTop: "6px" }}>
      <div style={{ display: "grid", gridTemplateColumns: cols, columnGap: "6px", fontSize: fs(12), color: WORDS, minHeight: "26px", alignItems: "center" }}>{heads.map((h, i) => <span key={h || i} style={{ textAlign: i ? "right" : "left" }}>{h}</span>)}</div>
      {rows.map(r => <div key={r.key} style={{ ...NUM, display: "grid", gridTemplateColumns: cols, columnGap: "6px", alignItems: "center", minHeight: "36px", fontSize: fs(13) }}>
        <span style={{ minWidth: 0, display: "flex", alignItems: "center", gap: "8px" }}>{r.dot && <span style={{ flex: "none", width: "8px", height: "8px", borderRadius: "50%", background: r.dot }} />}<span style={CUT}>{r.name}</span></span>
        {r.v.map((v, i) => <span key={i} style={{ textAlign: "right" }}>{v}</span>)}
      </div>)}
    </div>
  );
  const ads = allAds ? f.adRows : f.adRows.slice(0, 5);

  return (<>
    {range()}
    <div data-ov-sum="" style={{ flex: "none", display: "flex", flexDirection: "column", gap: "4px" }}>
      <div style={{ ...NUM, display: "flex", alignItems: "baseline", gap: "8px" }}>
        <span style={{ fontSize: fs(22), fontWeight: 500, color: "var(--crm-rust)" }}>RM</span>
        <span style={{ fontSize: fs(sales.value.length > 12 ? 44 : 58), fontWeight: 300, letterSpacing: "-0.045em", lineHeight: 1.05 }}>{sales.value.replace(/^RM\s*/, "")}</span>
      </div>
      <button type="button" onClick={p.period?.cmp} disabled={!p.period} aria-label={`Total sales ${sales.value}, compared ${p.period?.vs ?? ""}. Change the comparison`} style={{ ...BTN, alignSelf: "flex-start", minHeight: "28px", fontSize: fs(15), color: WORDS }}>
        Total sales{sales.d === "New" ? `, none ${against(p.period?.vs ?? "before").replace(/^with /, "in ")}` : salesWords && <>, <span style={{ fontWeight: 600, color: sales.good ? GOOD : "var(--crm-warn)" }}>{salesWords}</span>{p.period && ` ${p.period.vs}`}</>}
      </button>
    </div>

    <div data-ov-steps="" style={{ flex: "none", display: "flex", flexDirection: "column", gap: "2px" }}>
      {steps.map(([label, n, pct], i) => (
        <div key={label} style={{ ...NUM, display: "grid", gridTemplateColumns: "112px minmax(0,1fr) auto", alignItems: "center", gap: "10px", minHeight: "42px", fontSize: fs(15) }}>
          <span>{label}</span>
          <span style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            <span aria-hidden style={{ flex: `0 1 ${Math.round((n / top) * 72)}%`, minWidth: n ? "14px" : "4px", height: "14px", borderRadius: "7px", background: i === 3 ? "var(--crm-rust)" : "var(--crm-ink)", opacity: i === 3 ? 1 : [.58, .42, .3][i] }} />
            {pct && <span style={{ flex: "none", fontSize: fs(13), color: WORDS }}>{pct}</span>}
          </span>
          <span style={{ fontSize: fs(19), fontWeight: 600 }}>{n.toLocaleString("en-MY")}</span>
        </div>
      ))}
      <button type="button" onClick={() => p.setAll(true)} style={{ ...BTN, alignSelf: "flex-start", height: "44px", display: "flex", alignItems: "center", gap: "4px", fontSize: fs(15), fontWeight: 600, color: "var(--crm-rust)" }}>{money ? "Ad cost and all figures" : "All figures"}<Ic name="chevron-right" size={16} /></button>
    </div>

    <section data-ov-ads="" style={{ flex: "none", display: "flex", flexDirection: "column" }}>
      {head("Ads", p.openAds, "Ads performance")}
      {ads.map(a => {
        const split = f.adTeams.find(x => x.id === a.id)?.teams ?? [];
        return row(a.id, a.name, a.leads, a.appt, a.won, ad === a.id, () => setAd(ad === a.id ? null : a.id), <>
          {a.brand && line("Brand", a.brand)}
          {money && line("Spend", a.paid ? rm(a.spend) : "—")}
          {money && line("Cost per lead", a.paid ? rm2(a.cpl) : "—")}
          {line("Leads", String(a.leads), list(`Leads · ${a.name}`, a.leadIds))}
          {line("Appointments", String(a.appt), list(`Appointments · ${a.name}`, a.apptIds))}
          {a.repliedIds.length + a.noReplyIds.length > 0 && <div data-ov-replies="" style={{ padding: "8px 0 4px" }}>
            <ReplyBar replied={a.repliedIds} noReply={a.noReplyIds} appt={a.tplApptIds} won={a.tplWonIds} size={11} bar={44}
              openWon={list(`Won · ${a.name}`, a.tplWonIds)} openAppt={list(`Appointments · ${a.name}`, a.tplApptIds)}
              openReplied={list(`Replied · ${a.name}`, a.repliedIds)} openNoReply={list(`No reply · ${a.name}`, a.noReplyIds)} />
          </div>}
          {split.length > 0 && small("minmax(0,1fr) 44px 44px 40px", ["Teams", "Leads", "Appt", "Won"], split.map(t => ({ key: t.name, name: t.name, dot: t.key ? p.colourOf(t.key) : "var(--crm-faint-2)", v: [String(t.leads), String(t.booked), String(t.won)] })))}
        </>);
      })}
      {!f.adRows.length && <p style={{ margin: "4px 0 0", fontSize: fs(14), color: WORDS }}>No ad brought a lead in this period.</p>}
      {f.adRows.length > 5 && <button type="button" onClick={() => setAllAds(!allAds)} style={{ ...BTN, alignSelf: "flex-start", height: "44px", fontSize: fs(14), fontWeight: 600, color: "var(--crm-rust)" }}>{allAds ? "Show fewer" : `Show all ${f.adRows.length} ads`}</button>}
    </section>

    <section data-ov-team="" style={{ flex: "none", display: "flex", flexDirection: "column" }}>
      {head("Teams", p.openTeam, "Team performance")}
      {f.teams.map(t => row(t.key || "nobody", <span style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}><span style={{ flex: "none", width: "8px", height: "8px", borderRadius: "50%", background: t.key ? p.colourOf(t.key) : "var(--crm-faint-2)" }} /><span style={CUT}>{t.name}</span></span>,
        t.leads, t.booked, t.won, team === (t.key || "nobody"), () => setTeam(team === (t.key || "nobody") ? null : t.key || "nobody"), <>
          {line("Average reply", mins(t.avgReply))}
          {line("Appointments", `${t.booked}${t.leads && t.apptRate != null ? ` (${pctOf(t.apptRate)})` : ""}`)}
          {t.people.length > 0 && small("minmax(0,1fr) 38px 84px 38px 34px", ["", "Leads", "Reply", "Appt", "Won"], t.people.map(x => ({ key: x.id, name: x.name, v: [String(x.leads), mins(x.avgReply), String(x.booked), String(x.won)] })))}
        </>))}
    </section>

    {p.all && <IrAllFigures {...p} range={range} />}
  </>);
}

/** The sales month by month under the period's own figure; a month tapped says its amount. */
export function SalesLine({ months, tap = "Tap" }: { months: SalesMonth[]; tap?: string }) {
  const [on, setOn] = useState<string | null>(null);
  const n = months.length, top = Math.max(1, ...months.map(m => m.sales)), H = 76;
  const at = months.map((m, i) => [((i + .5) / n) * 100, H - 6 - (m.sales / top) * (H - 14)]);
  const path = at.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(2)} ${y.toFixed(1)}`).join("");
  const pick = months.find(m => m.key === on), last = months[n - 1], dot = pick ? months.indexOf(pick) : n - 1;
  return (
    <div data-ov-months="" style={{ marginTop: "10px" }}>
      <div style={{ position: "relative", height: `${H}px` }}>
        <svg aria-hidden viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          <path d={`${path}L${at[n - 1][0]} ${H}L${at[0][0]} ${H}Z`} fill="var(--crm-rust)" opacity=".13" />
          <path d={path} fill="none" stroke="var(--crm-rust)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <span aria-hidden style={{ position: "absolute", left: `${at[dot][0]}%`, top: `${at[dot][1]}px`, width: "8px", height: "8px", margin: "-4px 0 0 -4px", borderRadius: "50%", background: "var(--crm-rust)" }} />
      </div>
      <div role="group" aria-label="Sales by month" style={{ display: "grid", gridTemplateColumns: `repeat(${n}, 1fr)`, marginTop: "-76px" }}>
        {months.map(m => <button key={m.key} type="button" aria-pressed={on === m.key} aria-label={`${m.label} ${m.year}${m.running ? " so far" : ""}, ${rm(m.sales)}`} onClick={() => setOn(on === m.key ? null : m.key)}
          style={{ ...BTN, position: "relative", paddingTop: `${H + 4}px`, minHeight: `${H + 24}px`, textAlign: "center", fontSize: fs(12), fontWeight: on === m.key ? 600 : 400, color: on === m.key ? "var(--crm-ink)" : WORDS }}>{m.label}</button>)}
      </div>
      <p aria-live="polite" style={{ ...NUM, margin: "2px 0 0", fontSize: fs(12), color: WORDS }}>{pick ? `${pick.label} ${pick.year}${pick.running ? " so far" : ""}: ${rm(pick.sales)}` : `By month${last.running ? `, ${last.label} so far` : ""}. ${tap} a month for its sales.`}</p>
    </div>
  );
}

export const NAMES: Record<string, string> = { "Avg. reply": "Average reply", "Appt rate": "Appointments", "Show-up": "Showed up", AOV: "Average order", "Per lead": "Cost per lead" };
/**
 * All figures (2026-12-27, the owner picked it from three drawings: "2的图表，表格用截图"): the sales with their months as a
 * line, then every figure a tile — Sales, Customers, Ad cost, and the brands when there are two.
 */
function IrAllFigures({ f, tiles, months, money, fee, period, setAll, range }: IrOverviewProps & { range: (more?: ReactNode) => ReactNode }) {
  const label = (t: string) => <span style={{ fontSize: fs(14), color: WORDS }}>{t}</span>;
  const words = (t: Tile) => { const w = changeWords(t); return w && <span style={{ fontSize: fs(13), lineHeight: 1.35, color: t.good ? GOOD : "var(--crm-warn)" }}>{w}</span>; };
  const card = (key: string, body: ReactNode, wide = false) => <div key={key} data-ov-tile={key} style={{ ...GLASS, ...NUM, minWidth: 0, gridColumn: wide ? "1 / -1" : undefined, minHeight: wide ? "82px" : "96px", padding: "13px 16px", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "6px" }}>{body}</div>;
  const big: CSSProperties = { ...CUT, fontSize: fs(22), fontWeight: 600, letterSpacing: "-0.02em", lineHeight: 1.2 };
  const tile = (name: string, wide = false) => {
    const t = tiles.find(x => x.label === name);
    if (!t) return null;
    // The Conversion is said as its rate: its count is Won's.
    const conv = name === "Conversion", pct = conv ? /^(\S+%) of (\S+)$/.exec(t.sub) : null;
    const value = pct ? pct[1] : conv ? "—" : t.value, under = pct ? `of ${pct[2]} who showed up` : name === "Appt rate" || name === "Show-up" ? t.sub : "";
    return card(name, <>
      <span style={{ display: "flex", justifyContent: "space-between", gap: "8px" }}>{label(NAMES[name] ?? name)}{wide && under && <span style={{ fontSize: fs(13), color: WORDS }}>{under}</span>}</span>
      <span style={{ display: "flex", minWidth: 0, ...(wide ? { alignItems: "baseline", justifyContent: "space-between", gap: "10px" } : { flexDirection: "column" as const }) }}>
        <span style={big}>{value}</span>{!wide && under && <span style={{ fontSize: fs(13), lineHeight: 1.35, color: WORDS }}>{under}</span>}{words(t)}
      </span>
    </>, wide);
  };
  const part = (title: string, body: ReactNode) => (
    <section style={{ flex: "none", display: "flex", flexDirection: "column", gap: "8px" }}>
      <h2 style={{ margin: 0, fontSize: fs(15), fontWeight: 600, color: WORDS }}>{title}</h2>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: "10px" }}>{body}</div>
    </section>
  );
  const sales = tiles.find(t => t.label === "Total sales")!;
  return (
    <div role="dialog" aria-label="All figures" data-ov-all="" style={{ position: "absolute", inset: 0, zIndex: 7, overflowY: "auto", scrollbarWidth: "none", boxSizing: "border-box", padding: "calc(8px + var(--safe-top, 0px)) 20px calc(32px + var(--safe-bottom, 0px))", display: "flex", flexDirection: "column", gap: "18px", background: "var(--rv-ambient)", backgroundColor: "var(--crm-page)", color: "var(--crm-ink)" }}>
      <div style={{ flex: "none" }}>
        <div style={{ display: "flex", alignItems: "center", minHeight: "44px", marginLeft: "-12px" }}>
          <button type="button" onClick={() => setAll(false)} aria-label="Back to Insight" style={{ ...BTN, width: "40px", height: "44px", display: "grid", placeItems: "center", color: "var(--crm-rust)" }}><Ic name="chevron-left" size={24} /></button>
          <h1 style={{ margin: 0, fontSize: fs(24), fontWeight: 600, letterSpacing: "-0.02em" }}>All figures</h1>
        </div>
        {range(period && <button type="button" onClick={period.cmp} aria-label={`Compared ${against(period.vs)}. Change the comparison`} style={{ ...BTN, flex: "none", height: "44px", display: "flex", alignItems: "center", gap: "5px" }}>{period.vs}<Ic name="chevron-down" size={15} /></button>)}
      </div>
      {part("Sales", <>
        <div data-ov-tile="Total sales" style={{ ...GLASS, ...NUM, gridColumn: "1 / -1", minWidth: 0, padding: "15px 16px 12px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>{label("Total sales")}{words(sales)}</div>
          <div style={{ ...CUT, fontSize: fs(38), fontWeight: 300, letterSpacing: "-0.035em", lineHeight: 1.2 }}>{sales.value}</div>
          {months.length > 1 && <SalesLine months={months} />}
        </div>
        {tile("AOV", !money)}{money && tile("ROAS")}
      </>)}
      {part("Customers", <>{["Leads", "Appt rate", "Show-up", "Won"].map(n => tile(n))}{tile("Avg. reply", true)}{tile("Conversion", true)}</>)}
      {money && part("Ad cost", <>{tile("Ads spend", !fee)}{fee && card("fee", <FeeEdit tile value={fee.value} save={fee.save} size={15} />)}{tile("Total cost")}{tile("Per lead")}</>)}
      {f.brands.length > 1 && part("Brands", f.brands.map(b => card(`brand-${b.key}`, <>
        {label(b.label)}
        <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}><span style={big}>{money ? rm(b.spend) : `${b.leads} ${b.leads === 1 ? "lead" : "leads"}`}</span>
          <span style={{ fontSize: fs(13), lineHeight: 1.35, color: WORDS }}>{money ? `${b.leads} ${b.leads === 1 ? "lead" : "leads"}, ${rm2(b.cpl)} each` : `${b.appt} appointments, ${b.won} won`}</span></span>
      </>, f.brands.length % 2 === 1 && b === f.brands[f.brands.length - 1])))}
    </div>
  );
}
