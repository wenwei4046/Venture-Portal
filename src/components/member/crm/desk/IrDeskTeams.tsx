"use client";
/**
 * Team performance on the desktop in IR's own look (2026-12-27, the owner: "把 Ads performance 等页也像 Overview 那样重排，功能不减"):
 * the leads large with where they stand as bars, the other figures in one row, then the teams. The same buttons as Desk4a's
 * DeskInsight4a: every figure and every status opens its customers, a team opens to its people, a person to their own.
 */
import { CntPct } from "../shared/cnt-pct";
import type { InsightBits } from "./Desk4a";
import { CUT, IR_HEAD, IrBig, IrCard, IrSegs, IrShare, IrTitle, NUM, WORDS } from "./ir-desk-parts";
import { BTN, R, ROW, TIGHT } from "./overview-parts";

const COLS = "minmax(0,2.4fr) minmax(0,1.6fr) repeat(4,minmax(0,.9fr))";

export function IrDeskTeams({ v }: { v: InsightBits }) {
  // People, never a % (2026-12-27).
  const [main, ...rest] = [...v.metrics4].sort((a, b) => +(b.label === "Leads") - +(a.label === "Leads")).map(m => (m.count
    ? { ...m, open: m.openCount ?? m.open, label: m.label === "Appt rate" ? "Appts" : m.label, value: m.count.value, unit: "", d: m.count.d, deltaColor: m.count.good ? "var(--crm-ink-soft)" : "var(--crm-oxblood)" } : m));
  // Won is what closed in the period, whenever its customer came in, so it is no share of the leads: no % here (2026-12-27).
  const status = v.status4.map(s => ({ ...s, ...s.closed }));
  const top = Math.max(1, ...status.map(s => s.n)), most = Math.max(1, ...v.teams4.filter(t => !t.person).map(t => +t.leads.replace(/\D/g, "") || 0));
  // What it is against is said once, under the main figure; the rest say it on hover.
  const vs = (m: typeof main) => m.vsWords ?? "vs last";
  const change = (m: typeof main, words = false) => m.vs === false ? null : <span title={vs(m)}><span style={{ color: m.deltaColor }}>{m.d}</span>{words && ` ${vs(m)}`}</span>;
  return (
    <div data-ir-desk-teams="" style={{ flex: "none", display: "flex", flexDirection: "column", gap: "20px" }}>
      {v.src4 && <div style={{ display: "flex" }}><IrSegs label="Brand" items={v.src4} /></div>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1.4fr)", gap: "20px" }}>
        <IrCard>
          <button type="button" onClick={main.open} style={{ ...BTN, padding: 0, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "4px" }}>
            <IrBig label={main.label} value={main.value} unit={main.unit} under={change(main, true)} />
          </button>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,minmax(0,1fr))", rowGap: "18px", margin: "auto -18px 0", paddingTop: "18px" }}>
              {rest.map((m, i) => (
                <button key={m.label} type="button" onClick={m.open} className="crm4a-metric" style={{ ...BTN, minWidth: 0, padding: "2px 18px", display: "flex", flexDirection: "column", gap: "5px", borderLeft: `1px solid ${i % 3 ? "var(--crm-rule)" : "transparent"}` }}>
                  <span style={{ ...CUT, maxWidth: "100%", font: "400 13px Inter, sans-serif", color: WORDS }}>{m.label}</span>
                  <span style={{ ...NUM, font: `600 24px ${TIGHT}`, letterSpacing: "-0.02em", color: "var(--crm-ink)" }}>{m.value}{m.unit && <span style={{ fontSize: ".65em", marginLeft: "2px" }}>{m.unit}</span>}</span>
                  <span style={{ ...CUT, maxWidth: "100%", minHeight: "16px", font: "400 12.5px Inter, sans-serif", color: WORDS }}>{change(m)}</span>
                </button>
              ))}
            </div>
        </IrCard>
        <IrCard>
          <div style={{ display: "flex", alignItems: "baseline", paddingBottom: "6px" }}>
            <h2 style={{ margin: 0, font: `600 18px ${TIGHT}`, color: "var(--crm-ink)" }}>Leads by status</h2>
            <span style={{ ...NUM, marginLeft: "auto", font: "400 14px Inter, sans-serif", color: WORDS }}>{v.statusTotal.toLocaleString("en-MY")}</span>
          </div>
          {status.map(s => <IrShare key={s.label} label={s.label} color={s.color} share={s.n / top} n={s.n} open={s.open} />)}
        </IrCard>
      </div>
      <IrCard>
        <IrTitle title="Teams" />
        <div style={{ ...IR_HEAD, display: "grid", alignItems: "center", gridTemplateColumns: COLS }}><span>Team</span><span>Leads</span><span style={R}>Appt</span><span style={R}>Show-up</span><span style={R}>Won</span><span style={R}>Lost</span></div>
        {v.teams4.map((r, i) => (
          <button key={i} type="button" onClick={r.pick} aria-expanded={r.person ? undefined : r.open} className="crm4a-row" style={{ ...ROW, gridTemplateColumns: COLS, minHeight: r.person ? "42px" : "52px", fontSize: r.person ? "14px" : "15px", background: r.person ? "var(--crm-hover)" : "transparent" }}>
            <span style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, paddingLeft: r.person ? "20px" : 0 }}>
              <span aria-hidden style={{ flex: "none", width: "10px", fontSize: "9px", color: "var(--crm-faint)", transform: r.open ? "rotate(90deg)" : "none", visibility: r.person ? "hidden" : "visible" }}>▶</span>
              <span style={{ width: "8px", height: "8px", borderRadius: "50%", flex: "none", background: r.dot }} />
              <span style={{ ...CUT, fontWeight: r.person ? 400 : 500 }}>{r.name}</span>
              {r.sub && <span style={{ ...CUT, fontSize: "13px", color: WORDS }}>{r.sub}</span>}
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
              <span style={{ width: "34px", flex: "none", fontWeight: 600 }}>{r.leads}</span>
              <span aria-hidden style={{ flex: 1, minWidth: 0, display: "flex" }}><span style={{ width: `${Math.min(100, ((+r.leads.replace(/\D/g, "") || 0) / most) * 100)}%`, height: "8px", borderRadius: "4px", background: r.dot, opacity: r.person ? .5 : .85 }} /></span>
            </span>
            <span style={R}><CntPct text={r.appt} /></span><span style={R}><CntPct text={r.show} /></span>
            <span style={{ ...R, ...(r.wonN ? { fontWeight: 600, color: "var(--crm-rust)" } : { color: WORDS }) }}>{r.wonN}</span><span style={{ ...R, color: WORDS }}>{r.lostN}</span>
          </button>
        ))}
      </IrCard>
    </div>
  );
}
