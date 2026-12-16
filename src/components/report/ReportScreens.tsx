// GENERATED from the design handoff (Branch Dashboard.dc.html, its template) by the scratch converter and
// hand-checked: every element and inline style is the prototype's own, so the two can be compared line by line.
// The data and the handlers come in as `V` (ReportApp's view model, the prototype's `renderVals`).
// Changes from the prototype are marked in ReportApp (sync on Sync now / Save & sync, real date limits).
import { Fragment } from 'react'
import { css } from './css'
import ByBrand from './ByBrand'
import Sales2990 from './Sales2990'
import type { ReportVM } from './vm'

export default function ReportScreens({ V, embedded = false }: { V: ReportVM; embedded?: boolean }) {
  return (<>
<div data-screen-label="Dashboard" style={css(`position:relative;min-height:${embedded ? '100%' : '100vh'};background:var(--color-bg);color:var(--color-text);font-family:var(--font-body);font-size:14px;display:flex;align-items:flex-start;`)}>

<main style={css("flex:1;min-width:0;padding:30px 36px 88px;display:flex;flex-direction:column;gap:22px;")}>

  {V.isCards ? (<>
    <div data-print-hide="1" style={css("display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:14px;")}>
      <div style={css("display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;")}>
        <span style={css("font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;white-space:nowrap;")}>HOUZS Venture</span>
        <span style={css("font-size:13px;color:var(--color-neutral-700);")}>Sales &amp; Marketing Report</span>
      </div>
      {embedded ? null : <div style={css("display:flex;align-items:center;gap:10px;")}>
        <span style={css("width:32px;height:32px;border-radius:50%;background:var(--color-accent-300);color:var(--color-accent-900);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;")}>{V.me.initials}</span>
        <div style={css("display:flex;flex-direction:column;")}>
          <span style={css("font-size:13px;font-weight:600;")}>{V.me.name}</span>
          <span style={css("font-size:11px;color:var(--color-neutral-700);")}>{V.me.title}</span>
        </div>
        <button onClick={V.signOut} style={css("margin-left:6px;border:1.5px solid var(--color-neutral-300);background:transparent;color:var(--color-text);border-radius:999px;padding:6px 14px;font-size:12px;font-weight:600;cursor:pointer;")} className="rh1">Sign out</button>
      </div>}
    </div>
    <nav data-print-hide="1" style={css("display:flex;flex-wrap:wrap;gap:2px;background:var(--color-surface);border-radius:999px;padding:5px;align-self:flex-start;max-width:100%;")}>
      {V.navItems.map((t, i_t) => (<Fragment key={i_t}>
        <button onClick={t.onClick} style={css(`border:none;border-radius:999px;padding:9px 18px;font-size:14px;font-weight:600;cursor:pointer;white-space:nowrap;background:${t.tbBg};color:${t.tbFg};box-shadow:${t.tbSh};`)}>{t.label}</button>
      </Fragment>))}
    </nav>
  </>) : null}

  <header style={css("display:flex;flex-direction:column;gap:6px;")}>
    <div style={css("font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--color-accent-700);font-weight:700;")}>{V.kicker}</div>
    <div style={css("display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px;")}>
      <h1 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:40px;line-height:1.05;white-space:nowrap;")}>{V.title}</h1>
      <div data-print-hide="1" style={css("display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:flex-end;margin-left:auto;")}>
      
      {V.showPeriod ? (<>
        <div style={css("display:flex;gap:2px;background:var(--color-surface);border-radius:999px;padding:4px;")}>
          {V.periods.map((p, i_p) => (<Fragment key={i_p}>
            <button onClick={p.onClick} style={css(`border:none;border-radius:999px;padding:7px 16px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;background:${p.bg};color:${p.fg};box-shadow:${p.sh};`)}>{p.label}</button>
          </Fragment>))}
        </div>
      </>) : null}
      {V.showCustom ? (<>
        <div style={css("display:flex;align-items:center;gap:8px;font-size:13px;color:var(--color-neutral-700);")}>
          <input type="date" value={V.cFrom} onChange={V.onFrom} min={V.minDay} max={V.maxDay} onClick={V.pickDate} style={css("padding:7px 14px;border-radius:999px;border:1.5px solid var(--color-neutral-300);background:var(--color-neutral-100);font-size:13px;color:var(--color-text);")} />
          <span>to</span>
          <input type="date" value={V.cTo} onChange={V.onTo} min={V.minDay} max={V.maxDay} onClick={V.pickDate} style={css("padding:7px 14px;border-radius:999px;border:1.5px solid var(--color-neutral-300);background:var(--color-neutral-100);font-size:13px;color:var(--color-text);")} />
        </div>
      </>) : null}
      {V.isReport ? (<>
        <button onClick={V.printReport} style={css("border:none;background:var(--color-accent);color:var(--on-dark);padding:9px 18px;border-radius:999px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;")} className="rh2">Print / Save PDF</button>
      </>) : null}
      {V.hasImport ? (<>
        <a href={V.sheetUrl} target="_blank" rel="noopener" style={css("display:inline-flex;align-items:center;border:none;background:var(--color-accent);color:var(--on-dark);padding:9px 18px;border-radius:999px;font-size:13px;font-weight:700;text-decoration:none;white-space:nowrap;")} className="rh3">Open Google Sheet ↗</a>
        <button onClick={V.changeSheet} style={css("border:1.5px solid var(--color-accent);background:transparent;color:var(--color-accent-700);padding:8px 16px;border-radius:999px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;")} className="rh4">Change sheet link</button>
      </>) : null}
      {V.hasPortal ? (<>
        <a href={V.portalUrl} target="_blank" rel="noopener" style={css("display:inline-flex;align-items:center;border:none;background:var(--color-accent);color:var(--on-dark);padding:9px 18px;border-radius:999px;font-size:13px;font-weight:700;text-decoration:none;white-space:nowrap;")} className="rh3">{V.portalLabel}</a>
      </>) : null}
      {V.isErp ? null : <button onClick={V.exportCsv} style={css("border:1.5px solid var(--color-text);background:transparent;color:var(--color-text);padding:8px 18px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;")} className="rh5">Export CSV</button>}
    </div>
    </div>
    <div style={css("display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;min-height:20px;")}>
      <div style={css("color:var(--color-neutral-700);font-size:14px;")}>{V.subtitle}</div>
      {V.showSalesBy ? (<>
        <div style={css("display:flex;align-items:center;gap:2px;background:var(--color-surface);border-radius:999px;padding:4px;")}>
          <span style={css("font-size:12px;color:var(--color-neutral-700);padding:0 8px 0 10px;white-space:nowrap;")}>Sales by</span>
          {V.salesByChips.map((p, i_p) => (<Fragment key={i_p}>
            <button onClick={p.onClick} title={p.title} style={css(`border:none;border-radius:999px;padding:7px 14px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;background:${p.bg};color:${p.fg};box-shadow:${p.sh};`)}>{p.label}</button>
          </Fragment>))}
        </div>
      </>) : null}
    </div>
  </header>

  {V.hasImport ? (<>
    <div style={css(`display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:11px 16px;border-radius:16px;background:${V.impBg};border:1.5px solid ${V.impBd};font-size:13px;`)}>
      <span><b>Google Sheet</b> · {V.impNote}</span>
      <button onClick={V.openImport} style={css("border:none;background:transparent;color:var(--color-accent-700);font-size:13px;font-weight:700;cursor:pointer;text-decoration:underline;white-space:nowrap;")}>View sync</button>
    </div>
  </>) : null}

  {V.showBranchChips ? (<>
    <div data-print-hide="1" style={css("display:flex;flex-wrap:wrap;gap:8px;align-items:center;")}>
      {V.branchChips.map((c, i_c) => (<Fragment key={i_c}>
        <button onClick={c.onClick} style={css(`display:flex;align-items:center;gap:8px;padding:7px 14px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;border:1.5px solid ${c.bd};color:${c.fg};background:${c.bg};`)}>
          <span style={css(`width:8px;height:8px;border-radius:50%;background:${c.dot};`)}></span>{c.label}
        </button>
      </Fragment>))}
    </div>
  </>) : null}

  {V.showLvChips ? (<>
    <div data-print-hide="1" style={css("display:flex;flex-wrap:wrap;gap:8px;align-items:center;")}>
      {V.lvChips.map((c, i_c) => (<Fragment key={i_c}>
        <button onClick={c.onClick} style={css(`display:flex;align-items:center;gap:8px;padding:7px 14px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;border:1.5px solid ${c.bd};color:${c.fg};background:${c.bg};`)}>
          <span style={css(`width:8px;height:8px;border-radius:50%;background:${c.dot};`)}></span>{c.label}
        </button>
      </Fragment>))}
    </div>
  </>) : null}

  {V.showMonths ? (<>
    <div data-print-hide="1" style={css("display:flex;flex-wrap:wrap;gap:8px;")}>
      {V.monthChips.map((c, i_c) => (<Fragment key={i_c}>
        <button onClick={c.onClick} style={css(`padding:7px 16px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;border:1.5px solid ${c.bd};color:${c.fg};background:${c.bg};`)}>{c.label}</button>
      </Fragment>))}
    </div>
  </>) : null}

  {V.showPendingBanner ? (<>
    <div data-print-hide="1" style={css("display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;background:var(--sun-100);border:1.5px solid var(--sun);border-radius:20px;padding:14px 18px;")}>
      <div style={css("display:flex;align-items:center;gap:12px;")}>
        <span style={css("width:12px;height:12px;border-radius:50%;background:var(--sun);flex:none;")}></span>
        <div style={css("font-size:14px;")}><b>New branch found in the ERP: {V.pending.erp}</b> · {V.pending.staffN} salespeople. Set it up to add it to the report.</div>
      </div>
      <button onClick={V.openSetup} style={css("border:none;background:var(--color-accent);color:var(--on-dark);border-radius:999px;padding:8px 18px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;")} className="rh6">Set up</button>
    </div>
  </>) : null}

  {V.isErp && V.erp ? <Sales2990 data={V.erp} from={V.from} to={V.to} rooms={V.erpRooms} /> : null}

  {V.showKpis ? (<>
    <section style={css(`display:grid;grid-template-columns:${V.kpiGrid};gap:12px;`)}>
      {V.kpis.map((k, i_k) => (<Fragment key={i_k}>
        <div title={k.help} style={css("background:var(--color-neutral-100);border-radius:20px;padding:18px 18px 16px;container-type:inline-size;display:flex;flex-direction:column;gap:8px;")}>
          <div style={css("font-size:12px;color:var(--color-neutral-700);font-weight:600;")}>{k.label}</div>
          <div style={css("font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:min(28px,16.6cqi);line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap;")}>{k.value}</div>
          <div style={css(`font-size:12px;font-weight:600;color:${k.dc};`)}>{k.delta}</div>
        </div>
      </Fragment>))}
    </section>
  </>) : null}

  {V.showScorecards ? (<>
    <section style={css("display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:16px;")}>
      {V.scorecards.map((b, i_b) => (<Fragment key={i_b}>
        <div style={css("background:var(--color-neutral-100);border-radius:28px;padding:22px 22px 18px;display:flex;flex-direction:column;gap:16px;")}>
          <div style={css("display:flex;justify-content:space-between;align-items:flex-start;gap:10px;")}>
            <div style={css("display:flex;flex-direction:column;gap:3px;min-width:0;")}>
              <div style={css("display:flex;align-items:center;gap:8px;")}>
                <span style={css(`width:10px;height:10px;border-radius:50%;flex:none;background:${b.color};`)}></span>
                <span style={css("font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:21px;line-height:1.15;")}>{b.name}</span>
              </div>
              <div style={css("font-size:12px;color:var(--color-neutral-700);")}>{b.kind}</div>
            </div>
            {b.hasAlert ? (<>
              <span style={css("flex:none;padding:4px 10px;border-radius:999px;background:var(--color-accent-200);color:var(--color-accent-800);font-size:12px;font-weight:700;white-space:nowrap;")}>{b.alertText}</span>
            </>) : null}
          </div>
          <div style={css("display:flex;align-items:flex-end;justify-content:space-between;gap:12px;")}>
            <div style={css("display:flex;flex-direction:column;gap:2px;")}>
              <div style={css("font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:40px;line-height:1;font-variant-numeric:tabular-nums;")}>{b.n}</div>
              <div style={css("font-size:12px;color:var(--color-neutral-700);")}>leads · <span style={css(`font-weight:700;color:${b.dc};`)}>{b.delta}</span></div>
            </div>
            <div title="Leads per week, last 12 weeks" style={css("display:flex;align-items:flex-end;gap:3px;height:42px;width:132px;")}>
              {b.spark.map((w, i_w) => (<Fragment key={i_w}>
                <div style={css(`flex:1;border-radius:3px;height:${w.h};background:${w.c};`)}></div>
              </Fragment>))}
            </div>
          </div>
          <div style={css("display:grid;grid-template-columns:1fr 1fr;gap:9px 18px;padding-top:14px;border-top:1.5px dashed var(--color-neutral-300);")}>
            {b.stats.map((m, i_m) => (<Fragment key={i_m}>
              <div style={css("display:flex;justify-content:space-between;gap:8px;font-size:13px;")}>
                <span style={css("color:var(--color-neutral-700);")}>{m.k}</span>
                <span style={css(`font-weight:700;font-variant-numeric:tabular-nums;color:${m.c};`)}>{m.v}</span>
              </div>
            </Fragment>))}
          </div>
          <button onClick={b.onClick} style={css("align-self:flex-start;border:none;background:var(--color-surface);color:var(--color-text);border-radius:999px;padding:8px 16px;font-size:13px;font-weight:600;cursor:pointer;")} className="rh7">Open branch →</button>
        </div>
      </Fragment>))}
    </section>
  </>) : null}

  {V.showTrend ? (<>
    <section style={css("display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,480px),1fr));gap:16px;")}>
      <div style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:16px;")}>
        <div style={css("display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;")}>
          <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>{V.trendTitle}</h2>
          <div style={css("display:flex;gap:14px;font-size:12px;color:var(--color-neutral-700);")}>
            <span style={css("display:flex;gap:6px;align-items:center;")}><span style={css("width:10px;height:10px;border-radius:50%;background:var(--sun);")}></span>{V.trendA}</span>
            <span style={css("display:flex;gap:6px;align-items:center;")}><span style={css("width:10px;height:10px;border-radius:50%;background:var(--color-accent);")}></span>{V.trendB}</span>
          </div>
        </div>
        <div style={css("display:flex;align-items:flex-end;gap:8px;height:200px;")}>
          {V.trend.map((b, i_b) => (<Fragment key={i_b}>
            <div title={b.title} style={css("flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;align-items:stretch;gap:4px;")}>
              <div style={css("font-size:11px;text-align:center;color:var(--color-neutral-700);font-variant-numeric:tabular-nums;")}>{b.n}</div>
              <div style={css(`height:${b.h};border-radius:10px 10px 4px 4px;background:${b.bg};display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden;`)}>
                <div style={css(`height:${b.w};background:var(--color-accent);`)}></div>
              </div>
            </div>
          </Fragment>))}
        </div>
        <div style={css("display:flex;gap:8px;")}>
          {V.trend.map((b, i_b) => (<Fragment key={i_b}>
            <div style={css("flex:1;min-width:0;text-align:center;font-size:10px;color:var(--color-neutral-600);white-space:nowrap;overflow:hidden;")}>{b.label}</div>
          </Fragment>))}
        </div>
      </div>
      <div style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:16px;")}>
        <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>Lead funnel</h2>
        <div style={css("display:flex;flex-direction:column;gap:13px;")}>
          {V.funnel.map((f, i_f) => (<Fragment key={i_f}>
            <div style={css("display:flex;flex-direction:column;gap:5px;")}>
              <div style={css("display:flex;justify-content:space-between;gap:10px;font-size:13px;")}>
                <span style={css("font-weight:600;")}>{f.label}</span>
                <span style={css("font-variant-numeric:tabular-nums;")}><b>{f.value}</b></span>
              </div>
              <div style={css("height:14px;border-radius:999px;background:var(--color-neutral-200);overflow:hidden;")}>
                <div style={css(`height:100%;border-radius:999px;width:${f.w};background:${f.c};`)}></div>
              </div>
            </div>
          </Fragment>))}
        </div>
      </div>
    </section>
  </>) : null}

  {V.showBranchTable ? (<>
    <section style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:14px;")}>
      <div style={css("display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:10px;")}>
        <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>{V.tableTitle}</h2>
        <span style={css("font-size:12px;color:var(--color-neutral-700);")}>{V.tableNote}</span>
      </div>
      <div style={css("overflow-x:auto;")}>
        <table style={css("width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;min-width:1060px;font-size:13px;")}>
          <thead>
            <tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:right;text-transform:uppercase;letter-spacing:.06em;")}>
              <th style={css("text-align:left;padding:8px 8px 10px 0;font-weight:600;")}>Branch</th>
              <th style={css("padding:8px;font-weight:600;")}>Leads</th>
              <th style={css("padding:8px;font-weight:600;")}>Spend</th>
              <th style={css("padding:8px;font-weight:600;")}>CPL</th>
              <th style={css("padding:8px;font-weight:600;")}>Replied</th>
              <th style={css("padding:8px;font-weight:600;")}>Not replied</th>
              <th style={css("padding:8px;font-weight:600;")}>Avg reply</th>
              <th style={css("padding:8px;font-weight:600;")}>Cust. replied</th>
              <th style={css("padding:8px;font-weight:600;")}>Appt</th>
              <th style={css("padding:8px;font-weight:600;")}>Won</th>
              <th style={css("padding:8px;font-weight:600;")}>Revenue</th>
              <th style={css("padding:8px 0 10px 8px;font-weight:600;")}>ROAS</th>
            </tr>
          </thead>
          <tbody>
            {V.branchRows.map((b, i_b) => (<Fragment key={i_b}>
              <tr onClick={b.onClick} style={css("text-align:right;cursor:pointer;border-top:1px solid rgba(32,30,29,.08);")} className="rh4">
                <td style={css("text-align:left;padding:13px 8px 13px 0;")}>
                  <div style={css("display:flex;align-items:center;gap:9px;")}>
                    <span style={css(`width:9px;height:9px;border-radius:50%;flex:none;background:${b.color};`)}></span>
                    <span style={css("font-weight:700;white-space:nowrap;")}>{b.name}</span>
                  </div>
                </td>
                <td style={css("padding:13px 8px;")}>{b.n}</td>
                <td style={css("padding:13px 8px;")}>{b.sp}</td>
                <td style={css("padding:13px 8px;")}>{b.cpl}</td>
                <td style={css("padding:13px 8px;")}>{b.rr}</td>
                <td style={css(`padding:13px 8px;color:${b.unC};font-weight:600;`)}>{b.un}</td>
                <td style={css(`padding:13px 8px;color:${b.frtC};`)}>{b.frt}</td>
                <td style={css("padding:13px 8px;")}>{b.crr}</td>
                <td style={css("padding:13px 8px;")}>{b.ap}</td>
                <td style={css("padding:13px 8px;")}>{b.won}</td>
                <td style={css("padding:13px 8px;")}>{b.rev}</td>
                <td style={css("padding:13px 0 13px 8px;font-weight:700;")}>{b.roas}</td>
              </tr>
            </Fragment>))}
            <tr style={css("text-align:right;font-weight:700;border-top:1.5px solid var(--color-text);")}>
              <td style={css("text-align:left;padding:13px 8px 13px 0;")}>Total</td>
              <td style={css("padding:13px 8px;")}>{V.tot.n}</td>
              <td style={css("padding:13px 8px;")}>{V.tot.sp}</td>
              <td style={css("padding:13px 8px;")}>{V.tot.cpl}</td>
              <td style={css("padding:13px 8px;")}>{V.tot.rr}</td>
              <td style={css("padding:13px 8px;")}>{V.tot.un}</td>
              <td style={css("padding:13px 8px;")}>{V.tot.frt}</td>
              <td style={css("padding:13px 8px;")}>{V.tot.crr}</td>
              <td style={css("padding:13px 8px;")}>{V.tot.ap}</td>
              <td style={css("padding:13px 8px;")}>{V.tot.won}</td>
              <td style={css("padding:13px 8px;")}>{V.tot.rev}</td>
              <td style={css("padding:13px 0 13px 8px;")}>{V.tot.roas}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </>) : null}

  {V.showHighlights ? (<>
    <section style={css("background:var(--sun-100);border-radius:28px;padding:24px 26px;display:flex;flex-direction:column;gap:14px;")}>
      <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;color:var(--color-accent-2-900);")}>Highlights</h2>
      <div style={css("display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr));gap:12px;")}>
        {V.highlights.map((h, i_h) => (<Fragment key={i_h}>
          <div style={css("background:var(--color-neutral-100);border-radius:20px;padding:16px 18px;display:flex;flex-direction:column;gap:4px;")}>
            <div style={css("font-size:12px;font-weight:700;color:var(--color-accent-2-700);")}>{h.k}</div>
            <div style={css("font-size:16px;font-weight:700;")}>{h.v}</div>
            <div style={css("font-size:12px;color:var(--color-neutral-700);")}>{h.note}</div>
          </div>
        </Fragment>))}
      </div>
    </section>
  </>) : null}

  {V.isShow ? (<>
    <section style={css("display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,480px),1fr));gap:16px;")}>
      {V.showBrands ? (<ByBrand rows={V.brandRows} />) : null}
      <div style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:12px;")}>
        <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>Products</h2>
        <div style={css("overflow-x:auto;")}>
          <table style={css("width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums;min-width:420px;")}>
            <thead><tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:right;text-transform:uppercase;letter-spacing:.06em;")}>
              <th style={css("text-align:left;padding:8px 8px 10px 0;font-weight:600;")}>Product</th><th style={css("padding:8px;font-weight:600;")}>Inquiry</th><th style={css("padding:8px;font-weight:600;")}>Orders</th><th style={css("padding:8px;font-weight:600;")}>Conv.</th><th style={css("padding:8px 0 10px 8px;font-weight:600;")}>Sales</th>
            </tr></thead>
            <tbody>
              {V.prodRows.map((r, i_r) => (<Fragment key={i_r}>
                <tr style={css("text-align:right;border-top:1px solid rgba(32,30,29,.08);")}>
                  <td style={css("text-align:left;padding:11px 8px 11px 0;font-weight:600;white-space:nowrap;")}>{r.name}</td>
                  <td style={css("padding:11px 8px;")}>{r.n}</td><td style={css("padding:11px 8px;")}>{r.won}</td><td style={css("padding:11px 8px;")}>{r.cv}</td><td style={css("padding:11px 0 11px 8px;font-weight:700;")}>{r.rev}</td>
                </tr>
              </Fragment>))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  </>) : null}

  {V.showBranchExtras ? (<>
    <section style={css("display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,480px),1fr));gap:16px;")}>
      <div style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:12px;")}>
        <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>Top salespeople</h2>
        {V.topAgents.map((a, i_a) => (<Fragment key={i_a}>
          <div style={css("display:flex;align-items:center;gap:12px;padding:8px 0;border-top:1px solid rgba(32,30,29,.08);")}>
            <span style={css("width:34px;height:34px;border-radius:50%;flex:none;background:var(--color-accent-2-200);color:var(--color-accent-2-800);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;")}>{a.ini}</span>
            <div style={css("flex:1;min-width:0;")}>
              <div style={css("font-weight:700;")}>{a.name}</div>
              <div style={css("font-size:12px;color:var(--color-neutral-700);")}>{V.isShow ? <>AOV {a.aov}</> : <>{a.n} leads · {a.frt} avg reply · {a.crr} cust. reply</>}</div>
            </div>
            <div style={css("text-align:right;")}>
              <div style={css("font-weight:700;font-variant-numeric:tabular-nums;")}>{a.rev}</div>
              <div style={css("font-size:12px;color:var(--color-neutral-700);")}>{a.won} won</div>
            </div>
          </div>
        </Fragment>))}
      </div>
    </section>
  </>) : null}

  {V.isLG ? (<>
    <section style={css("display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,480px),1fr));gap:16px;")}>
      <div style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:12px;")}>
        <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>By branch</h2>
        <div style={css("overflow-x:auto;")}>
          <table style={css("width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums;min-width:520px;")}>
            <thead><tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:right;text-transform:uppercase;letter-spacing:.06em;")}>
              <th style={css("text-align:left;padding:8px 8px 10px 0;font-weight:600;")}>Branch</th><th style={css("padding:8px;font-weight:600;")}>Chats</th><th style={css("padding:8px;font-weight:600;")}>Replied</th><th style={css("padding:8px;font-weight:600;")}>Avg reply</th><th style={css("padding:8px;font-weight:600;")}>Cust. replied</th><th style={css("padding:8px;font-weight:600;")}>Phone</th><th style={css("padding:8px;font-weight:600;")}>Phone rate</th><th style={css("padding:8px 0 10px 8px;font-weight:600;")}>Appts</th>
            </tr></thead>
            <tbody>
              {V.lvRows.map((r, i_r) => (<Fragment key={i_r}>
                <tr style={css("text-align:right;border-top:1px solid rgba(32,30,29,.08);")}>
                  <td style={css("text-align:left;padding:13px 8px 13px 0;font-weight:700;white-space:nowrap;")}><span style={css(`display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:8px;background:${r.color};`)}></span>{r.name}</td>
                  <td style={css("padding:13px 8px;font-weight:700;")}>{r.n}</td><td style={css("padding:13px 8px;")}>{r.rr}</td><td style={css(`padding:13px 8px;color:${r.frtC};`)}>{r.frt}</td><td style={css("padding:13px 8px;")}>{r.crr}</td><td style={css("padding:13px 8px;font-weight:700;")}>{r.phc}</td><td style={css("padding:13px 8px;")}>{r.phr}</td><td style={css("padding:13px 0 13px 8px;")}>{r.ap}</td>
                </tr>
              </Fragment>))}
            </tbody>
          </table>
        </div>
      </div>
      <div style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:12px;")}>
        <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>CS team</h2>
        <div style={css("overflow-x:auto;")}>
          <table style={css("width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums;min-width:560px;")}>
            <thead><tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:right;text-transform:uppercase;letter-spacing:.06em;")}>
              <th style={css("text-align:left;padding:8px 8px 10px 0;font-weight:600;")}>Agent</th><th style={css("padding:8px;font-weight:600;")}>Chats</th><th style={css("padding:8px;font-weight:600;")}>Avg reply</th><th style={css("padding:8px;font-weight:600;")}>Phone</th><th style={css("padding:8px;font-weight:600;")}>Appts</th><th style={css("padding:8px;font-weight:600;")}>Appt rate</th><th style={css("padding:8px 0 10px 8px;font-weight:600;")}>Show-up</th>
            </tr></thead>
            <tbody>
              {V.csRows.map((a, i_a) => (<Fragment key={i_a}>
                <tr style={css("text-align:right;border-top:1px solid rgba(32,30,29,.08);")}>
                  <td style={css("text-align:left;padding:11px 8px 11px 0;white-space:nowrap;")}><span style={css("display:inline-flex;width:30px;height:30px;border-radius:50%;align-items:center;justify-content:center;font-size:11px;font-weight:700;margin-right:9px;background:var(--color-accent-2-200);color:var(--color-accent-2-800);")}>{a.ini}</span><b>{a.name}</b></td>
                  <td style={css("padding:11px 8px;")}>{a.n}</td><td style={css(`padding:11px 8px;color:${a.frtC};`)}>{a.frt}</td><td style={css("padding:11px 8px;")}>{a.phr}</td><td style={css("padding:11px 8px;font-weight:700;")}>{a.ap}</td><td style={css("padding:11px 8px;")}>{a.apr}</td><td style={css("padding:11px 0 11px 8px;")}>{a.showr}</td>
                </tr>
              </Fragment>))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  </>) : null}

  {V.showAds ? (<>
    <section style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:14px;")}>
      <div style={css("display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:4px 16px;")}>
        <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>Ads performance</h2>
        <div style={css("font-size:12px;color:var(--color-neutral-700);")}>{V.adNote} · click an ad to see it</div>
      </div>
      {V.adWait ? (<><div style={css("padding:10px 14px;border-radius:16px;font-size:13px;background:var(--sun-100);")}>Meta has not sent every day of this period yet, so the spend below is too low. Refresh in a minute.</div></>) : null}
      <div style={css("overflow-x:auto;")}>
        <table style={css("width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;min-width:1060px;font-size:13px;")}>
          <thead>
            <tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:right;text-transform:uppercase;letter-spacing:.06em;")}>
              <th style={css("text-align:left;padding:8px 8px 10px 0;font-weight:600;")}>Ad</th>
              <th style={css("padding:8px 8px;font-weight:600;white-space:nowrap;")}>Leads</th>
              <th style={css("padding:8px 8px;font-weight:600;white-space:nowrap;")}>Spend</th>
              <th style={css("padding:8px 8px;font-weight:600;white-space:nowrap;")}>Cost per lead</th>
              <th style={css("padding:8px 8px;font-weight:600;white-space:nowrap;")}>Replied</th>
              <th style={css("padding:8px 8px;font-weight:600;white-space:nowrap;")}>Cust. replied</th>
              <th style={css("padding:8px 8px;font-weight:600;white-space:nowrap;")}>Appt</th>
              <th style={css("padding:8px 8px;font-weight:600;white-space:nowrap;")}>Won</th>
              <th style={css("padding:8px 8px;font-weight:600;white-space:nowrap;")}>Revenue</th>
              <th style={css("padding:8px 0 10px 8px;font-weight:600;white-space:nowrap;")}>ROAS</th>
            </tr>
          </thead>
          <tbody>
            {V.adRows.map((a) => (
              <tr key={a.id} onClick={a.onClick} className="rh1" style={css("text-align:right;border-top:1px solid rgba(32,30,29,.08);cursor:pointer;")}>
                <td style={css("text-align:left;padding:12px 8px 12px 0;max-width:360px;")}>
                  <a href={a.url} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()} style={css("font-weight:700;color:var(--color-text);text-decoration:none;overflow-wrap:anywhere;")}>{a.name} <span style={css("color:var(--color-accent-700);")}>↗</span></a>
                </td>
                <td style={css("padding:12px 8px;white-space:nowrap;font-weight:700;")}>{a.n}</td>
                <td style={css("padding:12px 8px;white-space:nowrap;")}>{a.sp}</td>
                <td style={css("padding:12px 8px;white-space:nowrap;")}>{a.cpl}</td>
                <td style={css("padding:12px 8px;white-space:nowrap;")}>{a.rr}</td>
                <td style={css("padding:12px 8px;white-space:nowrap;")}>{a.crr}</td>
                <td style={css("padding:12px 8px;white-space:nowrap;")}>{a.ap}</td>
                <td style={css("padding:12px 8px;white-space:nowrap;")}>{a.won}</td>
                <td style={css("padding:12px 8px;white-space:nowrap;")}>{a.rev}</td>
                <td style={css("padding:12px 0 12px 8px;white-space:nowrap;font-weight:700;")}>{a.roas}</td>
              </tr>
            ))}
            <tr style={css("text-align:right;border-top:2px solid var(--color-neutral-300);font-weight:700;")}>
              <td style={css("text-align:left;padding:12px 8px 12px 0;")}>Total</td>
              <td style={css("padding:12px 8px;white-space:nowrap;")}>{V.adTotal.n}</td>
              <td style={css("padding:12px 8px;white-space:nowrap;")}>{V.adTotal.sp}</td>
              <td style={css("padding:12px 8px;white-space:nowrap;")}>{V.adTotal.cpl}</td>
              <td style={css("padding:12px 8px;white-space:nowrap;")}>{V.adTotal.rr}</td>
              <td style={css("padding:12px 8px;white-space:nowrap;")}>{V.adTotal.crr}</td>
              <td style={css("padding:12px 8px;white-space:nowrap;")}>{V.adTotal.ap}</td>
              <td style={css("padding:12px 8px;white-space:nowrap;")}>{V.adTotal.won}</td>
              <td style={css("padding:12px 8px;white-space:nowrap;")}>{V.adTotal.rev}</td>
              <td style={css("padding:12px 0 12px 8px;white-space:nowrap;")}>{V.adTotal.roas}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </>) : null}

  {V.showPlatforms ? (<>
    <section style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:14px;")}>
      <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>Platforms</h2>
      <div style={css("overflow-x:auto;")}>
        <table style={css("width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;min-width:1060px;font-size:13px;")}>
          <thead>
            <tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:right;text-transform:uppercase;letter-spacing:.06em;")}>
              <th style={css("text-align:left;padding:8px 8px 10px 0;font-weight:600;")}>Platform</th>
              <th style={css("text-align:left;padding:8px;font-weight:600;")}>Share</th>
              <th style={css("padding:8px;font-weight:600;")}>Leads</th>
              <th style={css("padding:8px;font-weight:600;")}>Spend</th>
              <th style={css("padding:8px;font-weight:600;")}>CPL</th>
              <th style={css("padding:8px;font-weight:600;")}>Replied</th>
              <th style={css("padding:8px;font-weight:600;")}>Avg reply</th>
              <th style={css("padding:8px;font-weight:600;")}>Cust. replied</th>
              <th style={css("padding:8px;font-weight:600;")}>Appt</th>
              <th style={css("padding:8px;font-weight:600;")}>Won</th>
              <th style={css("padding:8px;font-weight:600;")}>Revenue</th>
              <th style={css("padding:8px 0 10px 8px;font-weight:600;")}>ROAS</th>
            </tr>
          </thead>
          <tbody>
            {V.platformRows.map((p, i_p) => (<Fragment key={i_p}>
              <tr style={css("text-align:right;border-top:1px solid rgba(32,30,29,.08);")}>
                <td style={css("text-align:left;padding:12px 8px 12px 0;")}>
                  <div style={css("font-weight:700;white-space:nowrap;")}>{p.name}</div>
                  <div style={css("font-size:11px;color:var(--color-neutral-700);")}>{p.kind}</div>
                </td>
                <td style={css("text-align:left;padding:12px 8px;width:170px;")}>
                  <div style={css("display:flex;align-items:center;gap:8px;")}>
                    <div style={css("flex:1;height:8px;border-radius:999px;background:var(--color-neutral-200);overflow:hidden;")}><div style={css(`height:100%;border-radius:999px;width:${p.shareW};background:var(--color-accent);`)}></div></div>
                    <span style={css("font-size:12px;width:40px;text-align:right;")}>{p.share}</span>
                  </div>
                </td>
                <td style={css("padding:12px 8px;")}>{p.n}</td>
                <td style={css("padding:12px 8px;")}>{p.sp}</td>
                <td style={css("padding:12px 8px;")}>{p.cpl}</td>
                <td style={css("padding:12px 8px;")}>{p.rr}</td>
                <td style={css("padding:12px 8px;")}>{p.frt}</td>
                <td style={css("padding:12px 8px;")}>{p.crr}</td>
                <td style={css("padding:12px 8px;")}>{p.ap}</td>
                <td style={css("padding:12px 8px;")}>{p.won}</td>
                <td style={css("padding:12px 8px;")}>{p.rev}</td>
                <td style={css("padding:12px 0 12px 8px;font-weight:700;")}>{p.roas}</td>
              </tr>
            </Fragment>))}
          </tbody>
        </table>
      </div>
    </section>
  </>) : null}

  {V.showMatrix ? (<>
    <section style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:14px;")}>
      <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>Leads by branch and platform</h2>
      <div style={css("overflow-x:auto;")}>
        <table style={css("width:100%;border-collapse:separate;border-spacing:4px;font-variant-numeric:tabular-nums;min-width:900px;")}>
          <thead>
            <tr style={css("font-size:11px;color:var(--color-neutral-700);")}>
              <th style={css("text-align:left;padding:6px 8px 6px 0;font-weight:600;")}>Branch</th>
              {V.matrixHead.map((h, i_h) => (<Fragment key={i_h}>
                <th style={css("padding:6px 4px;font-weight:600;text-align:center;white-space:nowrap;")}>{h}</th>
              </Fragment>))}
            </tr>
          </thead>
          <tbody>
            {V.matrix.map((row, i_row) => (<Fragment key={i_row}>
              <tr>
                <td style={css("padding:6px 8px 6px 0;font-weight:700;white-space:nowrap;")}>{row.name}</td>
                {row.cells.map((cell, i_cell) => (<Fragment key={i_cell}>
                  <td title={cell.title} style={css(`padding:11px 4px;text-align:center;border-radius:12px;background:${cell.bg};color:${cell.fg};font-size:13px;font-weight:600;`)}>{cell.n}</td>
                </Fragment>))}
              </tr>
            </Fragment>))}
          </tbody>
        </table>
      </div>
    </section>
  </>) : null}

  {V.isSettings ? (<>
    <section style={css("display:flex;flex-direction:column;gap:16px;")}>
      {V.hasPending ? (<>
        <div style={css("background:var(--sun-100);border:1.5px solid var(--sun);border-radius:28px;padding:22px 24px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px;")}>
          <div style={css("display:flex;flex-direction:column;gap:4px;")}>
            <div style={css("font-size:11px;letter-spacing:.14em;text-transform:uppercase;font-weight:700;color:var(--warn-ink);")}>Waiting for setup · from ERP</div>
            <div style={css("font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:26px;")}>{V.pending.erp}</div>
            <div style={css("font-size:13px;color:var(--color-neutral-700);")}>{V.pending.staffN} salespeople · first seen {V.pending.detected} · not shown in reports yet</div>
          </div>
          <button onClick={V.openSetup} style={css("border:none;background:var(--color-accent);color:var(--on-dark);border-radius:999px;padding:10px 22px;font-size:14px;font-weight:700;cursor:pointer;")} className="rh6">Set up branch</button>
        </div>
      </>) : null}
      <div style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:14px;")}>
        <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>Branches in the report</h2>
        <div style={css("overflow-x:auto;")}>
          <table style={css("width:100%;border-collapse:collapse;font-size:13px;min-width:900px;")}>
            <thead>
              <tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:left;text-transform:uppercase;letter-spacing:.06em;")}>
                <th style={css("padding:8px 8px 10px 0;font-weight:600;")}>Branch</th>
                <th style={css("padding:8px;font-weight:600;")}>Type</th>
                <th style={css("padding:8px;font-weight:600;")}>ERP branch</th>
                <th style={css("padding:8px;font-weight:600;")}>Sales data from</th>
                <th style={css("padding:8px;font-weight:600;")}>Ad accounts</th>
                <th style={css("padding:8px;font-weight:600;text-align:right;")}>Salespeople</th>
                <th style={css("padding:8px 0 10px 8px;font-weight:600;")}>Status</th>
              </tr>
            </thead>
            <tbody>
              {V.settingsRows.map((r, i_r) => (<Fragment key={i_r}>
                <tr style={css("border-top:1px solid rgba(32,30,29,.08);")}>
                  <td style={css("padding:13px 8px 13px 0;font-weight:700;white-space:nowrap;")}><span style={css(`display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:8px;background:${r.color};`)}></span>{r.name}</td>
                  <td style={css("padding:13px 8px;")}>{r.kind}</td>
                  <td style={css("padding:13px 8px;color:var(--color-neutral-700);")}>{r.erp}</td>
                  <td style={css("padding:13px 8px;white-space:nowrap;font-weight:600;")}>{r.portal}</td>
                  <td style={css("padding:13px 8px;color:var(--color-neutral-700);")}><span style={css("display:inline-block;padding:2px 8px;border-radius:999px;background:var(--color-accent-2-100);color:var(--color-accent-2-800);font-size:11px;font-weight:700;margin-right:6px;")}>{r.adsOk}</span>{r.acc}</td>
                  <td style={css("padding:13px 8px;text-align:right;")}>{r.staff}</td>
                  <td style={css("padding:13px 0 13px 8px;")}><span style={css(`display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;background:${r.stBg};color:${r.stFg};`)}>{r.status}</span></td>
                </tr>
              </Fragment>))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  </>) : null}

  {V.isLeads ? (<>
    <section style={css("display:flex;flex-direction:column;gap:14px;")}>
      <div style={css("display:flex;flex-wrap:wrap;gap:8px;")}>
        {V.statusChips.map((c, i_c) => (<Fragment key={i_c}>
          <button onClick={c.onClick} style={css(`display:flex;gap:8px;align-items:center;padding:8px 15px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;border:1.5px solid ${c.bd};color:${c.fg};background:${c.bg};`)}>{c.label}<span style={css("font-variant-numeric:tabular-nums;opacity:.75;")}>{c.n}</span></button>
        </Fragment>))}
      </div>
      <div style={css("display:flex;flex-wrap:wrap;gap:8px;align-items:center;")}>
        <input value={V.q} onChange={V.onQ} placeholder="Search name, phone or lead ID" style={css("flex:1;min-width:220px;max-width:340px;padding:9px 18px;border:1.5px solid var(--color-neutral-300);border-radius:999px;background:var(--color-neutral-100);font-size:13px;color:var(--color-text);")} />
        <select aria-label="Platform" value={V.platform} onChange={V.onPlatform} style={css("padding:9px 16px;border:1.5px solid var(--color-neutral-300);border-radius:999px;background:var(--color-neutral-100);font-size:13px;font-weight:600;color:var(--color-text);cursor:pointer;")}>
          {V.platformOptions.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
      </div>
      <div style={css("background:var(--color-neutral-100);border-radius:28px;padding:10px 22px 16px;overflow-x:auto;")}>
        <table style={css("width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;min-width:1120px;font-size:13px;")}>
          <thead>
            <tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:left;text-transform:uppercase;letter-spacing:.06em;")}>
              <th style={css("padding:12px 8px 10px 0;font-weight:600;")}>Received</th>
              <th style={css("padding:12px 8px 10px;font-weight:600;")}>Customer</th>
              <th style={css("padding:12px 8px 10px;font-weight:600;")}>Branch</th>
              <th style={css("padding:12px 8px 10px;font-weight:600;")}>Platform</th>
              <th style={css("padding:12px 8px 10px;font-weight:600;")}>Salesperson</th>
              <th style={css("padding:12px 8px 10px;font-weight:600;")}>1st reply</th>
              <th style={css("padding:12px 8px 10px;font-weight:600;")}>Customer replied</th>
              <th style={css("padding:12px 8px 10px;font-weight:600;")}>Status</th>
              <th style={css("padding:12px 0 10px 8px;font-weight:600;text-align:right;")}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {V.leadRows.map((l, i_l) => (<Fragment key={i_l}>
              <tr onClick={l.onClick} style={css("border-top:1px solid rgba(32,30,29,.08);cursor:pointer;")} className="rh4">
                <td style={css("padding:11px 8px 11px 0;white-space:nowrap;")}>{l.when}</td>
                <td style={css("padding:11px 8px;")}>
                  <div style={css("font-weight:700;")}>{l.name}</div>
                  <div style={css("font-size:11px;color:var(--color-neutral-700);")}>{l.id} · {l.phone}</div>
                </td>
                <td style={css("padding:11px 8px;white-space:nowrap;")}><span style={css(`display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px;background:${l.color};`)}></span>{l.branch}</td>
                <td style={css("padding:11px 8px;white-space:nowrap;")}>{l.platform}</td>
                <td style={css("padding:11px 8px;white-space:nowrap;")}>{l.agent}</td>
                <td style={css("padding:11px 8px;white-space:nowrap;")}>
                  <span style={css(`display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:600;background:${l.frtBg};color:${l.frtFg};`)}>{l.frt}</span>
                </td>
                <td style={css(`padding:11px 8px;color:${l.crC};font-weight:600;`)}>{l.cr}</td>
                <td style={css("padding:11px 8px;")}>
                  <span style={css(`display:inline-block;padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap;background:${l.stBg};color:${l.stFg};`)}>{l.st}</span>
                </td>
                <td style={css("padding:11px 0 11px 8px;text-align:right;font-weight:600;")}>{l.amt}</td>
              </tr>
            </Fragment>))}
          </tbody>
        </table>
      </div>
      <div style={css("display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;")}>
        <span style={css("font-size:12px;color:var(--color-neutral-700);")}>{V.leadCountText}</span>
        {V.hasMore ? (<>
          <button onClick={V.showMore} style={css("border:1.5px solid var(--color-text);background:transparent;color:var(--color-text);padding:8px 18px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;")} className="rh5">Show more</button>
        </>) : null}
      </div>
    </section>
  </>) : null}

  {V.isTeam ? (<>
    <section style={css("background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:14px;")}>
      <h2 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;")}>Sales by salesperson</h2>
      <div style={css("overflow-x:auto;")}>
        <table style={css("width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums;min-width:1080px;font-size:13px;")}>
          <thead>
            <tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:right;text-transform:uppercase;letter-spacing:.06em;")}>
              <th style={css("text-align:left;padding:8px 8px 10px 0;font-weight:600;width:44px;")}>#</th>
              <th style={css("text-align:left;padding:8px;font-weight:600;")}>Salesperson</th>
              <th style={css("text-align:left;padding:8px;font-weight:600;")}>Branch</th>
              <th style={css("padding:8px;font-weight:600;")}>Leads</th>
              <th style={css("padding:8px;font-weight:600;")}>Replied</th>
              <th style={css("padding:8px;font-weight:600;")}>Avg reply</th>
              <th style={css("padding:8px;font-weight:600;")}>Visits</th>
              <th style={css("padding:8px;font-weight:600;")}>Orders</th>
              <th style={css("padding:8px;font-weight:600;")}>Conv.</th>
              <th style={css("padding:8px;font-weight:600;")}>AOV</th>
              <th style={css("padding:8px 0 10px 8px;font-weight:600;width:220px;")}>Total sales</th>
            </tr>
          </thead>
          <tbody>
            {V.agentRows.map((a, i_a) => (<Fragment key={i_a}>
              <tr onClick={a.onClick} style={css("text-align:right;border-top:1px solid rgba(32,30,29,.08);cursor:pointer;")} className="rh4">
                <td style={css("text-align:left;padding:11px 8px 11px 0;")}><span style={css(`display:inline-flex;width:28px;height:28px;border-radius:50%;align-items:center;justify-content:center;font-size:12px;font-weight:700;background:${a.rkBg};color:${a.rkFg};`)}>{a.rank}</span></td>
                <td style={css("text-align:left;padding:11px 8px;font-weight:700;white-space:nowrap;")}>{a.name}</td>
                <td style={css("text-align:left;padding:11px 8px;white-space:nowrap;")}><span style={css(`display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px;background:${a.color};`)}></span>{a.branch}</td>
                <td style={css("padding:11px 8px;")}>{a.n}</td>
                <td style={css("padding:11px 8px;")}>{a.rr}</td>
                <td style={css(`padding:11px 8px;color:${a.frtC};`)}>{a.frt}</td>
                <td style={css("padding:11px 8px;")}>{a.vis}</td>
                <td style={css("padding:11px 8px;font-weight:700;")}>{a.won}</td>
                <td style={css("padding:11px 8px;")}>{a.cv}</td>
                <td style={css("padding:11px 8px;")}>{a.aov}</td>
                <td style={css("padding:11px 0 11px 8px;")}>
                  <div style={css("display:flex;align-items:center;gap:10px;justify-content:flex-end;")}>
                    <div style={css("flex:1;height:8px;border-radius:999px;background:var(--color-neutral-200);overflow:hidden;")}><div style={css(`height:100%;border-radius:999px;width:${a.bar};background:var(--color-accent);`)}></div></div>
                    <span style={css("font-weight:700;min-width:76px;")}>{a.revFull}</span>
                  </div>
                </td>
              </tr>
            </Fragment>))}
          </tbody>
        </table>
      </div>
    </section>
  </>) : null}

</main>

{V.hasSel ? (<>
  <div onClick={V.closeSel} style={css("position:fixed;inset:0;background:rgba(46,43,37,.32);z-index:10;")}></div>
  <aside style={css("position:fixed;top:12px;right:12px;bottom:12px;width:min(430px,calc(100vw - 24px));background:var(--color-neutral-100);border-radius:28px;box-shadow:var(--shadow-lg);z-index:11;overflow-y:auto;padding:28px;display:flex;flex-direction:column;gap:20px;")}>
    <div style={css("display:flex;justify-content:space-between;align-items:flex-start;gap:12px;")}>
      <div style={css("display:flex;flex-direction:column;gap:4px;")}>
        <div style={css("font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--color-accent-700);font-weight:700;")}>{V.sel.id}</div>
        <h3 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:28px;line-height:1.1;")}>{V.sel.name}</h3>
        <div style={css("font-size:13px;color:var(--color-neutral-700);")}>{V.sel.phone}</div>
        {V.sel.hasPortal ? (<><a href={V.sel.portalUrl} target="_blank" rel="noopener" style={css("align-self:flex-start;margin-top:6px;padding:7px 14px;border-radius:999px;background:var(--color-accent);color:var(--on-dark);font-size:12px;font-weight:700;text-decoration:none;")} className="rh3">{V.sel.portal}</a></>) : null}
      </div>
      <button onClick={V.closeSel} style={css("border:none;background:var(--color-surface);border-radius:999px;padding:7px 14px;cursor:pointer;font-size:12px;font-weight:600;color:var(--color-text);")}>Close</button>
    </div>
    <div style={css("display:grid;grid-template-columns:1fr 1fr;gap:8px;")}>
      {V.sel.facts.map((f, i_f) => (<Fragment key={i_f}>
        <div style={css("padding:10px 14px;border-radius:16px;background:var(--color-bg);")}>
          <div style={css("font-size:11px;color:var(--color-neutral-700);")}>{f.k}</div>
          <div style={css(`font-size:14px;font-weight:700;color:${f.c};`)}>{f.v}</div>
        </div>
      </Fragment>))}
    </div>
    <div style={css("display:flex;flex-direction:column;")}>
      <h4 style={css("margin:0 0 12px;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:19px;")}>Timeline</h4>
      {V.sel.timeline.map((e, i_e) => (<Fragment key={i_e}>
        <div style={css("display:grid;grid-template-columns:16px 1fr;gap:12px;")}>
          <div style={css("display:flex;flex-direction:column;align-items:center;")}>
            <div style={css(`width:12px;height:12px;border-radius:50%;margin-top:4px;background:${e.c};`)}></div>
            <div style={css("flex:1;width:2px;border-radius:2px;background:var(--color-neutral-300);")}></div>
          </div>
          <div style={css("padding-bottom:16px;")}>
            <div style={css("font-size:13px;font-weight:700;")}>{e.t}</div>
            <div style={css("font-size:12px;color:var(--color-neutral-700);font-variant-numeric:tabular-nums;")}>{e.time} · {e.note}</div>
          </div>
        </div>
      </Fragment>))}
    </div>
  </aside>
</>) : null}

{V.hasAgent ? (<>
  <div onClick={V.closeAgent} style={css("position:fixed;inset:0;background:rgba(46,43,37,.32);z-index:10;")}></div>
  <aside style={css("position:fixed;top:12px;right:12px;bottom:12px;width:min(480px,calc(100vw - 24px));background:var(--color-neutral-100);border-radius:28px;box-shadow:var(--shadow-lg);z-index:11;overflow-y:auto;padding:28px;display:flex;flex-direction:column;gap:20px;")}>
    <div style={css("display:flex;justify-content:space-between;align-items:center;gap:12px;")}>
      <div style={css("display:flex;align-items:center;gap:12px;")}>
        <span style={css("width:44px;height:44px;border-radius:50%;background:var(--color-accent-2-200);color:var(--color-accent-2-800);display:flex;align-items:center;justify-content:center;font-weight:700;")}>{V.ag.ini}</span>
        <div><h3 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:26px;line-height:1.1;")}>{V.ag.name}</h3><div style={css("font-size:13px;color:var(--color-neutral-700);")}>{V.ag.branch}</div></div>
      </div>
      <button onClick={V.closeAgent} style={css("border:none;background:var(--color-surface);border-radius:999px;padding:7px 14px;cursor:pointer;font-size:12px;font-weight:600;color:var(--color-text);")}>Close</button>
    </div>
    <div style={css("display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;")}>
      {V.ag.facts.map((f, i_f) => (<Fragment key={i_f}>
        <div style={css("padding:12px 14px;border-radius:16px;background:var(--color-bg);")}><div style={css("font-size:11px;color:var(--color-neutral-700);")}>{f.k}</div><div style={css("font-size:17px;font-weight:700;font-variant-numeric:tabular-nums;")}>{f.v}</div></div>
      </Fragment>))}
    </div>
    <div style={css("display:flex;flex-direction:column;gap:8px;")}>
      <h4 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:18px;")}>Sales by source</h4>
      <table style={css("width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums;")}>
        <thead><tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:right;text-transform:uppercase;letter-spacing:.06em;")}><th style={css("text-align:left;padding:6px 6px 8px 0;font-weight:600;")}>Source</th><th style={css("padding:6px;font-weight:600;")}>Leads</th><th style={css("padding:6px;font-weight:600;")}>Orders</th><th style={css("padding:6px 0 8px 6px;font-weight:600;")}>Sales</th></tr></thead>
        <tbody>{V.ag.src.map((r, i_r) => (<Fragment key={i_r}><tr style={css("text-align:right;border-top:1px solid rgba(32,30,29,.08);")}><td style={css("text-align:left;padding:9px 6px 9px 0;font-weight:600;")}>{r.name}</td><td style={css("padding:9px 6px;")}>{r.n}</td><td style={css("padding:9px 6px;")}>{r.o}</td><td style={css("padding:9px 0 9px 6px;font-weight:700;")}>{r.s}</td></tr></Fragment>))}</tbody>
      </table>
    </div>
    {V.ag.hasOrders ? (<>
      <div style={css("display:flex;flex-direction:column;gap:8px;")}>
        <h4 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:18px;")}>Orders</h4>
        {V.ag.orders.map((o, i_o) => (<Fragment key={i_o}>
          <div style={css("display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-top:1px solid rgba(32,30,29,.08);font-size:13px;")}>
            <div><div style={css("font-weight:700;")}>{o.name}</div><div style={css("font-size:12px;color:var(--color-neutral-700);")}>{o.date} · {o.src}</div></div>
            <div style={css("font-weight:700;font-variant-numeric:tabular-nums;")}>{o.amt}</div>
          </div>
        </Fragment>))}
      </div>
    </>) : null}
  </aside>
</>) : null}

{V.showImport ? (<>
  <div onClick={V.closeImport} style={css("position:fixed;inset:0;background:rgba(46,43,37,.32);z-index:10;")}></div>
  <aside style={css("position:fixed;top:12px;right:12px;bottom:12px;width:min(620px,calc(100vw - 24px));background:var(--color-neutral-100);border-radius:28px;box-shadow:var(--shadow-lg);z-index:11;overflow-y:auto;padding:28px;display:flex;flex-direction:column;gap:20px;")}>
    <div style={css("display:flex;justify-content:space-between;align-items:flex-start;gap:12px;")}>
      <div style={css("display:flex;flex-direction:column;gap:4px;")}>
        <div style={css("font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--color-accent-700);font-weight:700;")}>{V.impBranch} · Google Sheet</div>
        <h3 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:28px;line-height:1.1;")}>Sales sync</h3>
        <div style={css("font-size:13px;color:var(--color-neutral-700);")}>{V.impSub}</div>
      </div>
      <button onClick={V.closeImport} style={css("border:none;background:var(--color-surface);border-radius:999px;padding:7px 14px;cursor:pointer;font-size:12px;font-weight:600;color:var(--color-text);")}>Close</button>
    </div>
    <div style={css("display:flex;flex-direction:column;gap:8px;padding:14px 16px;border-radius:20px;background:var(--color-bg);")}>
      <div style={css("display:flex;justify-content:space-between;align-items:center;gap:10px;")}>
        <span style={css("font-size:13px;font-weight:700;")}>Sheet link</span>
        {V.sheetView ? (<>
          <button onClick={V.startSheetEdit} style={css("border:1.5px solid var(--color-neutral-300);background:transparent;color:var(--color-text);border-radius:999px;padding:5px 14px;font-size:12px;font-weight:600;cursor:pointer;")}>Change link</button>
        </>) : null}
      </div>
      {V.sheetView ? (<>
        <a href={V.sheetUrl} target="_blank" rel="noopener" style={css("font-size:12px;word-break:break-all;color:var(--color-accent-700);")}>{V.sheetUrl}</a>
      </>) : null}
      {V.sheetEdit ? (<>
        <input value={V.sheetDraft} onChange={V.onSheetDraft} placeholder="https://docs.google.com/spreadsheets/d/…" style={css("padding:10px 16px;border-radius:999px;border:1.5px solid var(--color-neutral-300);background:var(--on-dark);font-size:13px;color:var(--color-text);")} />
        {V.hasSheetErr ? (<>
          <div style={css("font-size:12px;color:var(--bad);")}>{V.sheetErr}</div>
        </>) : null}
        <div style={css("display:flex;gap:8px;")}>
          <button onClick={V.saveSheet} disabled={V.saving || V.syncing} style={css("border:none;background:var(--color-accent);color:var(--on-dark);border-radius:999px;padding:8px 18px;font-size:13px;font-weight:700;cursor:pointer;")}>{V.saveLabel}</button>
          <button onClick={V.cancelSheetEdit} style={css("border:1.5px solid var(--color-neutral-300);background:transparent;color:var(--color-text);border-radius:999px;padding:8px 16px;font-size:13px;font-weight:600;cursor:pointer;")}>Cancel</button>
        </div>
      </>) : null}
    </div>
    {V.hasUpNote ? (<><div style={css(`padding:10px 14px;border-radius:16px;font-size:13px;background:${V.upBg};color:${V.upFg};`)}>{V.upNote}</div></>) : null}
    <div style={css("display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;")}>
      <div style={css("padding:12px 14px;border-radius:16px;background:var(--color-bg);")}><div style={css("font-size:11px;color:var(--color-neutral-700);")}>Rows</div><div style={css("font-size:20px;font-weight:700;")}>{V.impStats.rows}</div></div>
      <div style={css("padding:12px 14px;border-radius:16px;background:var(--color-accent-2-100);")}><div style={css("font-size:11px;color:var(--color-accent-2-800);")}>Matched to a lead</div><div style={css("font-size:20px;font-weight:700;")}>{V.impStats.matched}</div></div>
      <div style={css("padding:12px 14px;border-radius:16px;background:var(--sun-100);")}><div style={css("font-size:11px;color:var(--warn-ink);")}>Walk-in</div><div style={css("font-size:20px;font-weight:700;")}>{V.impStats.walk}</div></div>
      <div style={css("padding:12px 14px;border-radius:16px;background:var(--bad-tint);")}><div style={css("font-size:11px;color:var(--bad);")}>Need attention</div><div style={css("font-size:20px;font-weight:700;")}>{V.impStats.issues}</div></div>
    </div>
    <div style={css("overflow-x:auto;")}>
      <table style={css("width:100%;border-collapse:collapse;font-size:12px;min-width:540px;")}>
        <thead><tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:left;text-transform:uppercase;letter-spacing:.06em;")}>
          <th style={css("padding:6px 6px 8px 0;font-weight:600;")}>Date</th><th style={css("padding:6px;font-weight:600;")}>Customer</th><th style={css("padding:6px;font-weight:600;")}>Salesperson</th><th style={css("padding:6px;font-weight:600;text-align:right;")}>Amount</th><th style={css("padding:6px 0 8px 6px;font-weight:600;")}>Result</th>
        </tr></thead>
        <tbody>
          {V.impRows.map((r, i_r) => (<Fragment key={i_r}>
            <tr style={css("border-top:1px solid rgba(32,30,29,.08);")}>
              <td style={css("padding:9px 6px 9px 0;white-space:nowrap;")}>{r.date}</td>
              <td style={css("padding:9px 6px;")}><div style={css("font-weight:700;")}>{r.name}</div><div style={css("color:var(--color-neutral-700);")}>{r.phone}</div></td>
              <td style={css("padding:9px 6px;white-space:nowrap;")}>{r.sp}</td>
              <td style={css("padding:9px 6px;text-align:right;font-weight:600;white-space:nowrap;")}>{r.amt}</td>
              <td style={css("padding:9px 0 9px 6px;")}><span style={css(`display:inline-block;padding:3px 9px;border-radius:999px;font-weight:600;background:${r.mBg};color:${r.mFg};`)}>{r.match}</span></td>
            </tr>
          </Fragment>))}
        </tbody>
      </table>
    </div>
    <div style={css("display:flex;gap:10px;flex-wrap:wrap;")}>
      <a href={V.sheetUrl} target="_blank" rel="noopener" style={css("flex:1;display:inline-flex;justify-content:center;border:none;background:var(--color-accent);color:var(--on-dark);border-radius:999px;padding:12px 20px;font-size:14px;font-weight:700;text-decoration:none;")} className="rh3">Fix rows in Google Sheet ↗</a>
      <button onClick={V.syncNow} disabled={V.syncing} style={css("border:1.5px solid var(--color-neutral-300);background:transparent;color:var(--color-text);border-radius:999px;padding:12px 20px;font-size:14px;font-weight:600;cursor:pointer;")}>{V.syncLabel}</button>
    </div>
  </aside>
</>) : null}

{V.showSetup ? (<>
  <div onClick={V.closeSetup} style={css("position:fixed;inset:0;background:rgba(46,43,37,.32);z-index:10;")}></div>
  <aside style={css("position:fixed;top:12px;right:12px;bottom:12px;width:min(460px,calc(100vw - 24px));background:var(--color-neutral-100);border-radius:28px;box-shadow:var(--shadow-lg);z-index:11;overflow-y:auto;padding:28px;display:flex;flex-direction:column;gap:22px;")}>
    <div style={css("display:flex;justify-content:space-between;align-items:flex-start;gap:12px;")}>
      <div style={css("display:flex;flex-direction:column;gap:4px;")}>
        <div style={css("font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--color-accent-700);font-weight:700;")}>New from ERP · {V.pending.erp}</div>
        <h3 style={css("margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:28px;line-height:1.1;")}>Set up branch</h3>
      </div>
      <button onClick={V.closeSetup} style={css("border:none;background:var(--color-surface);border-radius:999px;padding:7px 14px;cursor:pointer;font-size:12px;font-weight:600;color:var(--color-text);")}>Close</button>
    </div>
    <label style={css("display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:700;")}>Name in the report
      <input value={V.fName} onChange={V.onFName} style={css("padding:11px 18px;border-radius:999px;border:1.5px solid var(--color-neutral-300);background:var(--on-dark);font-size:14px;color:var(--color-text);")} />
    </label>
    <div style={css("display:flex;flex-direction:column;gap:8px;")}>
      <div style={css("font-size:13px;font-weight:700;")}>Type</div>
      <div style={css("display:flex;flex-wrap:wrap;gap:6px;")}>
        {V.typeChips.map((c, i_c) => (<Fragment key={i_c}>
          <button onClick={c.onClick} style={css(`padding:7px 14px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;border:1.5px solid ${c.bd};color:${c.fg};background:${c.bg};`)}>{c.label}</button>
        </Fragment>))}
      </div>
    </div>
    <div style={css("display:flex;flex-direction:column;gap:8px;")}>
      <div style={css("font-size:13px;font-weight:700;")}>Opens in portal</div>
      <div style={css("display:flex;flex-wrap:wrap;gap:6px;")}>
        {V.portalChips.map((c, i_c) => (<Fragment key={i_c}>
          <button onClick={c.onClick} style={css(`padding:7px 14px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;border:1.5px solid ${c.bd};color:${c.fg};background:${c.bg};`)}>{c.label}</button>
        </Fragment>))}
      </div>
    </div>
    <div style={css("display:flex;flex-direction:column;gap:8px;")}>
      <div style={css("font-size:13px;font-weight:700;")}>Colour</div>
      <div style={css("display:flex;flex-wrap:wrap;gap:8px;")}>
        {V.swatches.map((w, i_w) => (<Fragment key={i_w}>
          <button onClick={w.onClick} title={w.c} style={css(`width:34px;height:34px;border-radius:50%;cursor:pointer;background:${w.c};border:${w.ring};outline:2px solid var(--on-dark);outline-offset:-5px;`)}></button>
        </Fragment>))}
      </div>
    </div>
    <div style={css("display:flex;flex-direction:column;gap:8px;")}>
      <div style={css("display:flex;justify-content:space-between;gap:8px;")}><span style={css("font-size:13px;font-weight:700;")}>Ad accounts</span><span style={css("font-size:12px;color:var(--color-neutral-700);")}>{V.accCount}</span></div>
      {V.accRows.map((a, i_a) => (<Fragment key={i_a}>
        <button onClick={a.onClick} style={css("display:flex;align-items:center;gap:12px;text-align:left;width:100%;border:none;background:var(--color-bg);border-radius:16px;padding:10px 14px;cursor:pointer;color:var(--color-text);")}>
          <span style={css(`width:20px;height:20px;border-radius:6px;flex:none;display:flex;align-items:center;justify-content:center;color:var(--on-dark);font-size:13px;font-weight:700;background:${a.box};border:1.5px solid ${a.bd};`)}>{a.mark}</span>
          <span style={css("display:flex;flex-direction:column;")}>
            <span style={css("font-size:14px;font-weight:600;")}>{a.n}</span>
            <span style={css("font-size:11px;color:var(--color-accent-700);")}>{a.note}</span>
          </span>
        </button>
      </Fragment>))}
    </div>
    <div style={css("display:flex;flex-direction:column;gap:8px;")}>
      <div style={css("font-size:13px;font-weight:700;")}>Salespeople (from ERP)</div>
      <div style={css("display:flex;flex-wrap:wrap;gap:6px;")}>
        {V.staffList.map((p, i_p) => (<Fragment key={i_p}>
          <span style={css("padding:5px 12px;border-radius:999px;background:var(--color-accent-2-100);color:var(--color-accent-2-800);font-size:12px;font-weight:600;")}>{p}</span>
        </Fragment>))}
      </div>
    </div>
    {V.hasSetupErr ? (<><div style={css("font-size:12px;color:var(--bad);")}>{V.setupErr}</div></>) : null}
    <div style={css("display:flex;gap:10px;margin-top:auto;")}>
      <button onClick={V.addBranch} disabled={V.saving} style={css("flex:1;border:none;background:var(--color-accent);color:var(--on-dark);border-radius:999px;padding:12px 20px;font-size:14px;font-weight:700;cursor:pointer;")} className="rh6">Add to report</button>
      <button onClick={V.closeSetup} style={css("border:1.5px solid var(--color-neutral-300);background:transparent;color:var(--color-text);border-radius:999px;padding:12px 20px;font-size:14px;font-weight:600;cursor:pointer;")}>Later</button>
    </div>
  </aside>
</>) : null}
</div>
</>)
}
