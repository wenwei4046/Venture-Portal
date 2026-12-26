'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Toggle } from '@/components/hrv/kit'
import { flash } from '@/components/hrv/toast'
import { payoutStepsOf, readPayoutSteps, typedPayoutSteps, type PayoutStepTyped } from '@/lib/commission/payout-steps'
import { saveSchemeRules } from '../../config-actions'
import type { SchemeRow } from '../config/types'
import PaymentTranches from './PaymentTranches'
import { SectionTop } from './SectionTop'
import s from './rules.module.css'
import { Select } from '@/components/hrv/select'

// Rules › Scheme rules (2026-10-10, the HR revamp): the components as
// switches in the prototype's order — seven since Open Bill went (2026-10-31), six since the margin's penalty and
// incentive became one (2026-11-27)
// — a dot on each one changed since the last save, and Save / Saved at the
// section's top. What a component needs besides its switch — Group
// incentive's three layer settings (the prototype's), and the ones this scheme
// also keeps: whether the override base counts KPI revenue, the deposit gate's
// % — opens under its row while it is on. Defaults: the default rate mode. The Revenue
// Team cost basis is not here (2026-10-11, the user: one number, one place) —
// Product List › Costing Setting is the only place it is set, and this Save
// never writes it.
// Payment tranches (2026-12-26) stand where a sub-department's orders come from The Conts ERP (IR, DC): one of the two lets a
// commission out, the tranches or the deposit gate, so switching one on switches the other off.

// The below-margin penalty and the monthly margin incentive are ONE switch (2026-11-27 — the user: "the penalty and
// incentive is trigger together, make it into same button"), as the month page's *Margin incentive & penalty* always
// was: on, a bill below its ladder is cut and a month every brand clears a tier pays; off, neither.
type SwitchKey = 'product' | 'kpi' | 'override' | 'margin' | 'group' | 'deposit' | 'tranches'

const SWITCHES: Array<{ k: SwitchKey; label: string; desc: string }> = [
  { k: 'product', label: 'Product revenue commission', desc: "the salesperson's rate × their commissionable revenue" },
  { k: 'kpi', label: 'KPI item allowance', desc: 'flat RM per unit; that item’s revenue leaves the commission base' },
  { k: 'override', label: 'Hierarchy override', desc: 'uplines earn on their group’s sales' },
  { k: 'margin', label: 'Margin incentive & penalty', desc: 'a bill below its ladder is cut, its uplines’ override too; every brand clearing a tier pays the month’s incentive' },
  { k: 'group', label: 'Group incentive package', desc: 'monthly fixed pay per qualifying direct group' },
  { k: 'deposit', label: 'Deposit gate', desc: '% of the order total before any of it pays' },
  { k: 'tranches', label: 'Payment tranches', desc: 'commission paid out in parts as the customer pays; off, all of it at the ERP’s first payment' },
]
/** What the user counted out: "我可以分为 1、2、3、4 这样子". A row left empty is not saved. */
const FOUR_TRANCHES: PayoutStepTyped[] = Array.from({ length: 4 }, () => ({ payment: '', pays: '' }))

interface Form {
  sw: Record<SwitchKey, boolean>
  groupDepth: string
  overrideDepth: string
  directLimit: string
  overrideKpi: boolean
  depositPct: string
  /** `YYYY-MM`: the first month the margin switch reaches — its bills cut, its incentive paid (2026-11-27); empty for every month. */
  penaltyFrom: string
  tranches: PayoutStepTyped[]
  rateMode: 'fixed' | 'variable'
}

const blank = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n))
const pct = (n: number | null) => (n === null ? '' : String(Math.round(n * 10000) / 100))

function formOf(scheme: SchemeRow): Form {
  const tranches = payoutStepsOf(scheme.payout_steps)
  return {
    sw: {
      product: scheme.enable_product_revenue,
      kpi: scheme.enable_kpi,
      override: scheme.enable_override,
      // One switch: on while either column is (a scheme saved before they were one keeps what it pays until saved).
      margin: scheme.enable_margin_penalty || scheme.enable_margin_incentive,
      group: scheme.enable_group_incentive ?? false,
      deposit: scheme.deposit_threshold_pct !== null,
      tranches: tranches !== null,
    },
    groupDepth: blank(scheme.group_sales_depth),
    overrideDepth: blank(scheme.override_depth),
    directLimit: blank(scheme.direct_line_limit),
    overrideKpi: scheme.override_includes_kpi,
    depositPct: pct(scheme.deposit_threshold_pct),
    penaltyFrom: scheme.margin_penalty_from ? scheme.margin_penalty_from.slice(0, 7) : '',
    tranches: typedPayoutSteps(tranches ?? []),
    rateMode: scheme.default_rate_mode,
  }
}

function toFormData(scheme: SchemeRow, f: Form, tranches: boolean): FormData {
  const fd = new FormData()
  fd.set('scheme_id', scheme.id)
  const on = (name: string, v: boolean) => {
    if (v) fd.set(name, 'on')
  }
  on('enable_product_revenue', f.sw.product)
  on('enable_kpi', f.sw.kpi)
  on('enable_override', f.sw.override)
  on('enable_margin', f.sw.margin)
  on('enable_group_incentive', f.sw.group)
  on('deposit_gate_on', f.sw.deposit)
  on('override_includes_kpi', f.overrideKpi)
  fd.set('group_sales_depth', f.groupDepth.trim())
  fd.set('override_depth', f.overrideDepth.trim())
  fd.set('direct_line_limit', f.directLimit.trim())
  fd.set('deposit_threshold_pct', f.depositPct.trim())
  // Only while the margin is on: switched off, what is stored stays for when it is on again.
  if (f.sw.margin) fd.set('margin_penalty_from', f.penaltyFrom.trim())
  if (tranches) fd.set('payout_steps', f.sw.tranches ? JSON.stringify(f.tranches) : '')
  fd.set('default_rate_mode', f.rateMode)
  return fd
}

export default function SchemePanel({ scheme, canManage, tranches = false }: { scheme: SchemeRow; canManage: boolean; /** Its orders come from The Conts ERP. */ tranches?: boolean }) {
  const router = useRouter()
  const saved = formOf(scheme)
  const savedKey = JSON.stringify(saved)
  const [f, setF] = useState<Form>(saved)
  const [error, setError] = useState('')
  const [pending, start] = useTransition()
  const dirty = JSON.stringify(f) !== savedKey
  // What was saved comes back as the new "saved" — the form follows it.
  const [seen, setSeen] = useState(savedKey)
  if (seen !== savedKey) {
    setSeen(savedKey)
    setF(saved)
  }

  function toggle(k: SwitchKey) {
    if (!canManage) return
    setF(prev => {
      const next = { ...prev, sw: { ...prev.sw, [k]: !prev.sw[k] } }
      // A package needs two sales layers, two override layers and three directs.
      if (k === 'group' && next.sw.group) {
        next.groupDepth = next.groupDepth || '2'
        next.overrideDepth = next.overrideDepth || '2'
        next.directLimit = next.directLimit || '3'
      }
      // Switched off again, its settings go back to what is saved: they are
      // out of sight now, and override layers bind a percentage scheme too.
      if (k === 'group' && !next.sw.group) {
        next.groupDepth = saved.groupDepth
        next.overrideDepth = saved.overrideDepth
        next.directLimit = saved.directLimit
      }
      // The margin's month, the same: out of sight while it is off, and never sent then.
      if (k === 'margin' && !next.sw.margin) next.penaltyFrom = saved.penaltyFrom
      // One of the two lets a commission out: switched on, it takes the other's place; switched off again, the other is as saved.
      if (k === 'tranches') {
        next.sw.deposit = !next.sw.tranches && saved.sw.deposit
        next.tranches = next.sw.tranches && saved.tranches.length === 0 ? FOUR_TRANCHES : saved.tranches
      }
      if (k === 'deposit' && tranches) {
        next.sw.tranches = !next.sw.deposit && saved.sw.tranches
        next.tranches = saved.tranches
      }
      return next
    })
    setError('')
  }

  function save() {
    if (!dirty || pending) return
    const read = tranches && f.sw.tranches ? readPayoutSteps(f.tranches) : null
    if (read && 'problem' in read) return setError(read.problem)
    setError('')
    start(async () => {
      const res = await saveSchemeRules(toFormData(scheme, f, tranches))
      if (!res.ok) {
        setError(res.reason)
        return
      }
      router.refresh()
      flash('Scheme rules saved — the tab list follows the switches')
    })
  }

  const param = (label: string, sub: string, input: React.ReactNode) => (
    <div className={s.param}>
      <div className={s.paramLabel}>{label}</div>
      {input}
      <div className={s.paramSub}>{sub}</div>
    </div>
  )
  const num = (value: string, set: (v: string) => void, aria: string, step = '1') => (
    <input
      className={s.paramValue}
      type="number"
      step={step}
      value={value}
      onChange={e => set(e.target.value)}
      disabled={!canManage}
      aria-label={aria}
    />
  )

  return (
    <>
      <SectionTop
        title="Scheme rules"
        action={
          canManage ? (
            <button type="button" className={s.save} data-dirty={dirty ? 'true' : 'false'} onClick={save} disabled={pending} aria-disabled={!dirty}>
              {pending ? 'Saving…' : dirty ? 'Save' : 'Saved'}
            </button>
          ) : null
        }
      />
      {error ? <p className={s.saveError} role="alert">{error}</p> : null}
      <div className={s.secLabel}>Components</div>
      <div className={s.box} style={{ marginBottom: 22 }}>
        {SWITCHES.filter(sw => sw.k !== 'tranches' || tranches).map(sw => {
          const on = f.sw[sw.k]
          return (
            <div className={s.swRow} key={sw.k}>
              <button
                type="button"
                className={s.swLine}
                onClick={() => toggle(sw.k)}
                disabled={!canManage}
                role="switch"
                aria-checked={on}
                aria-label={sw.label}
              >
                <Toggle on={on} shadow />
                <span className={s.swLabel} data-on={on ? 'true' : 'false'}>
                  {sw.label}
                  {on !== saved.sw[sw.k] ? <span className={s.dirtyDot} aria-label="changed" /> : null}
                </span>
                <span className={s.swDesc}>{sw.desc}</span>
              </button>
              {on && sw.k === 'group' ? (
                <div className={s.params}>
                  {param('Group sales layers', 'directs and their directs', num(f.groupDepth, v => setF(p => ({ ...p, groupDepth: v })), 'Group sales layers'))}
                  {param('Override layers', 'at most two layers', num(f.overrideDepth, v => setF(p => ({ ...p, overrideDepth: v })), 'Override layers'))}
                  {param('Direct-line limit', 'a fourth line with Full Spec', num(f.directLimit, v => setF(p => ({ ...p, directLimit: v })), 'Direct-line limit'))}
                </div>
              ) : null}
              {on && sw.k === 'override' ? (
                <div className={s.params}>
                  {param(
                    'Override base',
                    'KPI items’ revenue counts toward an upline’s override',
                    <button
                      type="button"
                      className={s.paramToggle}
                      disabled={!canManage}
                      role="switch"
                      aria-checked={f.overrideKpi}
                      aria-label="Override base includes KPI revenue"
                      onClick={() => setF(p => ({ ...p, overrideKpi: !p.overrideKpi }))}
                    >
                      <Toggle on={f.overrideKpi} shadow />
                      {f.overrideKpi ? 'Includes KPI revenue' : 'Leaves KPI revenue out'}
                    </button>,
                  )}
                </div>
              ) : null}
              {on && sw.k === 'margin' ? (
                // The month it starts (2026-11-27 — the user, of Fair's: "从十二月开始"): a bill of an earlier month
                // is paid in full and an earlier month pays no incentive; empty = every month.
                <div className={s.params}>
                  {param(
                    'Starts from',
                    f.penaltyFrom ? 'earlier months: no cut, no incentive' : 'every month',
                    <input
                      className={s.paramValue}
                      type="month"
                      value={f.penaltyFrom}
                      onChange={e => setF(p => ({ ...p, penaltyFrom: e.target.value }))}
                      disabled={!canManage}
                      aria-label="Margin starts from"
                    />,
                  )}
                </div>
              ) : null}
              {on && sw.k === 'deposit' ? (
                <div className={s.params}>
                  {param('Deposit needed', '% of the order total', num(f.depositPct, v => setF(p => ({ ...p, depositPct: v })), 'Deposit threshold percent', '0.01'))}
                </div>
              ) : null}
              {on && sw.k === 'tranches' ? <PaymentTranches rows={f.tranches} canManage={canManage} onChange={rows => setF(p => ({ ...p, tranches: rows }))} /> : null}
            </div>
          )
        })}
      </div>
      <div className={s.secLabel}>Defaults</div>
      <div className={s.box}>
        <div className={s.defRow}>
          <span className={s.defName}>Default rate mode</span>
          <span>
            <span className={s.modeWrap}>
              <Select
                plain
                className={s.modeSelect}
                value={f.rateMode}
                onChange={e => setF(p => ({ ...p, rateMode: e.target.value as Form['rateMode'] }))}
                disabled={!canManage}
                aria-label="Default rate mode"
              >
                <option value="variable">Scheme target — recomputed monthly</option>
                <option value="fixed">Manual — whatever rank they are moved to</option>
              </Select>
              <span className={s.modeCaret} aria-hidden="true">▾</span>
            </span>
          </span>
        </div>
      </div>
    </>
  )
}
