"use client";
/**
 * Insight › Overview on the desktop in IR's own look (2026-12-27, the owner: "电脑版也要玻璃感，简化，要容易看得懂，但是功能上要齐全"):
 * the sales as one figure with its months, Leads → Appointments → Showed up → Won as four bars, the other figures in one
 * strip, then the ads and the teams. Nothing of DeskOverview is missing: every figure keeps its change and its hover card; an
 * ad's brand and replies stand in its opened row, over its teams; the brand pills, the fee, the added columns and the
 * links are the same. The figures are vm/overview.ts's.
 */
import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import { CntPct } from "../shared/cnt-pct";
import { FeeEdit } from "../shared/fee-edit";
import { pctOf } from "../shared/insight-overview";
import { changeWords, NAMES, SalesLine } from "../shared/ir-insight";
import { ReplyBar } from "../shared/reply-bar";
import { DeskFigureTip } from "./Desk4a";
import { IrCard, IrSegs, IrTitle } from "./ir-desk-parts";
import { BTN, ColAdd, ColHead, figLink, figPress, R, ROW, TIGHT } from "./overview-parts";
import type { DeskOverview as OV } from "./vm/overview";

const WORDS = "var(--crm-muted)";
const HEAD: CSSProperties = { display: "grid", alignItems: "center", minHeight: "34px", font: "400 13px Inter, sans-serif", color: WORDS, borderBottom: "1px solid var(--crm-rule)" };
const WON: CSSProperties = { ...R, fontWeight: 600, color: "var(--crm-rust)" };
const NUM: CSSProperties = { fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };

export function IrDeskOverview({ o, src }: { o: OV; src?: { label: string; on: boolean; pick: () => void }[] }) {
  const [hov, setHov] = useState<string | null>(null), [ad, setAd] = useState<string | null>(null);
  const tile = (label: string) => o.tiles.find(t => t.label === label)!;
  const w = o.work, sales = tile("Total sales");
  const steps = [["Leads", w.leads, "", "Leads"], ["Appointments", w.booked, w.leads ? pctOf(w.apptRate) : "", "Appt rate"], ["Showed up", w.came, w.due ? pctOf(w.showRate) : "", "Show-up"], ["Won", w.won, w.came ? pctOf((w.won / w.came) * 100) : "", "Won"]] as const;
  const top = Math.max(1, ...steps.map(s => s[1]));
  const drawn = new Set(["Total sales", ...steps.map(s => s[3])]);
  const rest = o.tiles.filter(t => !drawn.has(t.label));
  const hover = (label: string) => ({ onMouseEnter: () => setHov(label), onMouseLeave: () => setHov(h => (h === label ? null : h)) });
  const tip = (label: string, last = false) => hov === label && <DeskFigureTip sub={tile(label).tip.sub} title={tile(label).tip.title} at="6px" last={last} />;
  /** A figure's change in words, green or red; the period it is against is said once, under the sales. */
  const change = (label: string) => { const t = tile(label), c = t.d === "New" ? "" : changeWords(t); return c ? <span style={{ color: t.good ? "var(--crm-st-won)" : "var(--crm-warn)" }}>{c}</span> : null; };

  const added = (n: number) => (n ? ` repeat(${n},minmax(0,0.9fr))` : "") + " 30px";
  const cols = (money: boolean, n: number) => `minmax(0,2.6fr) repeat(${money ? 5 : 3},minmax(0,0.9fr))${added(n)}`;
  const adCols = cols(o.money, o.adCol.cols.length), tmCols = `minmax(0,2.6fr) repeat(5,minmax(0,0.9fr))${added(o.teamCol.cols.length)}`;
  const extra = (v: string[]) => <>{v.map((x, k) => <span key={k} style={R}><CntPct text={x} /></span>)}<span /></>;
  const arrow = (on: boolean, shown = true) => <span aria-hidden style={{ flex: "none", width: "10px", fontSize: "9px", color: "var(--crm-faint)", transform: on ? "rotate(90deg)" : "none", visibility: shown ? "visible" : "hidden" }}>▶</span>;
  const cut: CSSProperties = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };

  return (
    <div data-insight-overview="" data-ir-desk-overview="" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      {(src || o.money) && (
        <div style={{ flex: "none", display: "flex", alignItems: "center", gap: "14px" }}>
          {src && <IrSegs label="Brand" items={src} />}
          {o.money && !o.ready && <span style={{ marginLeft: "auto", font: "400 13px Inter, sans-serif", color: WORDS }}>Reading spend from Ads Manager…</span>}
          {o.money && <FeeEdit value={o.fee.value} save={o.fee.save} size={13} style={{ marginLeft: o.ready ? "auto" : undefined }} />}
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.15fr)", gap: "20px" }}>
        <IrCard>
          <div data-ov-tile="Total sales" {...hover("Total sales")} style={{ position: "relative", alignSelf: "flex-start", margin: o.months.length > 1 ? 0 : "auto 0", display: "flex", flexDirection: "column", gap: "4px" }}>
            <span style={{ font: "400 14px Inter, sans-serif", color: WORDS }}>Total sales</span>
            <span style={{ ...NUM, display: "flex", alignItems: "baseline", gap: "8px", font: `400 ${sales.value.length > 13 ? 44 : 54}px/1.1 ${TIGHT}`, letterSpacing: "-0.04em", color: "var(--crm-ink)" }}>
              <span style={{ font: `500 22px ${TIGHT}`, letterSpacing: 0, color: "var(--crm-rust)" }}>RM</span>{sales.value.replace(/^RM\s*/, "")}
            </span>
            <span style={{ font: "500 14px Inter, sans-serif", color: WORDS }}>{change("Total sales") ? <>{change("Total sales")} {o.vs}</> : sales.d === "New" ? `None ${o.vs.replace(/^vs /, "in ")}` : ""}</span>
            {tip("Total sales")}
          </div>
          {o.months.length > 1 && <SalesLine months={o.months} tap="Click" />}
        </IrCard>
        <IrCard>
          <div data-ov-steps="" style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-around", gap: "4px" }}>
            {steps.map(([label, n, pct, key], i) => (
              <div key={label} data-ov-tile={key} {...hover(key)} style={{ ...NUM, position: "relative", display: "grid", gridTemplateColumns: `108px minmax(0,1fr) 56px${steps.some(s => change(s[3])) ? " 104px" : ""}`, alignItems: "center", gap: "14px", minHeight: "44px", font: "400 15px Inter, sans-serif", color: "var(--crm-ink)" }}>
                <span>{label}</span>
                <span style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                  <span aria-hidden style={{ flex: `0 1 ${Math.round((n / top) * 76)}%`, minWidth: n ? "14px" : "4px", height: "14px", borderRadius: "7px", background: i === 3 ? "var(--crm-rust)" : "var(--crm-ink)", opacity: i === 3 ? 1 : [.58, .42, .3][i] }} />
                  {pct && <span style={{ flex: "none", fontSize: "13px", color: WORDS }}>{pct}</span>}
                </span>
                <span style={{ textAlign: "right", font: `600 22px ${TIGHT}` }}>{n.toLocaleString("en-MY")}</span>
                {steps.some(s => change(s[3])) && <span style={{ textAlign: "right", fontSize: "13px" }}>{change(key)}</span>}
                {tip(key)}
              </div>
            ))}
          </div>
        </IrCard>
      </div>

      <IrCard pad="16px 0">
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${rest.length},minmax(0,1fr))` }}>
          {rest.map((t, i) => (
            <div key={t.label} data-ov-tile={t.label} {...hover(t.label)} style={{ position: "relative", minWidth: 0, padding: "2px 16px", display: "flex", flexDirection: "column", gap: "5px", borderLeft: i ? "1px solid var(--crm-rule)" : "1px solid transparent" }}>
              <span style={{ ...cut, font: "400 13px Inter, sans-serif", color: WORDS }}>{NAMES[t.label] ?? t.label}</span>
              {/* Conversion is said as its rate: its count is Won's, above. */}
              <span style={{ ...NUM, font: `600 21px ${TIGHT}`, letterSpacing: "-0.02em", color: "var(--crm-ink)" }}>{t.label === "Conversion" && /^\d/.test(t.sub) ? t.sub.split(" of ")[0] : t.value}</span>
              <span style={{ ...cut, minHeight: "16px", font: "400 12.5px Inter, sans-serif", color: WORDS }}>{change(t.label) ?? t.sub}</span>
              {tip(t.label, i >= rest.length - 2)}
            </div>
          ))}
        </div>
      </IrCard>

      <IrCard>
        <IrTitle title="Ads" go={o.goAds} goLabel="Ads performance" />
        {o.brands.length > 1 && (<>
          <div style={{ ...HEAD, gridTemplateColumns: adCols }}><span>Brand</span>{o.money && <><span style={R}>Spend</span><span style={R}>Per lead</span></>}<span style={R}>Leads</span><span style={R}>Appt</span><span style={R}>Won</span>{o.adCol.cols.map(c => <span key={c.key} style={R}>{c.label}</span>)}<span /></div>
          {o.brands.map(b => (
            <div key={b.label} style={{ ...ROW, cursor: "default", gridTemplateColumns: adCols }}>
              <span style={{ fontWeight: 500 }}>{b.label}</span>{o.money && <><span style={R}>{b.spend}</span><span style={R}>{b.cpl}</span></>}
              <span style={R}>{b.leads}</span><span style={R}><CntPct text={b.appt} /></span><span style={WON}>{b.won}</span>{extra(b.extra)}
            </div>
          ))}
          <div style={{ height: "18px" }} />
        </>)}
        <div style={{ ...HEAD, gridTemplateColumns: adCols }}><span>Ad</span>{o.money && <><span style={R}>Spend</span><span style={R}>Per lead</span></>}<span style={R}>Leads</span><span style={R}>Appt</span><span style={R}>Won</span>{o.adCol.cols.map(c => <ColHead key={c.key} c={c} />)}<ColAdd c={o.adCol} /></div>
        {o.ads.map(a => {
          const replies = a.replied.length + a.noReply.length > 0, more = !!a.brand || replies || a.canOpen, on = a.canOpen ? a.open : ad === a.id;
          return (
            <Fragment key={a.id}>
              <button type="button" onClick={!more ? undefined : () => { if (a.canOpen) a.toggle(); setAd(on ? null : a.id); }} aria-expanded={more ? on : undefined} className="crm4a-row" style={{ ...ROW, gridTemplateColumns: adCols, cursor: more ? "pointer" : "default" }}>
                <span style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>{arrow(on, more)}<span style={{ ...cut, fontWeight: 500 }} title={a.name}>{a.name}</span></span>
                {o.money && <><span style={R}>{a.spend}</span><span style={R}>{a.cpl}</span></>}
                <span {...figPress(a.openLeads, "leads")} style={{ ...R, ...figLink(a.openLeads) }}>{a.leads}</span><span {...figPress(a.openAppts, "appointments")} style={{ ...R, ...figLink(a.openAppts) }}><CntPct text={a.appt} /></span><span style={WON}>{a.won}</span>{extra(a.extra)}
              </button>
              {on && <Opened>
                {(a.brand || replies) && <div style={{ display: "flex", alignItems: "center", gap: "24px", minHeight: "44px", padding: "0 0 0 18px", font: "400 13px Inter, sans-serif", color: WORDS }}>
                  {a.brand && <span>{a.brand}</span>}
                  {replies && <span style={{ display: "flex", alignItems: "center", gap: "10px" }}>After our template<ReplyBar replied={a.replied} noReply={a.noReply} appt={a.tplAppt} won={a.tplWon} openReplied={a.openReplied} openNoReply={a.openNoReply} openAppt={a.openTplAppt} openWon={a.openTplWon} size={13} bar={90} /></span>}
                </div>}
                {a.teams.map(t => (
                  <div key={t.name} style={{ ...ROW, cursor: "default", minHeight: "38px", gridTemplateColumns: adCols, fontSize: "13px" }}>
                    <span style={{ display: "flex", alignItems: "center", gap: "8px", paddingLeft: "18px", minWidth: 0 }}><Dot c={t.dot} /><span style={cut}>{t.name}</span><span style={{ color: WORDS, whiteSpace: "nowrap" }}>{t.share} of leads</span></span>
                    {o.money && <><span /><span /></>}
                    <span style={R}>{t.leads}</span><span style={R}><CntPct text={t.appt} /></span><span style={WON}>{t.won}</span>{extra(t.extra)}
                  </div>
                ))}
              </Opened>}
            </Fragment>
          );
        })}
        {!o.ads.length && <div style={{ padding: "18px 0", font: "400 14px Inter, sans-serif", color: WORDS }}>No ad brought a lead in this period.</div>}
        {o.adsMore && <button type="button" onClick={o.adsMore.toggle} style={{ ...BTN, alignSelf: "flex-start", padding: "12px 0 0", font: "600 13px Inter, sans-serif", color: "var(--crm-rust)" }}>{o.adsMore.label}</button>}
      </IrCard>

      <IrCard>
        <IrTitle title="Teams" go={o.goTeam} goLabel="Team performance" />
        <div style={{ ...HEAD, gridTemplateColumns: tmCols }}><span>Team</span><span style={R}>Avg. reply</span><span style={R}>Leads</span><span style={R}>Appt</span><span style={R}>Showed up</span><span style={R}>Won</span>{o.teamCol.cols.map(c => <ColHead key={c.key} c={c} />)}<ColAdd c={o.teamCol} /></div>
        {o.teams.map(t => (
          <button key={t.key} type="button" onClick={t.pick} aria-expanded={t.person || !t.canOpen ? undefined : t.open} className="crm4a-row"
            style={{ ...ROW, minHeight: t.person ? "38px" : ROW.minHeight, fontSize: t.person ? "13px" : "14px", gridTemplateColumns: tmCols, cursor: t.canOpen ? "pointer" : "default", background: t.person ? "var(--crm-hover)" : "transparent" }}>
            <span style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0, paddingLeft: t.person ? "36px" : 0 }}>
              {!t.person && <>{arrow(t.open, t.canOpen)}<Dot c={t.dot} /></>}<span style={{ ...cut, fontWeight: t.person ? 400 : 500 }}>{t.name}</span>
            </span>
            <span style={R}>{t.reply}</span><span style={R}>{t.leads}</span><span style={R}><CntPct text={t.appt} /></span><span style={R}><CntPct text={t.show} /></span><span style={WON}>{t.won}</span>{extra(t.extra)}
          </button>
        ))}
      </IrCard>
    </div>
  );
}

function Dot({ c }: { c: string }) { return <span aria-hidden style={{ flex: "none", width: "8px", height: "8px", borderRadius: "50%", background: c }} />; }
function Opened({ children }: { children: ReactNode }) { return <div data-ov-open="" style={{ background: "var(--crm-hover)", borderRadius: "10px" }}>{children}</div>; }
