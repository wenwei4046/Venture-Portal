// Where a deal's own page returns to (2026-10-09, the user's Claude Design
// handoff): "← Back to Overview" when it was opened from the Overview's
// instalments, "← Back to Calendar" from the repayment calendar (on the month
// the calendar showed), else its list. The link is a ReturnLink, so it steps
// back through the tab's history when that is where the reader came from —
// the page returns exactly as it was left.

export interface DealReturn {
  href: string
  label: string
}

export function dealReturn(list: DealReturn, sp: { from?: string; month?: string }): DealReturn {
  if (sp.from === 'overview') return { href: '/dashboard', label: 'Overview' }
  if (sp.from === 'calendar') {
    const month = /^\d{4}-\d{2}$/.test(sp.month ?? '') ? sp.month : null
    return { href: month ? `/repayment-schedule?month=${month}` : '/repayment-schedule', label: 'Calendar' }
  }
  return list
}

/** A deal's page as the repayment calendar opens it — the month only when the calendar's own URL named one, so Back matches it. */
export function fromCalendar(href: string, month?: string | null): string {
  const m = /^\d{4}-\d{2}$/.test(month ?? '') ? `&month=${month}` : ''
  return `${href}?from=calendar${m}`
}

// Settle all (2026-12-10 — the user, on the Repayment Schedule's By company: "这里可以做一个按钮我要clear still to
// settle 的 amount 吗？ interest principal自动分好"). The deal's row opens its own page with Still to settle's principal
// and interest in the address, and the page's Record repayment starts from them — the reader still checks them and
// records (Fund IN: a draft PV for approval, as ever). The split is the table's own P / I: interest first.
const SETTLE = /^\d+(\.\d{1,2})?$/

/** A deal's page opened to settle `principal` + `interest`, its Record repayment form in view. */
export function settleHref(href: string, side: 'collect' | 'pay', principal: number, interest: number): string {
  const q = `settle_p=${Math.max(0, principal).toFixed(2)}&settle_i=${Math.max(0, interest).toFixed(2)}`
  return `${href}${href.includes('?') ? '&' : '?'}${q}${side === 'collect' ? '#repayment-form' : '#repay_principal'}`
}

/** What a deal's page was opened to settle (`settle_p` / `settle_i`), or null. */
export function settleOf(sp: { settle_p?: string; settle_i?: string }): { principal: number; interest: number } | null {
  const p = sp.settle_p ?? ''
  const i = sp.settle_i ?? ''
  if (!SETTLE.test(p) || !SETTLE.test(i)) return null
  const out = { principal: Number(p), interest: Number(i) }
  return out.principal + out.interest > 0 ? out : null
}
