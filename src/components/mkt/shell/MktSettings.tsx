'use client'

import type { CSSProperties, ReactNode } from 'react'
import type { BuddyKind } from '@/lib/marketing/buddy/rules'
import { LOOK_FONTS, LOOK_SIZES, LOOK_ZOOM, lookWords, type Look, type LookSize } from '@/lib/marketing/look'
import { BuddyChoices } from '../buddy/BuddySettings'
import { lookFamily } from '../fonts'
import { Icon } from '../frame/icons'
import { MvWindow } from '../frame/Layer'
import f from '../frame/frame.module.css'
import s from './shell.module.css'

// Settings (note 01): one window, two tabs — the Working Buddies, for whoever has them, and Appearance: the text size, the
// face and the density, each shown on a sample and drawn on the page as it is chosen.

export type SettingsTab = { on: 'look' } | { on: 'buddy'; at: 'who' | BuddyKind }

const SIZES = Object.keys(LOOK_SIZES) as readonly LookSize[]

function Seg({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  return <div className={`${f.seg} ${f.words} ${className}`} role="group" aria-label={label}>{children}</div>
}
const Choice = ({ on, pick, children }: { on: boolean; pick: () => void; children: ReactNode }) => (
  <button type="button" aria-pressed={on} onClick={pick}>{children}</button>
)

export default function MktSettings({ tab, onTab, buddies, look, sizes = SIZES, onLook, onClose }: {
  tab: SettingsTab
  onTab: (tab: SettingsTab) => void
  /** Whether the viewer has buddies to choose. */
  buddies: boolean
  look: Look
  /** The text sizes there are to choose. */
  sizes?: readonly LookSize[]
  onLook: (look: Look) => void
  onClose: () => void
}) {
  return (
    <MvWindow label="Settings" onClose={onClose}>
      <header className={s.setHead}>
        <h2>Settings</h2>
        {buddies ? (
          <Seg label="Settings" className={s.setTabs}>
            <Choice on={tab.on === 'buddy'} pick={() => onTab({ on: 'buddy', at: 'who' })}>Working Buddy</Choice>
            <Choice on={tab.on === 'look'} pick={() => onTab({ on: 'look' })}>Appearance</Choice>
          </Seg>
        ) : null}
        <button type="button" className={f.round} title="Close" aria-label="Close" onClick={onClose}><Icon name="x" /></button>
      </header>
      <div className={s.setBody}>
        {tab.on === 'buddy' && buddies ? (
          <div className={`bd-skin ${s.setPage}`}><BuddyChoices at={tab.at} /></div>
        ) : (
          <div className={s.setPage}>
            <div className={s.sample} style={{ fontFamily: lookFamily(look.font), '--mv-zoom': LOOK_ZOOM[look.size] } as CSSProperties}>
              <b>Marketing</b>
              <span>{lookWords(look)}</span>
            </div>
            <div className={s.lines}>
              <div className={s.line}>
                <span>Text size</span>
                <Seg label="Text size">{sizes.map(k => <Choice key={k} on={look.size === k} pick={() => onLook({ ...look, size: k })}>{k}</Choice>)}</Seg>
              </div>
              <div className={s.line}>
                <span>Font</span>
                <Seg label="Font">{LOOK_FONTS.map(k => <Choice key={k} on={look.font === k} pick={() => onLook({ ...look, font: k })}>{k.replace('IBM ', '')}</Choice>)}</Seg>
              </div>
              <div className={s.line}>
                <span>Density</span>
                <Seg label="Density">
                  <Choice on={look.density === 'compact'} pick={() => onLook({ ...look, density: 'compact' })}>Compact</Choice>
                  <Choice on={look.density === 'comfortable'} pick={() => onLook({ ...look, density: 'comfortable' })}>Comfortable</Choice>
                </Seg>
              </div>
            </div>
          </div>
        )}
      </div>
    </MvWindow>
  )
}
