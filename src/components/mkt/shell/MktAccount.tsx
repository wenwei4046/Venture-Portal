'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import { Face } from '../frame/Drop'
import { Icon, type IconName } from '../frame/icons'
import { Pop } from '../frame/Layer'
import f from '../frame/frame.module.css'
import s from './shell.module.css'

// The account, over the person's name (note 01): who is signed in, then what is their own. Today's punch and the memos
// stand here since the bar has one bell only; a login no People record names has neither, nor a password of its own.

export type MktAccountWindow = 'password' | 'email' | 'signout'

export interface MktAccountProps {
  name: string
  role: string
  face: { letter: string; hue: number }
  /** A login a People record names (its password, email and documents are its own). */
  personal: boolean
  /** Me: what today says ("Not in yet · Clock in"). */
  today: string | null
  onToday: () => void
  /** How many memos are new or waiting; null for a login that gets none. */
  memos: number | null
  onMemos: () => void
  /** The little ones of the person; null for somebody who has none. */
  buddies: readonly BuddyKind[] | null
  onBuddies: () => void
  onWindow: (w: MktAccountWindow) => void
  onClose: () => void
}

export default function MktAccount(p: MktAccountProps) {
  const row = (icon: IconName, name: string, run: () => void, more?: ReactNode, apart = false) => (
    <button
      type="button"
      role="menuitem"
      data-opt=""
      className={`${f.opt} ${s.opt}${apart ? ` ${f.optGap}` : ''}`}
      onClick={() => {
        p.onClose()
        run()
      }}
    >
      <Icon name={icon} />
      <span>{name}</span>
      {more}
    </button>
  )
  const page = (icon: IconName, name: string, href: string) => (
    <Link href={href} prefetch={false} role="menuitem" data-opt="" className={`${f.opt} ${s.opt}`} onClick={p.onClose}>
      <Icon name={icon} />
      <span>{name}</span>
    </Link>
  )
  return (
    <Pop label="Account" role="menu" className={s.me} onClose={p.onClose}>
      <div className={s.who}>
        <Face {...p.face} />
        <span>
          <b>{p.name}</b>
          <small>{p.role}</small>
        </span>
      </div>
      <div className={f.opts}>
        {p.today ? row('clock', p.today, p.onToday) : null}
        {p.memos === null ? null : row('note', 'Memos', p.onMemos, p.memos ? <small>{p.memos} new</small> : null)}
        {p.personal ? (
          <>
            {row('key', 'Change password', () => p.onWindow('password'))}
            {row('mail', 'Change email', () => p.onWindow('email'))}
            {page('file', 'My documents', '/admin/documents')}
          </>
        ) : null}
        {p.buddies
          ? row('paw', 'Working Buddy', p.onBuddies, (
              <i className={s.pets} aria-hidden="true">
                {p.buddies.map(k => <img key={k} src={`/buddies/${k}.webp`} alt="" width={30} height={30} />)}
              </i>
            ))
          : null}
        {page('help', 'IT support', '/it-support')}
        {row('out', 'Sign out', () => p.onWindow('signout'), null, true)}
      </div>
    </Pop>
  )
}
