"use client";
/**
 * Ads performance on the desktop in IR's own look (2026-12-27, the owner: "把 Ads performance 等页也像 Overview 那样重排，功能不减"):
 * one figure large with its days, the other picked figures beside it, then the ads. Nothing of Desk4a's DeskAdsD2a is
 * missing: every figure keeps its hover card, its customers and its ×; + adds one, the fee is typed in place, the chart of
 * all of them opens under; the ads keep their sorts, columns, compare, replies, run line, menu, hidden ones and pages.
 * The figures are vm/adsperf.ts's.
 */
import { Fragment, useState, type CSSProperties } from "react";
import { CntPct, splitCntPct } from "../shared/cnt-pct";
import { FeeEdit } from "../shared/fee-edit";
import { Ic } from "../shared/icons4a";
import { AdName, AdReplies, AdsPager4a, adsFaint, adsShown, cellPress, D2A_W, DeskFigureTip, rowPress, type AdsBits, type AdsCell, type AdsStripBits } from "./Desk4a";
import { DeskAdsChart } from "./DeskAdsChart";
import { CUT, IR_HEAD, IrBig, IrCard, IrDays, NUM, WORDS } from "./ir-desk-parts";
import { BTN, TIGHT } from "./overview-parts";
import { chartFmt } from "./vm/adschart";

const LINK: CSSProperties = { ...BTN, padding: 0, display: "flex", alignItems: "center", gap: "6px", font: "600 13px Inter, sans-serif", color: "var(--crm-rust)", whiteSpace: "nowrap" };
type Fig = AdsStripBits["items"][number];

export function IrDeskAds({ v, C, S }: { v: AdsBits; C: NonNullable<AdsBits["apChartV"]>; S: AdsStripBits }) {
  const A = v.ap4;
  const [row, setRow] = useState<number | null>(null), [hov, setHov] = useState<string | null>(null), [large, setLarge] = useState<string | null>(null);
  const lineOf = (key: string) => C.lines.find(l => l.key === key);
  // The large one: the one picked here, else Leads, else the first with days to draw.
  const main = S.items.find(f => f.key === large) ?? S.items.find(f => f.key === "leads") ?? S.items.find(f => lineOf(f.key)) ?? S.items[0];
  const line = main && lineOf(main.key), rest = S.items.filter(f => f !== main), fee = S.items.find(f => f.fee)?.fee;

  const over = (f: Fig) => ({ "data-ads-figure": f.key, title: f.sub?.length ? undefined : f.open ? "Click to see these customers" : f.title, onMouseEnter: () => setHov(f.key), onMouseLeave: () => setHov(h => (h === f.key ? null : h)),
    ...(f.open ? { role: "button", tabIndex: 0, onClick: f.open, onKeyDown: (e: { key: string }) => { if (e.key === "Enter") f.open!(); } } : {}) });
  const act = (label: string, icon: "x" | "trending-up", go: () => void, on: boolean) => (
    <button type="button" onClick={e => { e.stopPropagation(); go(); }} onKeyDown={e => e.stopPropagation()} aria-label={label} title={label} style={{ ...BTN, padding: 0, width: "22px", height: "22px", flex: "none", borderRadius: "50%", display: "grid", placeItems: "center", background: "var(--crm-field)", color: WORDS, opacity: on ? 1 : 0 }}><Ic name={icon} size={11} /></button>
  );
  const acts = (f: Fig) => (
    <span style={{ position: "absolute", top: "-4px", right: "8px", display: "flex", gap: "4px" }}>
      {f !== main && lineOf(f.key) && act(`Show ${f.label} by day`, "trending-up", () => setLarge(f.key), hov === f.key)}
      {f.remove && act(`Remove ${f.label}`, "x", f.remove, hov === f.key)}
    </span>
  );
  const tip = (f: Fig, last = false) => !!f.sub?.length && hov === f.key && <DeskFigureTip sub={f.sub} title={f.title} at="6px" last={last} />;

  const grid = `minmax(260px,3fr) ${A.cols.map(c => `${D2A_W[c.id] ?? 90}px`).join(" ")}`;
  const cols: CSSProperties = { display: "grid", gridTemplateColumns: grid, columnGap: "16px", alignItems: "center" };
  const cell = (c: AdsCell, id: string, total = false) => {
    const t = adsShown(c, id), faint = adsFaint(splitCntPct(t)?.n ?? t);
    return (
      <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "2px", minWidth: 0 }}>
        <span {...cellPress(c)} style={{ ...cellPress(c).style, whiteSpace: "nowrap", fontWeight: !total && !faint && (id === "leads" || id === "won") ? 600 : undefined, color: faint ? "var(--crm-faint)" : id === "won" ? "var(--crm-rust)" : "var(--crm-ink)" }}><CntPct text={t} /></span>
        {A.cmp && c.d && <span style={{ font: "500 11px Inter, sans-serif", padding: "0 6px", borderRadius: "6px", background: c.db, color: c.dc, whiteSpace: "nowrap" }}>{c.d}</span>}
      </span>
    );
  };
  return (
    <div data-ads-d2a="" data-ir-desk-ads="" style={{ display: "flex", flexDirection: "column", gap: "20px", minWidth: 0 }}>
      <div style={{ flex: "none", display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.25fr)", gap: "20px" }}>
        {main && <IrCard>
          <div {...over(main)} style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "4px", cursor: main.open ? "pointer" : undefined }}>
            <IrBig label={main.label} value={main.total} under={C.range} />{acts(main)}{tip(main)}
          </div>
          {line && <IrDays name={main.label} days={C.days} values={line.values} say={x => chartFmt(x, line.fmt)} />}
        </IrCard>}
        <IrCard pad="22px 8px 16px">
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: `repeat(${rest.length > 4 ? 3 : 2},minmax(0,1fr))`, alignContent: "space-evenly", rowGap: "22px" }}>
            {rest.map((f, i) => (
              <div key={f.key} {...over(f)} style={{ position: "relative", minWidth: 0, padding: "0 16px", display: "flex", flexDirection: "column", gap: "5px", cursor: f.open ? "pointer" : undefined, borderLeft: `1px solid ${i % (rest.length > 4 ? 3 : 2) ? "var(--crm-rule)" : "transparent"}` }}>
                <span style={{ ...CUT, font: "400 13px Inter, sans-serif", color: WORDS }}>{f.label}</span>
                <span style={{ ...NUM, font: `600 ${f.total.length > 11 ? 20 : 23}px ${TIGHT}`, letterSpacing: "-0.02em", color: "var(--crm-ink)" }}>{f.total}</span>
                {acts(f)}{tip(f, i % (rest.length > 4 ? 3 : 2) === (rest.length > 4 ? 2 : 1))}
              </div>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px 18px", margin: "16px 16px 0", paddingTop: "12px", borderTop: "1px solid var(--crm-rule)" }}>
            <button type="button" onClick={S.add} disabled={!S.canAdd} aria-label="Add a figure" title={S.canAdd ? "Add a figure" : "Six figures at most"} style={{ ...LINK, color: S.canAdd ? LINK.color : "var(--crm-faint)", cursor: S.canAdd ? "pointer" : "default" }}><Ic name="plus" size={13} />Add a figure</button>
            <button type="button" onClick={S.toggle} aria-expanded={S.open} style={LINK}>{S.open ? "Hide chart" : "Show chart"}<span style={{ display: "flex", transform: S.open ? "rotate(180deg)" : "none" }}><Ic name="chevron-down" size={12} /></span></button>
            {fee && <FeeEdit value={fee.value} save={fee.save} size={13} style={{ marginLeft: "auto" }} />}
          </div>
        </IrCard>
      </div>
      {S.open && <DeskAdsChart v={C} head={false} />}

      <IrCard>
        <div style={{ display: "flex", alignItems: "baseline", gap: "8px", paddingBottom: "8px" }}>
          <h2 style={{ margin: 0, font: `600 18px ${TIGHT}`, color: "var(--crm-ink)" }}>By ad</h2>
          <span style={{ font: "400 14px Inter, sans-serif", color: WORDS }}>{C.adsN}</span>
          <button type="button" onClick={v.openMetrics} style={{ ...LINK, marginLeft: "auto" }}><Ic name="sliders-horizontal" size={13} />Columns</button>
        </div>
        <div style={{ overflowX: "auto", minWidth: 0 }}><div style={{ display: "flex", flexDirection: "column", width: "max-content", minWidth: "100%" }}>
          <div data-ads-head="" style={{ ...IR_HEAD, ...cols }}>
            <button type="button" onClick={v.apSortName} style={{ ...BTN, padding: 0, color: v.apNameArrow === "▲" || v.apNameArrow === "▼" ? "var(--crm-ink)" : "inherit" }}>Ad{v.apNameArrow === "▲" ? " ↑" : v.apNameArrow === "▼" ? " ↓" : ""}</button>
            {A.cols.map(c => <button key={c.id} type="button" onClick={c.sort} style={{ ...BTN, padding: 0, textAlign: "right", color: c.arrow ? "var(--crm-ink)" : "inherit" }}>{c.label}{c.arrow ? ` ${c.arrow}` : ""}</button>)}
          </div>
          {A.rows.map((r, i) => (
            <div key={i} data-ads-row="" {...rowPress(r.open)} onMouseEnter={() => setRow(i)} onMouseLeave={() => setRow(h => (h === i ? null : h))}
              style={{ ...cols, ...NUM, minHeight: "62px", borderBottom: "1px solid var(--crm-rule-soft)", font: "400 15px Inter, sans-serif", color: "var(--crm-ink)", cursor: r.open ? "pointer" : undefined, background: r.open && row === i ? "var(--crm-hover)" : undefined }}>
              <span style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
                <span style={{ flex: "none", display: "flex", color: r.ch === "whatsapp" ? "var(--crm-whatsapp)" : "var(--crm-messenger)" }}><Ic name={r.ch === "whatsapp" ? "phone" : "message-circle"} size={16} /></span>
                <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "4px" }}>
                  <AdName r={r} link={row === i} font="500 15px Inter, sans-serif" />
                  {(r.replies || r.run) && <span style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0, font: "400 12.5px Inter, sans-serif", color: WORDS }}>
                    {r.run && <span data-ad-run="" style={{ flex: "none", whiteSpace: "nowrap", color: /^Running/.test(r.run) ? "var(--crm-whatsapp)" : /^(Scheduled|Pending)/.test(r.run) ? "var(--crm-rust)" : WORDS }}>{r.run}</span>}
                    {r.replies && r.replies.replied.length + r.replies.noReply.length > 0 && <span style={{ flex: "none" }}><AdReplies r={r.replies} /></span>}
                  </span>}
                </span>
              </span>
              {r.cells.map((c, j) => <Fragment key={j}>{cell(c, A.cols[j].id)}</Fragment>)}
            </div>
          ))}
          {!A.rows.length && <div style={{ padding: "18px 0", font: "400 14px Inter, sans-serif", color: WORDS }}>No ads to show in this period.</div>}
          <div style={{ ...cols, ...NUM, minHeight: "54px", font: "600 15px Inter, sans-serif", color: "var(--crm-ink)" }}>
            <span>{A.total.label}</span>
            {A.total.cells.map((c, j) => <Fragment key={j}>{cell(c, A.cols[j].id, true)}</Fragment>)}
          </div>
          {!!A.hiddenN && <button type="button" onClick={A.toggleHidden} style={{ ...BTN, padding: "6px 0", font: "500 13px Inter, sans-serif", color: WORDS }}>{A.showHidden ? "Leave the hidden ads out" : `Hidden ads (${A.hiddenN}) · show`}</button>}
        </div></div>
        {v.apPager && <AdsPager4a p={v.apPager} />}
      </IrCard>
    </div>
  );
}
