'use client'

// 2990 Sales (2026-12-13): what 2990's Home sold and what its customers pick, from its ERP orders. Takes only the orders
// and the days, so the Marketing View can show the same thing; the colours are the report's own variables.
import { useMemo, useState, type ReactNode } from 'react'
import { css } from './css'
import { int, pct, rm } from '@/lib/report/engine'
import { ERP_CATS, ERP_FROM, erpView, type ErpCat, type ErpSales, type Ranked, type Showroom } from '@/lib/report/erp-sales'

const CARD = 'background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:16px;min-width:0;'
const H2 = 'margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;'
const SELECT = 'padding:7px 34px 7px 14px;border-radius:999px;border:1.5px solid var(--color-neutral-300);background:var(--color-neutral-100);font-size:13px;font-weight:600;color:var(--color-text);cursor:pointer;max-width:100%;'
const TWO = 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,400px),1fr));gap:16px;'
const NOTE = 'font-size:12px;color:var(--color-neutral-700);'

const Head = ({ title, note, children }: { title: string; note?: string; children?: ReactNode }) => (
  <div style={css('display:flex;justify-content:space-between;align-items:center;gap:8px 12px;flex-wrap:wrap;min-height:34px;')}>
    <h2 style={css(H2)}>{title}</h2>
    {note ? <span style={css(NOTE)}>{note}</span> : null}
    {children}
  </div>
)

function Bars({ rows, empty, money }: { rows: { name: string; sub?: string; orders: number; amt: number; share: number }[]; empty: string; money?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => (money ? r.amt : r.orders)))
  if (!rows.length) return <div style={css('font-size:13px;color:var(--color-neutral-700);')}>{empty}</div>
  return (
    <div style={css('display:flex;flex-direction:column;gap:13px;')}>
      {rows.map((r) => (
        <div key={r.name + (r.sub ?? '')} title={r.name + ': ' + int(r.orders) + ' orders · ' + pct(r.share) + (r.amt ? ' · ' + rm(r.amt) : '')} style={css('display:flex;flex-direction:column;gap:5px;')}>
          <div style={css('display:flex;justify-content:space-between;gap:12px;font-size:13px;')}>
            <span style={css('font-weight:600;min-width:0;overflow-wrap:anywhere;')}>{r.name}{r.sub ? <span style={css('font-weight:400;color:var(--color-neutral-700);')}> · {r.sub}</span> : null}</span>
            <span style={css('font-variant-numeric:tabular-nums;white-space:nowrap;')}><b>{money ? rm(r.amt) : int(r.orders)}</b> · {money ? int(r.orders) + (r.orders === 1 ? ' order' : ' orders') : pct(r.share)}</span>
          </div>
          <div style={css('height:12px;border-radius:999px;background:var(--color-neutral-200);overflow:hidden;')}>
            <div style={css(`height:100%;border-radius:999px;width:${((money ? r.amt : r.orders) / max) * 100}%;background:var(--sun);transition:width .25s ease;`)}></div>
          </div>
        </div>
      ))}
    </div>
  )
}

const CHIP = 'display:flex;align-items:center;gap:8px;padding:7px 14px;border-radius:999px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;'

/** `main`: the page's own cards count these orders too, so they are not said twice. `rooms`: the showrooms it sold at, a chip each beside the fairs. `only`: one showroom's own page shows that one alone. */
export default function Sales2990({ data, from, to, rooms, only, main }: { data: ErpSales; from: string; to: string; rooms: Showroom[]; only?: Showroom; main?: boolean }) {
  const [picked, setPicked] = useState('all')
  const venue = only ? only.id : picked
  const [cat, setCat] = useState<ErpCat | 'all'>('all')
  const [by, setBy] = useState<'orders' | 'amt'>('orders')
  const [fig, setFig] = useState<'amt' | 'orders'>('amt')
  const v = useMemo(() => erpView(data, { from, to, venue, cat, rooms }), [data, from, to, venue, cat, rooms])
  const atFair = !only && venue !== 'all' && !rooms.some((r) => r.id === venue)
  const chips = [{ id: 'all', name: 'All', color: '' }, ...rooms, ...(v.fairs.length ? [{ id: 'fairs', name: 'Fairs', color: 'var(--color-neutral-500)' }] : [])]
  const products: Ranked[] = by === 'orders' ? v.products : v.products.slice().sort((a, b) => b.amt - a.amt)
  const delta = (x: number | null) => (x == null || data.missing > 0 ? { t: data.missing > 0 ? 'no comparison until all orders are in' : 'no earlier data', c: 'var(--color-neutral-700)' }
    : { t: (x >= 0 ? '▲ ' : '▼ ') + Math.abs(x * 100).toFixed(0) + '% vs previous ' + (v.days === 1 ? 'day' : v.days + ' days'), c: x >= 0 ? 'var(--good)' : 'var(--bad)' })
  const kpis = [
    { l: 'Total sales', v: rm(v.sales), d: delta(v.chg.sales), h: 'Every order’s total in the ERP, cancelled and draft orders left out' },
    { l: 'Orders', v: int(v.orders), d: delta(v.chg.orders), h: 'Sales orders dated in the period' },
    { l: 'AOV', v: rm(v.aov), d: delta(v.chg.aov), h: rm(v.sales) + ' ÷ ' + int(v.orders) + ' orders = ' + rm(v.aov) },
    { l: 'Delivery & services', v: rm(v.services), d: { t: 'inside total sales', c: 'var(--color-neutral-700)' }, h: 'Delivery, transport and disposal charged on the orders' },
  ]
  const max = Math.max(1, ...v.bars.map((b) => b[fig]))
  const every = Math.ceil(v.bars.length / 7) // seven dates and, above many thin bars, no figures: they would touch on a phone

  // A showroom's days whose orders have not come: say so, not a screen of zeros.
  const none = !!only && data.missing > 0 && from < ERP_FROM && v.orders === 0

  return (<>
    {only ? (
      <div style={css('display:flex;justify-content:space-between;align-items:baseline;gap:4px 12px;flex-wrap:wrap;margin-top:8px;')}>
        <h2 style={css(H2 + 'font-size:26px;')}>Sales from the ERP</h2>
        <span style={css(NOTE)}>{main ? 'The sales cards above count these orders.' : only.name + '’s own orders in the ERP. The sales cards above count them from 14 Dec 2026 on, and the Google Sheet’s before that day.'}</span>
      </div>
    ) : null}
    {none ? (
      <div style={css('background:var(--sun-100);border:1.5px solid var(--sun);border-radius:16px;padding:11px 16px;font-size:13px;')}>
        <b>No {only?.name} orders of these days are in from the ERP yet.</b> {int(data.missing)} earlier 2990 orders come in when the ERP sends them again.
      </div>
    ) : data.missing > 0 && from < ERP_FROM ? (
      <div style={css('background:var(--sun-100);border:1.5px solid var(--sun);border-radius:16px;padding:11px 16px;font-size:13px;')}>
        <b>{int(data.missing)} earlier orders are not in these figures yet.</b> They come in when the ERP sends them again.
      </div>
    ) : null}

    {only ? null : (
      <div data-print-hide="1" role="group" aria-label="Showroom" style={css('display:flex;flex-wrap:wrap;gap:8px;align-items:center;min-height:36px;')}>
        {chips.map((c) => {
          const on = c.id === venue || (c.id === 'fairs' && atFair)
          return (
            <button key={c.id} aria-pressed={on} onClick={() => setPicked(c.id)} style={css(CHIP + (on ? 'background:var(--color-accent-100);color:var(--color-accent-700);border:1.5px solid var(--color-accent);' : 'background:transparent;color:var(--color-text);border:1.5px solid var(--color-neutral-300);'))}>
              {c.color ? <span style={css(`width:8px;height:8px;border-radius:50%;background:${c.color};`)}></span> : null}{c.name}
            </button>
          )
        })}
        {atFair && v.fairs.length > 1 ? (
          <select aria-label="Fair" value={venue} onChange={(e) => setPicked(e.target.value)} style={css(SELECT)}>
            <option value="fairs">All fairs</option>
            {v.fairs.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        ) : null}
      </div>
    )}

    {none ? null : <>
    <section style={css('display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:12px;')}>
      {kpis.map((k) => (
        <div key={k.l} title={k.h} style={css('background:var(--color-neutral-100);border-radius:20px;padding:18px 18px 16px;display:flex;flex-direction:column;gap:8px;')}>
          <div style={css('font-size:12px;color:var(--color-neutral-700);font-weight:600;')}>{k.l}</div>
          <div style={css('font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:28px;line-height:1;font-variant-numeric:tabular-nums;white-space:nowrap;')}>{k.v}</div>
          <div style={css(`font-size:12px;font-weight:600;color:${k.d.c};`)}>{k.d.t}</div>
        </div>
      ))}
    </section>

    <section style={css(TWO)}>
      <div style={css(CARD)}>
        <Head title={(fig === 'amt' ? 'Sales' : 'Orders') + ' per ' + v.unit}>
          <select aria-label="Figure per period" value={fig} onChange={(e) => setFig(e.target.value as 'amt' | 'orders')} style={css(SELECT)}>
            <option value="amt">Sales</option><option value="orders">Orders</option>
          </select>
        </Head>
        <div style={css('display:flex;align-items:flex-end;gap:6px;height:200px;')}>
          {v.bars.map((b, i) => (
            <div key={i} title={b.title + ': ' + rm(b.amt) + ' · ' + int(b.orders) + ' orders'} style={css('flex:1;min-width:0;height:100%;display:flex;flex-direction:column;justify-content:flex-end;gap:4px;')}>
              <div style={css('font-size:11px;display:flex;justify-content:center;color:var(--color-neutral-700);font-variant-numeric:tabular-nums;white-space:nowrap;')}>{v.bars.length > 14 ? '' : fig === 'orders' ? int(b.orders) : b.amt ? (b.amt / 1000).toFixed(b.amt < 10000 ? 1 : 0) + 'k' : '0'}</div>
              <div style={css(`height:${Math.max(2, (b[fig] / max) * 88)}%;border-radius:10px 10px 4px 4px;background:var(--color-accent);transition:height .25s ease;`)}></div>
            </div>
          ))}
        </div>
        <div style={css('display:flex;gap:6px;')}>
          {v.bars.map((b, i) => <div key={i} style={css('flex:1;min-width:0;height:15px;display:flex;justify-content:center;font-size:10px;color:var(--color-neutral-600);white-space:nowrap;')}>{i % every ? '' : b.label}</div>)}
        </div>
      </div>
      <div style={css(CARD)}>
        <Head title="By category" note="sales of the products, without services" />
        <Bars money empty="No products sold in this period." rows={v.cats.map((c) => ({ ...c, share: v.orders ? c.orders / v.orders : 0 }))} />
      </div>
    </section>

    <section style={css(TWO)}>
      <div style={css(CARD)}>
        <Head title="Delivery & other fees" note="charged beside the products" />
        <Bars money rows={v.fees} empty="No fee charged in this period." />
      </div>
      <div style={css(CARD)}>
        <Head title="Upgrades" note={v.fabricAddon ? 'fabric add-on ' + rm(v.fabricAddon) : '% of orders'} />
        <Bars rows={v.upgrades} empty={data.missing > 0 ? 'None seen yet. Orders that arrived before 15 Dec show their upgrades once the ERP sends them again.' : 'No upgrade recorded in this period.'} />
        <span style={css(NOTE)}>Fabric and seat upgrades picked on the sofa. The ERP keeps their price inside the sofa’s, so it counts in Sofa sales.</span>
      </div>
    </section>

    <section style={css(CARD)}>
      <Head title="What customers buy most">
        <div data-print-hide="1" style={css('display:flex;gap:8px;flex-wrap:wrap;')}>
          <select aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value as ErpCat | 'all')} style={css(SELECT)}>
            <option value="all">All categories</option>
            {ERP_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select aria-label="Rank by" value={by} onChange={(e) => setBy(e.target.value as 'orders' | 'amt')} style={css(SELECT)}>
            <option value="orders">By orders</option><option value="amt">By sales</option>
          </select>
        </div>
      </Head>
      <Bars money={by === 'amt'} rows={products.map((p) => (cat === 'all' ? p : { ...p, sub: '' }))} empty="Nothing sold in this category in the period." />
      <span style={css(NOTE)}>% = share of all orders in the period. A sofa’s modules count as one sofa, a dining table with its chairs as one set. Free gifts are left out.</span>
    </section>

    <section style={css(TWO)}>
      <div style={css(CARD)}><Head title="Sofa layouts" note="% of sofas" /><Bars rows={v.layouts} empty="No sofas sold in this period." /></div>
      <div style={css(CARD)}><Head title="Sofa fabrics" note="% of sofas" /><Bars rows={v.fabrics} empty="No fabric recorded in this period." /></div>
      <div style={css(CARD)}><Head title="Seat size" note="% of sofas" /><Bars rows={v.seats} empty="No seat size recorded in this period." /></div>
      {v.sizes.length ? <div style={css(CARD)}><Head title="Mattress & bed sizes" note="% of mattresses and beds" /><Bars rows={v.sizes} empty="" /></div> : null}
      <div style={css(CARD)}><Head title="Bought together" note="in the same order" /><Bars rows={v.pairs} empty="No two products were bought together more than once." /></div>
      <div style={css(CARD)}><Head title="Where customers are" note="by state" /><Bars money rows={v.states} empty="No orders in this period." /></div>
      {venue === 'all' || venue === 'fairs' ? <div style={css(CARD)}><Head title="Where it was sold" /><Bars money rows={v.venueRows} empty="No orders in this period." /></div> : null}
      {v.staff.length ? <div style={css(CARD)}><Head title="Salespeople" /><Bars money rows={v.staff} empty="" /></div> : null}
    </section>
    </>}
  </>)
}
