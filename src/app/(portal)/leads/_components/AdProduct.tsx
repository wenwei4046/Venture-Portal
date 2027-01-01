'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { LeadIcon } from '@/components/layout/lead-icons'
import { adProducts, setAdProducts, type AdPick } from '@/lib/leads/ad-actions'
import { AD_KINDS, adLabel, type AdKind, type LeadAd } from '@/lib/leads/ads'
import { shortDay } from '@/lib/leads/team'
import s from './settings.module.css'

/**
 * Settings › Ads › What it sells (2027-01-02, PR 6 of the AI Agent's plan): somebody looks at the ad and says what it is about — all of one kind, or
 * the products by name — and the AI then does not ask a customer who came from it whether they want a sofa or a mattress. Nothing is guessed: an ad
 * nobody confirmed says nothing. The brand's products are read when the box is opened.
 */
export default function AdProduct({ ad, canManage }: { ad: LeadAd; canManage: boolean }) {
  const router = useRouter(), brandId = ad.brandIds[0] ?? ''
  const said = ad.about ?? null
  const [kind, setKind] = useState<AdKind | null>(said?.kind ?? null)
  const [picked, setPicked] = useState(said?.products ?? [])
  const [q, setQ] = useState('')
  const [all, setAll] = useState<AdPick[] | null>(null)
  const [error, setError] = useState('')
  const [busy, start] = useTransition()
  const same = said?.kind === kind && JSON.stringify(said?.products ?? []) === JSON.stringify(picked)
  const read = () => { if (!all && !busy) start(async () => { const r = await adProducts(brandId); if (r.ok) setAll(r.data); else setError(r.reason) }) }
  const keep = (about: { kind: AdKind; products: typeof picked } | null) => start(async () => {
    setError('')
    const r = await setAdProducts(ad.adId, brandId, about && { ...about, name: adLabel({ adName: ad.name, sourceAd: ad.headline, adId: ad.adId }) })
    if (!r.ok) { setError(r.reason); return }
    if (!about) { setKind(null); setPicked([]) }
    router.refresh()
  })
  const ql = q.trim().toLowerCase()
  const found = ql && all ? all.filter(p => p.kind === kind && !picked.some(x => x.key === p.key) && `${p.name} ${p.code ?? ''}`.toLowerCase().includes(ql)).slice(0, 6) : []
  return (
    <div className={s.sect}>
      <div className={s.sectHead}>
        <span className={s.sectKicker}>WHAT IT SELLS</span>
        {ad.postUrl ? <a className={s.link} href={ad.postUrl} target="_blank" rel="noopener noreferrer">View the ad<LeadIcon name="arrow-up-right" size={12} /></a> : null}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- Meta's own picture of the ad, at Meta's address, gone once that runs out */}
      {ad.picture ? <img className={s.adPic} src={ad.picture} alt="" onError={e => { e.currentTarget.hidden = true }} /> : null}
      <div className={s.chips} role="group" aria-label="What it sells">
        {AD_KINDS.map(([k, name]) => (
          <button key={k} type="button" className={s.chip} aria-pressed={kind === k} disabled={!canManage || busy} onClick={() => { if (k === kind) return; setKind(k); setPicked([]) }}>{name}</button>
        ))}
      </div>
      {kind ? (
        <div className={s.adPick}>
          {picked.map(p => (
            <span key={p.key} className={s.adTag}>{p.name}{canManage ? <button type="button" title="Take off" aria-label={`Take ${p.name} off`} onClick={() => setPicked(l => l.filter(x => x.key !== p.key))}><LeadIcon name="x" size={12} /></button> : null}</span>
          ))}
          {canManage ? <input value={q} placeholder={picked.length ? 'Another product' : 'Which one? Empty for all of them'} aria-label="Which product" onFocus={read} onChange={e => setQ(e.target.value)} /> : picked.length ? null : <span className={s.adAll}>All of them</span>}
          {ql ? (
            <div className={s.adFound} role="listbox" aria-label="Products">
              {found.map(p => <button key={p.key} type="button" role="option" aria-selected={false} onClick={() => { setPicked(l => [...l, { key: p.key, name: p.name }]); setQ('') }}>{p.name}{p.code && p.code !== p.name ? <span>{p.code}</span> : null}{p.on ? null : <span>No longer sold</span>}</button>)}
              {!found.length ? <span>{all ? 'No product by that name' : busy ? 'Reading the products…' : 'The products could not be read'}</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}
      {error ? <span className={s.error} role="alert">{error}</span> : null}
      {canManage && (!same || (kind && !said)) ? <button type="button" className={s.adOk} disabled={!kind || busy} onClick={() => kind && keep({ kind, products: picked })}><LeadIcon name="check" size={14} />Confirm</button> : null}
      {said && same ? <span className={s.adBy}>Confirmed by {said.by || 'somebody'}, {shortDay(said.at.slice(0, 10))}{canManage ? <button type="button" disabled={busy} onClick={() => keep(null)}>Take off</button> : null}</span> : null}
    </div>
  )
}
