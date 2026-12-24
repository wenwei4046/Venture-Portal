'use client'

// 2990's products (2026-12-24, Loo: "retail price … total units sold per product … product story"): what each costs, how
// many were sold in the period and what Marketing wrote about it. A row opens on its sizes, sofa sets and story.
import { Fragment, useMemo, useState } from 'react'
import { css } from './css'
import { int, rm } from '@/lib/report/engine'
import { ERP_CATS, type ErpCat, type ErpOrder, type Showroom } from '@/lib/report/erp-sales'
import { productRows, type ProductRow, type Retail2990, type RetailStory } from '@/lib/report/retail'
import type { StoryMedia } from '@/lib/pos-sync/stories'

const CARD = 'background:var(--color-neutral-100);border-radius:28px;padding:24px;display:flex;flex-direction:column;gap:16px;min-width:0;'
const FIELD = 'padding:7px 14px;border-radius:999px;border:1.5px solid var(--color-neutral-300);background:var(--color-neutral-100);font-size:13px;font-weight:600;color:var(--color-text);max-width:100%;'
const NOTE = 'font-size:12px;color:var(--color-neutral-700);'
const TH = 'padding:8px;font-size:12px;font-weight:600;color:var(--color-neutral-700);text-align:right;white-space:nowrap;'
const TD = 'padding:11px 8px;font-size:13px;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap;border-top:1px solid var(--color-neutral-200);'
const LINE = 'display:flex;justify-content:space-between;gap:12px;font-size:13px;font-variant-numeric:tabular-nums;'
const SUB = 'font-size:12px;font-weight:700;'
const FIRST = 15

/** An amount that never breaks between RM and its figure. */
const rmx = (n: number) => rm(n).replace(' ', '\u00a0')
const priceText = (r: ProductRow) => (r.from == null ? '—' : r.to === r.from ? rmx(r.from) : rmx(r.from) + ' – ' + rmx(r.to ?? r.from))
const each = (p: { at: string; rm: number }[]) => {
  if (!p.length) return 'no price'
  return p.every((x) => x.rm === p[0].rm) ? rmx(p[0].rm) : p.map((x) => x.at + '″\u00a0' + rmx(x.rm)).join(' · ')
}

function Media({ m, base, alt }: { m: StoryMedia | null; base: string | null; alt: string }) {
  if (!m || !base) return null
  const src = base + '/' + m.key.replace(/^product-stories\//, '')
  const style = css('width:100%;max-width:320px;border-radius:16px;display:block;')
  // eslint-disable-next-line @next/next/no-img-element -- the POS serves its own files
  return m.kind === 'video' ? <video src={src} controls preload="none" aria-label={alt} style={style} /> : <img src={src} alt={alt} loading="lazy" style={style} />
}

function Story({ s }: { s: RetailStory }) {
  return (
    <div style={css('display:flex;flex-direction:column;gap:14px;min-width:0;')}>
      <span style={css(SUB)}>Story{s.series ? ' · Series ' + s.series : ''}{s.price ? ' · ' + rm(s.price) : ''}</span>
      {s.content.items.length ? s.content.items.map((x, i) => (
        <div key={i} style={css('display:flex;flex-direction:column;gap:6px;font-size:13px;line-height:1.55;white-space:pre-line;')}>
          <b>{x.h || x.name}</b>
          <Media m={x.m} base={s.media} alt={s.name + ': ' + x.name} />
          <span>{x.t}</span>
          {x.f ? <span style={css('color:var(--color-neutral-700);')}>{x.f}</span> : null}
        </div>
      )) : <span style={css(NOTE)}>Nothing written yet.</span>}
      {s.content.homes.map((h, i) => (
        <div key={'h' + i} style={css('display:flex;flex-direction:column;gap:6px;font-size:13px;')}>
          <Media m={h.photo} base={s.media} alt={'A customer’s home' + (h.area ? ', ' + h.area : '')} />
          {h.say ? <span>“{h.say}”</span> : null}{h.area ? <span style={css(NOTE)}>{h.area}</span> : null}
        </div>
      ))}
    </div>
  )
}

function Detail({ r }: { r: ProductRow }) {
  const skus = r.skus.filter((s) => s.on || s.units > 0)
  return (
    <div style={css('display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:20px;padding:6px 8px 20px;white-space:normal;text-align:left;')}>
      <span className="md:hidden" style={css('font-size:13px;')}>{int(r.orders)} order{r.orders === 1 ? '' : 's'} · {rm(r.amt)}</span>
      {r.combos.length ? (
        <div style={css('display:flex;flex-direction:column;gap:7px;')}>
          <span style={css(SUB)}>Sofa sets, by seat height</span>
          {r.combos.map((c, i) => <div key={i} style={css(LINE)}><span>{c.label}</span><span style={css('text-align:right;')}>{each(c.prices)}</span></div>)}
        </div>
      ) : null}
      {skus.length ? (
        <div style={css('display:flex;flex-direction:column;gap:7px;')}>
          <span style={css(SUB)}>{r.cat === 'Sofa' ? 'Modules' : 'Sizes'}</span>
          {skus.map((s) => (
            <div key={s.code} style={css(LINE)}>
              <span>{s.label}{s.on ? '' : ' (off sale)'}{s.units ? <span style={css('color:var(--color-neutral-700);')}> · {int(s.units)} sold</span> : null}</span>
              <span style={css('text-align:right;')}>{each(s.prices)}</span>
            </div>
          ))}
        </div>
      ) : null}
      {r.story ? <Story s={r.story} /> : null}
    </div>
  )
}

export default function Products2990({ shop, orders, from, to, venue, rooms }: { shop: Retail2990 | null; orders: ErpOrder[]; from: string; to: string; venue: string; rooms: Showroom[] }) {
  const [cat, setCat] = useState<ErpCat | 'all'>('all')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const rows = useMemo(() => productRows(shop, orders, { from, to, venue, rooms }), [shop, orders, from, to, venue, rooms])
  const hit = rows.filter((r) => (cat === 'all' || r.cat === cat) && r.name.toLowerCase().includes(q.trim().toLowerCase()))
  const shown = all ? hit : hit.slice(0, FIRST)
  const priced = !!shop?.pricesAt
  const extras = [
    ...(shop?.addons?.fabric ?? []).map((f) => ({ l: 'Fabric ' + (f.tier ?? '').replace('PRICE_', 'price ') + ' · ' + (f.on ?? '') + (f.ref ? ' ' + f.ref : ''), p: f.price })),
    ...(shop?.addons?.extras ?? []).map((e) => ({ l: (e.label ?? '') + (e.when ? ' · ' + e.when : ''), p: e.price })),
  ]

  return (
    <section style={css(CARD)}>
      <div style={css('display:flex;justify-content:space-between;align-items:center;gap:8px 12px;flex-wrap:wrap;min-height:34px;')}>
        <h2 style={css('margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:22px;')}>Products</h2>
        <div data-print-hide="1" style={css('display:flex;gap:8px;flex-wrap:wrap;')}>
          <input aria-label="Find a product" placeholder="Find a product" value={q} onChange={(e) => setQ(e.target.value)} style={css(FIELD)} />
          <select aria-label="Product category" value={cat} onChange={(e) => setCat(e.target.value as ErpCat | 'all')} style={css(FIELD + 'padding-right:34px;cursor:pointer;')}>
            <option value="all">All categories</option>
            {ERP_CATS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>
      {hit.length ? (
        <div style={css('overflow-x:auto;')}>
          <table style={css('width:100%;border-collapse:collapse;')}>
            <thead><tr>
              <th style={css(TH + 'text-align:left;')}>Product</th><th style={css(TH)}>Retail price</th><th style={css(TH)}>Units sold</th><th className="max-md:hidden" style={css(TH)}>Orders</th><th className="max-md:hidden" style={css(TH)}>Sales</th>
            </tr></thead>
            <tbody>
              {shown.map((r) => (
                <Fragment key={r.key}>
                  <tr>
                    <td style={css(TD + 'text-align:left;white-space:normal;min-width:110px;')}>
                      <button type="button" aria-expanded={open === r.key} onClick={() => setOpen(open === r.key ? null : r.key)} style={css('background:none;border:0;padding:0;font:inherit;color:inherit;text-align:left;cursor:pointer;')}>
                        <b>{open === r.key ? '▾ ' : '▸ '}{r.name}</b> <span style={css('color:var(--color-neutral-700);')}>{r.cat}{r.story ? ' · story' : ''}{priced && !r.on ? ' · off sale' : ''}</span>
                      </button>
                    </td>
                    <td style={css(TD + 'white-space:normal;')}>{priceText(r)}</td><td style={css(TD)}><b>{int(r.units)}</b></td><td className="max-md:hidden" style={css(TD)}>{int(r.orders)}</td><td className="max-md:hidden" style={css(TD)}>{rm(r.amt)}</td>
                  </tr>
                  {open === r.key ? <tr><td colSpan={5} style={css('padding:0;')}><Detail r={r} /></td></tr> : null}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div style={css('font-size:13px;color:var(--color-neutral-700);')}>No product found.</div>}
      {hit.length > FIRST ? <button type="button" data-print-hide="1" onClick={() => setAll(!all)} style={css(FIELD + 'align-self:flex-start;cursor:pointer;')}>{all ? 'Show fewer' : 'Show all ' + int(hit.length)}</button> : null}
      {extras.length ? (
        <details style={css('font-size:13px;')}>
          <summary style={css('cursor:pointer;font-weight:600;')}>Add-on prices</summary>
          <div style={css('display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:7px 24px;padding-top:12px;')}>
            {extras.map((e, i) => <div key={i} style={css(LINE)}><span>{e.l}</span><span>+{rm(e.p)}</span></div>)}
          </div>
        </details>
      ) : null}
      <span style={css(NOTE)}>
        {priced ? 'Retail prices from the ERP; a sofa’s range is its sets, before fabric and other add-ons. ' : 'Retail prices have not arrived from the ERP yet. '}
        A sofa counts as one, whatever its modules. Free gifts are left out.
      </span>
    </section>
  )
}
