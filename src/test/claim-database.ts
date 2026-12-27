import type { PaymentRequest, SavePayload } from '@/lib/payment-requests/model'
import { claimId, sampleClaimPage } from './mkt-sample-claims'

// payment_request_save, _cancel and _approve as far as Marketing's Claim page asks them, for its tests: what
// tests/member-sql/validate-marketing-claim.mjs holds the real ones to. Another computer is a second caller of the same one.

type Saved = { ok: true; data: PaymentRequest; already?: true } | { ok: false; reason: string; stale?: true }
const CLOSED = 'This request is with Finance — it can no longer be changed. Cancel it to send another.'

export function claimDatabase(first: readonly PaymentRequest[] = [], me = 'Rachel') {
  const rows = new Map(first.map(r => [r.id, r]))
  const like = sampleClaimPage(me).rows.find(r => r.mine) as PaymentRequest
  let [tick, no, lost] = [0, 20, false]
  const stamp = () => `2026-12-24T18:00:${String(++tick).padStart(2, '0')}.000001+00:00`
  const file = (r: PaymentRequest) => { rows.set(r.id, r); return r }

  /** What a save does; `lose()` before it: it is done, and its answer never comes. */
  const save = async (id: string | null, p: SavePayload, submit: boolean): Promise<Saved> => {
    const key = id ?? p.id ?? crypto.randomUUID()
    const was = rows.get(key)
    const answer = (a: Saved) => {
      if (!lost) return a
      lost = false
      throw new TypeError('Failed to fetch')
    }
    if (was && was.status !== 'draft' && was.status !== 'rejected') return answer(p.id ? { ok: true, data: was, already: true } : { ok: false, reason: CLOSED })
    if (was && p.seen && p.seen !== was.updatedAt) return answer({ ok: false, reason: 'It was changed somewhere else since you opened it.', stale: true })
    if ([...rows.values()].some(r => r.id !== key && r.files.some(f => p.files.some(x => x.path === f.path)))) return answer({ ok: false, reason: 'That file is on a request already — add it again.' })
    const has = (was?.files ?? []).filter(f => (p.filesAll ? p.files.some(x => x.path === f.path) : !p.removeFiles.includes(f.id)))
    const files = [...has, ...p.files.filter(x => !has.some(f => f.path === x.path)).map(x => ({ id: `filed ${x.path}`, kind: 'receipt' as const, name: x.name, contentType: x.contentType, size: x.size, path: x.path }))]
    if (submit && !files.length) return answer({ ok: false, reason: 'Add the receipts or invoices.' })
    const a = p.attach
    const claim = p.kind === 'claim'
    return answer({ ok: true, data: file({
      ...like, id: key, kind: p.kind, mine: true, status: submit ? 'with_finance' : was?.status === 'rejected' ? 'rejected' : 'draft', requestNo: was?.requestNo ?? (submit ? `PRQ-2612-00${no++}` : null), files,
      createdAt: '2026-12-24T18:00:00+08:00', updatedAt: stamp(), submittedAt: submit ? '2026-12-24T18:00:00+08:00' : null,
      description: p.items.map(i => i.description).filter(Boolean).join(' · '), total: p.items.reduce((t, i) => t + Number(i.amount || 0), 0), items: p.items.map((x, i) => ({ id: `i${i}`, description: x.description, amount: Number(x.amount || 0) })),
      payToSalary: claim && p.payTo?.salary !== false, payeeName: claim ? p.payTo?.name ?? like.requesterName : p.supplier!.name || null, payeeStaffId: claim && !p.payTo?.name ? p.payTo?.staffId ?? like.requesterStaffId ?? null : null,
      payeeBank: claim ? (p.payTo && p.payTo.salary === false ? p.payTo.bank : 'Maybank') : p.supplier!.bank || null, payeeAccount: claim ? (p.payTo && p.payTo.salary === false ? p.payTo.accountNo : '514012344821') : p.supplier!.accountNo || null,
      byHeadcount: p.byHeadcount === true, reviewers: null, unattached: a?.kind === 'none',
      attached: a && a.kind !== 'none' ? { ...like.attached!, kind: a.kind, id: a.id, name: a.id === was?.attached?.id ? was.attached.name : 'Mid Valley fair' } : null,
      shares: p.shares.map((s, i) => ({ id: `s${i}`, party: s.party, departmentId: s.departmentId ?? null, departmentName: s.departmentId ? 'Interior Design' : null, companyId: s.companyId ?? null, companyName: s.companyId ? 'Carres' : null,
        amount: Number(s.amount || 0), percent: s.percent ? Number(s.percent) : null, heads: null, venture: false, pool: null, billBack: null, invoiceId: null, invoiceNo: null, invoiceStatus: null }) as unknown as PaymentRequest['shares'][number]),
    }) })
  }
  const become = (id: string, patch: Partial<PaymentRequest>) => file({ ...(rows.get(id) as PaymentRequest), ...patch, updatedAt: stamp() })
  return {
    rows, save, become,
    lose: () => { lost = true },
    /** discardDraft: a draft alone. */
    discard: async (id: string): Promise<Saved> => {
      const r = rows.get(id)
      if (!r) return { ok: false, reason: 'The draft could not be read. Please try again.' }
      return { ok: true, data: r.status === 'draft' ? become(id, { status: 'cancelled' }) : r }
    },
    all: () => [...rows.values()],
  }
}
export { claimId }
