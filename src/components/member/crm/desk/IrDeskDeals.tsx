"use client";
/**
 * Closed deals on the desktop in IR's own look (2026-12-27, the owner: "把 Ads performance 等页也像 Overview 那样重排，功能不减"):
 * the total large with its months as bars, then a month a card. A deal's ten facts stand in five columns, two to a cell;
 * each file still opens by itself and a row its chat. Picked inside DeskDeals.tsx.
 */
import { SoLink } from "../shared/so-link";
import type { CSSProperties, ReactNode } from "react";
import { Ic } from "../shared/icons4a";
import type { DeskDealsVM } from "./vm/deals";
import { CUT, IR_HEAD, IrBig, IrCard, IrShare, NUM, WORDS } from "./ir-desk-parts";
import { BTN, R, TIGHT } from "./overview-parts";

const COLS: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(170px,1.5fr) minmax(120px,1fr) minmax(170px,1.35fr) minmax(150px,1fr) minmax(110px,.75fr) 120px", columnGap: "18px", alignItems: "center" };
const amount = (x: string) => +x.replace(/[^\d.]/g, "") || 0;

export function IrDealSum({ v }: { v: DeskDealsVM }) {
  const top = Math.max(1, ...v.months.map(m => amount(m.total)));
  return (
    <div style={{ flex: "none", display: "grid", gridTemplateColumns: v.months.length > 1 ? "minmax(0,1fr) minmax(0,1.15fr)" : "1fr", gap: "20px" }}>
      <IrCard>
        <div data-deals-tile="Total closed" style={{ margin: "auto 0", display: "flex", flexDirection: "column", gap: "4px" }}><IrBig label="Total closed" value={v.total} /></div>
        <div style={{ display: "grid", gridTemplateColumns: "auto auto 1fr", columnGap: "40px", marginTop: "16px", paddingTop: "14px", borderTop: "1px solid var(--crm-rule)" }}>
          {([["Deals", v.count], ["Average", v.avg]] as const).map(([k, x]) => (
            <span key={k} style={{ display: "flex", flexDirection: "column", gap: "4px" }}><span style={{ font: "400 13px Inter, sans-serif", color: WORDS }}>{k}</span>
              <span data-deals-tile={k} style={{ ...NUM, font: `600 23px ${TIGHT}`, letterSpacing: "-0.02em", color: "var(--crm-ink)" }}>{x}</span></span>
          ))}
        </div>
      </IrCard>
      {v.months.length > 1 && <IrCard>
        <h2 style={{ margin: 0, paddingBottom: "6px", font: `600 18px ${TIGHT}`, color: "var(--crm-ink)" }}>By month</h2>
        <div style={{ maxHeight: "200px", overflowY: "auto" }}>{v.months.map((m, i) => <IrShare key={m.key} label={m.label} color={i ? "var(--crm-ink-soft)" : "var(--crm-rust)"} share={amount(m.total) / top} n={m.n} />)}</div>
      </IrCard>}
    </div>
  );
}

export function IrDealRows({ v }: { v: DeskDealsVM }) {
  const about = (r: DeskDealsVM["months"][number]["rows"][number]) => r.ad || (r.note ? <span data-deal-note="" style={{ color: WORDS }}>{r.note}</span> : "");
  const dash = <span style={{ color: "var(--crm-faint)" }}>—</span>;
  const two = (a: ReactNode, b: ReactNode, title?: string) => <span title={title} style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" }}><span style={CUT}>{a}</span>{b && <span style={{ ...CUT, font: "400 12.5px Inter, sans-serif", color: WORDS }}>{b}</span>}</span>;
  return (<>{v.months.map(m => (
    <IrCard key={m.key}>
      <div data-deals-month={m.key} style={{ overflowX: "auto" }}><div style={{ minWidth: "920px" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: "8px", paddingBottom: "8px" }}>
          <h2 style={{ margin: 0, font: `600 18px ${TIGHT}`, color: "var(--crm-ink)" }}>{m.label}</h2><span style={{ font: "400 14px Inter, sans-serif", color: WORDS }}>{m.n} {m.noun}</span>
          <span style={{ ...NUM, marginLeft: "auto", font: `600 18px ${TIGHT}`, color: "var(--crm-ink)" }}>{m.total}</span>
        </div>
        <div style={{ ...IR_HEAD, ...COLS }}><span>Customer</span><span>Sold by, where</span><span>Unit size, ad</span><span>First contact to sale</span><span>Files</span><span style={R}>Amount</span></div>
        {m.rows.map(r => (
          <div key={r.key} data-deal="" role={r.open ? "button" : undefined} tabIndex={r.open ? 0 : undefined} onClick={r.open ?? undefined} onKeyDown={r.open ? e => { if (e.key === "Enter") r.open!(); } : undefined} className={r.open ? "crm4a-row" : undefined}
            style={{ ...COLS, minHeight: "64px", padding: "8px 0", boxSizing: "border-box", borderBottom: "1px solid var(--crm-rule-soft)", font: "400 14px Inter, sans-serif", color: "var(--crm-ink)", cursor: r.open ? "pointer" : "default" }}>
            <span style={{ display: "flex", alignItems: "center", gap: "12px", minWidth: 0 }}>
              <span aria-hidden style={{ flex: "none", width: "34px", height: "34px", borderRadius: "50%", display: "grid", placeItems: "center", background: "var(--crm-sel)", color: "var(--crm-rust)", font: "600 12px Inter, sans-serif" }}>{r.ini}</span>
              <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: "2px" }}><span title={r.name} style={{ ...CUT, fontSize: "15px", fontWeight: 500 }}>{r.name}</span>{r.doc && <SoLink doc={r.doc} style={{ ...CUT, alignSelf: "flex-start", maxWidth: "100%", font: "400 12.5px Inter, sans-serif" }} />}{r.noSo && <span data-deal-noso="" style={{ font: "400 12.5px Inter, sans-serif", color: WORDS }}>{r.noSo}</span>}</span>
            </span>
            {two(r.by || r.where || dash, r.by && r.where, [r.by, r.where].filter(Boolean).join(" · "))}
            {two(r.unit || about(r) || dash, r.unit && about(r), [r.unit, r.ad || r.note].filter(Boolean).join(" · "))}
            {two(<><span data-deal-first="">{r.first || dash}</span> → {r.day}</>, r.took && r.took !== "Same day" ? <span data-deal-took="">{r.took}</span> : null)}
            <span style={{ display: "flex", flexWrap: "wrap", gap: "4px 6px" }}>
              {r.files.length ? r.files.map(f => <button key={f.label} type="button" title={f.file.name} onClick={e => { e.stopPropagation(); f.open(); }} onKeyDown={e => e.stopPropagation()}
                style={{ ...BTN, display: "flex", alignItems: "center", gap: "5px", height: "28px", padding: "0 10px", borderRadius: "14px", background: "var(--crm-field)", font: "500 12.5px Inter, sans-serif", color: "var(--crm-ink)", whiteSpace: "nowrap" }}><Ic name="file-text" size={12} />{f.label}</button>) : dash}
            </span>
            <span style={{ ...R, ...NUM, font: "600 15px Inter, sans-serif", color: "var(--crm-st-won)" }}>{r.amount}</span>
          </div>
        ))}
      </div></div>
    </IrCard>
  ))}</>);
}
