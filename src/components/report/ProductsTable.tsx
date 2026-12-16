'use client'

import { Fragment } from 'react'
import { css } from './css'

interface Row { name: string; n: string; won: string; cv: string; rev: string }

/**
 * A showroom's Products. `hold`: the rows of All products where the table can be narrowed to one kind — drawn unseen behind
 * it, so the card keeps its height and the page does not jump when a kind is picked.
 */
export default function ProductsTable({ rows, hold }: { rows: Row[]; hold: Row[] }) {
  return (
    <div style={css("display:grid;overflow-x:auto;")}>
      {hold.length ? <div aria-hidden="true" style={css("grid-area:1/1;visibility:hidden;")}><Table rows={hold} /></div> : null}
      <div style={css("grid-area:1/1;")}><Table rows={rows} /></div>
    </div>
  )
}

function Table({ rows }: { rows: Row[] }) {
  return (
    <table style={css("width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums;min-width:420px;")}>
      <thead><tr style={css("font-size:11px;color:var(--color-neutral-700);text-align:right;text-transform:uppercase;letter-spacing:.06em;")}>
        <th style={css("text-align:left;padding:8px 8px 10px 0;font-weight:600;")}>Product</th><th style={css("padding:8px;font-weight:600;")}>Inquiry</th><th style={css("padding:8px;font-weight:600;")}>Orders</th><th style={css("padding:8px;font-weight:600;")}>Conv.</th><th style={css("padding:8px 0 10px 8px;font-weight:600;")}>Sales</th>
      </tr></thead>
      <tbody>
        {rows.map((r, i_r) => (<Fragment key={i_r}>
          <tr style={css("text-align:right;border-top:1px solid rgba(32,30,29,.08);")}>
            <td style={css("text-align:left;padding:11px 8px 11px 0;font-weight:600;overflow-wrap:anywhere;")}>{r.name}</td>
            <td style={css("padding:11px 8px;")}>{r.n}</td><td style={css("padding:11px 8px;")}>{r.won}</td><td style={css("padding:11px 8px;")}>{r.cv}</td><td style={css("padding:11px 0 11px 8px;font-weight:700;white-space:nowrap;")}>{r.rev}</td>
          </tr>
        </Fragment>))}
      </tbody>
    </table>
  )
}
