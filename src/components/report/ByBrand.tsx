'use client'

// By brand as a bar chart, one bar a brand, styled as "Leads per day" (2026-12-11, the owner: "做成像图2，然后可 drop
// down 的功能选不同的数据和总表"): the drop-down picks the figure, and "All figures" shows the full table as before.
import { Fragment, useState } from 'react'
import { css } from './css'
import type { BrandFigure } from '@/lib/report/engine'

export interface BrandRow {
  name: string; n: string; sp: string; cpl: string; vis: string; vr: string; won: string; rev: string; roas: string; aov: string
  v: Record<BrandFigure, number>
}

const FIGURES: { id: BrandFigure; label: string; key: Exclude<keyof BrandRow, 'name' | 'v'> }[] = [
  { id: 'n', label: 'Inquiry', key: 'n' },
  { id: 'sp', label: 'Ad spend', key: 'sp' },
  { id: 'cpl', label: 'CPL', key: 'cpl' },
  { id: 'vis', label: 'Visits', key: 'vis' },
  { id: 'vr', label: 'Visit rate', key: 'vr' },
  { id: 'won', label: 'Orders', key: 'won' },
  { id: 'rev', label: 'Sales', key: 'rev' },
  { id: 'roas', label: 'ROAS', key: 'roas' },
  { id: 'aov', label: 'AOV', key: 'aov' },
]
const ALL = 'all'

export default function ByBrand({ rows }: { rows: BrandRow[] }) {
  const [pick, setPick] = useState<BrandFigure | typeof ALL>('n')
  const fig = FIGURES.find((f) => f.id === pick)
  const max = fig ? Math.max(0, ...rows.map((r) => r.v[fig.id])) : 0

  return (
    <div style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:16px;")}>
      <div style={css("display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;")}>
        <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>By brand</h2>
        <select
          aria-label="Figure to show by brand"
          value={pick}
          onChange={(e) => setPick(e.target.value as BrandFigure | typeof ALL)}
          style={css("padding:7px 34px 7px 14px;border-radius:999px;border:1.5px solid var(--color-neutral-300);background:var(--color-neutral-100);font-size:13px;font-weight:600;color:var(--color-text);cursor:pointer;")}
        >
          {FIGURES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          <option value={ALL}>All figures (table)</option>
        </select>
      </div>

      {fig ? (<>
        <div style={css("display:flex;align-items:flex-end;gap:8px;height:200px;")}>
          {rows.map((r, i) => (<Fragment key={i}>
            <div title={r.name + ': ' + r[fig.key] + ' ' + fig.label.toLowerCase()} style={css("flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:stretch;gap:4px;")}>
              <div style={css("font-size:11px;text-align:center;color:var(--color-neutral-700);font-variant-numeric:tabular-nums;white-space:nowrap;")}>{r[fig.key]}</div>
              <div style={css(`height:${max > 0 ? Math.max(2, (r.v[fig.id] / max) * 88) : 2}%;border-radius:10px 10px 4px 4px;background:var(--sun);transition:height .25s ease;`)}></div>
            </div>
          </Fragment>))}
        </div>
        <div style={css("display:flex;gap:8px;")}>
          {rows.map((r, i) => (<Fragment key={i}>
            <div title={r.name} style={css("flex:1;min-width:0;text-align:center;font-size:10px;color:var(--color-neutral-600);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;")}>{r.name}</div>
          </Fragment>))}
        </div>
      </>) : (
        <div style={css("overflow-x:auto;")}>
          <table style={css("width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums;min-width:640px;")}>
            <thead><tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:right;text-transform:uppercase;letter-spacing:.06em;")}>
              <th style={css("text-align:left;padding:8px 8px 10px 0;font-weight:600;")}>Brand</th><th style={css("padding:8px;font-weight:600;")}>Inquiry</th><th style={css("padding:8px;font-weight:600;")}>Ad spend</th><th style={css("padding:8px;font-weight:600;")}>CPL</th><th style={css("padding:8px;font-weight:600;")}>Visits</th><th style={css("padding:8px;font-weight:600;")}>Visit rate</th><th style={css("padding:8px;font-weight:600;")}>Orders</th><th style={css("padding:8px;font-weight:600;")}>Sales</th><th style={css("padding:8px;font-weight:600;")}>ROAS</th><th style={css("padding:8px 0 10px 8px;font-weight:600;")}>AOV</th>
            </tr></thead>
            <tbody>
              {rows.map((r, i) => (<Fragment key={i}>
                <tr style={css("text-align:right;border-top:1px solid rgba(32,30,29,.08);")}>
                  <td style={css("text-align:left;padding:12px 8px 12px 0;font-weight:700;white-space:nowrap;")}>{r.name}</td>
                  <td style={css("padding:12px 8px;")}>{r.n}</td><td style={css("padding:12px 8px;")}>{r.sp}</td><td style={css("padding:12px 8px;")}>{r.cpl}</td><td style={css("padding:12px 8px;")}>{r.vis}</td><td style={css("padding:12px 8px;")}>{r.vr}</td><td style={css("padding:12px 8px;")}>{r.won}</td><td style={css("padding:12px 8px;")}>{r.rev}</td><td style={css("padding:12px 8px;font-weight:700;")}>{r.roas}</td><td style={css("padding:12px 0 12px 8px;")}>{r.aov}</td>
                </tr>
              </Fragment>))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
