'use client'

import { useState, useTransition } from 'react'
import type { User } from '@/types'
import { setViewAs } from '@/components/layout/view-as-actions'
import ViewAsPersonPicker from '@/components/layout/ViewAsPersonPicker'
import { MARKETING_NAME } from '@/lib/company'
import { changeViews } from '@/lib/marketing/change-view'
import { SWITCH_VIEWS } from '@/lib/view-switch'
import { useDrop, type DropItem } from '../frame/Drop'
import { Icon } from '../frame/icons'
import f from '../frame/frame.module.css'

// The view's name over the menu is what changes it (note 01): every view of the portal and View as a person for an account
// that may switch (lib/view-switch.ts), the CRM for a Marketing login it was opened to (lib/marketing/change-view.ts).
// For anybody else it is a name. *Venture Marketing* since 27 Dec 2026 (the user, of *HOUZS Marketing*: "this change to venture
// marketing"), and every view beside it in the list goes by the same first word.

const called = (view: string) => `Venture ${view}`
const NAME = MARKETING_NAME

export default function MktViewName({ user }: { user: User }) {
  const { choose } = useDrop()
  const [picking, setPicking] = useState(false)
  // A transition, not useBusy: the answer is the next view's page. Until it is there this one stands, with what is typed on it.
  const [pending, start] = useTransition()

  const open = (v: string) => {
    if (v === 'person') return setPicking(true)
    if (v === 'marketing' && !user.viewingAs) return
    const to = new FormData()
    to.set('role', v)
    start(async () => { await setViewAs(to) })
  }
  const other = user.canSwitchView ? [] : changeViews(user)
  const items: DropItem[] = user.canSwitchView
    ? SWITCH_VIEWS.map(v =>
        v.value === 'person'
          ? { v: v.value, name: 'View as a person', icon: 'user' as const, gap: true }
          : { v: v.value, name: called(v.short.replace(/ (team|View)$/, '')) })
    : other.map(v => (v.key === 'marketing' ? { v: v.key, name: NAME } : { v: v.key, name: called(v.label), do: () => window.location.assign(v.href) }))

  if (items.length < 2) return <span className={f.choice}><span>{NAME}</span></span>
  return (
    <>
      <button
        type="button"
        className={f.choice}
        title="Change view"
        aria-haspopup="listbox"
        disabled={pending}
        onClick={e => choose(e, { label: 'Change view', now: user.viewingAs ? '' : 'marketing', items, pick: open })}
      >
        <span>{NAME}</span>
        <Icon name="pick" />
      </button>
      {user.canSwitchView ? <ViewAsPersonPicker open={picking} onClose={() => setPicking(false)} /> : null}
    </>
  )
}
