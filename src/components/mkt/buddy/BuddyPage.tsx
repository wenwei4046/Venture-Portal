'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { daysIn } from '@/lib/marketing/buddy/data'
import { TALL, faceAt, sheetOf } from '@/lib/marketing/buddy/figure'
import { CARES, DEFAULT_SET, KINDS, MAX, NAME, nameOf, type BuddyKind, type BuddySet, type Care } from '@/lib/marketing/buddy/rules'
import { CARE_LABEL, given, ownName, tellOf } from '@/lib/marketing/buddy/words'
import { Icon, type IconName } from '../frame/icons'
import f from '../frame/frame.module.css'
import { UNIT, useStage } from './stage'
import { buddies, callBuddy, chooseBuddies, readBuddies, useBuddies, useBuddyFailed } from './store'
import s from './page.module.css'

// Working Buddy's page (Marketing View v2, note 04 — picture 04a): the first tab of Settings, and what the phone app's window
// shows. A stage with the ones chosen and one switch for all; the twelve, up to three, their names typed right under them;
// then a line each: what they speak, when they talk, when they look after somebody and of what, the birthday, how to play.
// Every change is kept as it is made, and one of them answers it.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const two = (n: number) => String(n).padStart(2, '0')
const CARE_ICON: Record<Care, IconName> = { water: 'water', walk: 'walk', far: 'far', eyes: 'eyes', stretch: 'body', wrist: 'hand', lunch: 'lunch', breath: 'wind', home: 'home' }
type Fold = 'remind' | 'bday' | 'play'

function Seg<V extends string>({ label, now, of, pick }: { label: string; now: V; of: readonly (readonly [v: V, name: string, title?: string])[]; pick: (v: V) => void }) {
  return (
    <div className={s.row}>
      <span>{label}</span>
      <div className={`${f.seg} ${f.words}`} role="group" aria-label={label}>
        {of.map(([v, name, title]) => <button key={v} type="button" title={title} aria-pressed={v === now} onClick={() => { if (v !== now) pick(v) }}>{name}</button>)}
      </div>
    </div>
  )
}

export default function BuddyPage({ at }: { at: 'who' | BuddyKind }) {
  const data = useBuddies()
  // A page they do not stand on has not read them yet.
  useEffect(() => { if (!buddies()) void readBuddies() }, [])
  return data ? <Choices at={at} set={data.set} bday={data.bday} me={data.first} /> : <div className={s.stage} aria-busy="true" />
}

function Choices({ at, set, bday, me }: { at: 'who' | BuddyKind; set: BuddySet; bday: string; me: string }) {
  const failed = useBuddyFailed()
  const stage = useStage(set, me)
  const [about, setAbout] = useState('')
  const [full, setFull] = useState(false)
  const [more, setMore] = useState<Fold | null>(null)
  const [month, setMonth] = useState(0)
  const [touch, setTouch] = useState(false)
  useEffect(() => setTouch(!!window.matchMedia?.('(hover: none)').matches), [])
  // Opened at one's name (its menu, *Rename*): ready to be typed over, once it stands there.
  useEffect(() => {
    if (at === 'who') return
    const id = setTimeout(() => {
      const el = document.getElementById(`bdn-${at}`) as HTMLInputElement | null
      el?.focus({ preventScroll: true })
      el?.select()
    }, 420)
    return () => clearTimeout(id)
  }, [at])
  useEffect(() => {
    if (!full) return
    const id = setTimeout(() => setFull(false), 2600)
    return () => clearTimeout(id)
  }, [full])

  const choose = (k: BuddyKind) => {
    if (set.who.includes(k)) return chooseBuddies({ who: set.who.filter(x => x !== k) })
    if (set.who.length >= MAX) return setFull(true)
    chooseBuddies({ who: [...set.who, k], on: true })
    callBuddy(k)
  }
  const rename = (k: BuddyKind, typed: string) => {
    const name = nameOf(typed)
    const names = { ...set.names }
    // Its own name typed again is no name of yours.
    if (!name || [ownName(k, 'zh'), ownName(k, 'en'), given(k)].includes(name)) delete names[k]
    else names[k] = name
    if (names[k] !== set.names[k]) chooseBuddies({ names })
  }
  const flip = (which: Fold) => { setMore(now => (now === which ? null : which)); setMonth(0) }
  const [mm, dd] = bday ? bday.split('-').map(Number) : [0, 0]
  const seen = month || mm
  const kept = CARES.length - set.skip.length

  const fold = (which: Fold, name: string, word: string | null, body: ReactNode) => (
    <>
      <button type="button" className={`${s.row} ${s.fold}`} aria-expanded={more === which} onClick={() => flip(which)}>
        <span>{name}</span>
        {word === null ? null : <em>{word}</em>}
        <Icon name="down" />
      </button>
      {more === which ? body : null}
    </>
  )

  return (
    <div className={s.page}>
      <section className={`${s.stage}${set.on ? '' : ` ${s.off}`}`} aria-label="Your buddies" ref={stage.box}>
        <button type="button" role="switch" className={s.switch} aria-checked={set.on} aria-label="Show my buddies" title={set.on ? 'Shown' : 'Hidden'}
          onClick={() => chooseBuddies({ on: !set.on, ...(!set.on && !set.who.length ? { who: [...DEFAULT_SET.who] } : {}) })}><i /></button>
        {set.who.length ? null : <p className={s.nobody}>Choose one below</p>}
        {set.who.map((k, i) => (
          <NameField key={`${k}${set.names[k] ?? ''}`} kind={k} name={set.names[k] ?? ''} own={ownName(k, set.lang)} onName={rename}
            left={`calc(50% + ${((i - (set.who.length - 1) / 2) * stage.gap - 66).toFixed(1)}px)`} />
        ))}
      </section>
      <div className={s.line}>
        {stage.crew.map(k => (
          <button key={k} type="button" className={`${s.pet}${stage.naps ? ` ${s.nap}` : ''}`} aria-label={`Pat ${set.names[k] || ownName(k, set.lang)}`} ref={stage.ref(k)}
            style={{ width: 1.9 * UNIT, height: TALL[k] * UNIT }} onClick={() => stage.pat(k)}>
            <i style={{ width: (UNIT * 224) / 69, height: (UNIT * 264) / 69, bottom: -0.2 * UNIT, backgroundImage: `url(${sheetOf(k)})`, backgroundSize: `${((UNIT * 224) / 69) * 12}px auto` }} />
          </button>
        ))}
        {stage.bits.map(b => <i key={b.id} className={b.heart ? s.heart : s.paper} style={b.style} />)}
        {stage.said ? (
          <div className={s.say} ref={stage.bubble}>
            <span className={s.hear} role="status">{stage.said.text.join('')}</span>
            <p aria-hidden="true"><span>{stage.said.text.slice(0, stage.said.n).join('')}</span><i>{stage.said.text.slice(stage.said.n).join('')}</i></p>
          </div>
        ) : null}
      </div>

      <div className={s.who} role="group" aria-label="Choose up to three">
        {KINDS.map(k => {
          const on = set.who.includes(k)
          const tell = () => { setFull(false); setAbout(tellOf(k, set.lang)) }
          const quiet = () => setAbout('')
          return (
            <button key={k} type="button" className={`${s.one}${on ? ` ${s.oneOn}` : ''}`} aria-pressed={on} aria-label={`${ownName(k, 'en')}. ${tellOf(k, 'en').replace(/^\S+ /, '')}`}
              onClick={() => choose(k)} onPointerEnter={tell} onPointerLeave={quiet} onFocus={tell} onBlur={quiet}>
              <i style={{ backgroundPosition: faceAt(k) }} />
              <span>{set.names[k] || ownName(k, set.lang)}</span>
            </button>
          )
        })}
      </div>
      <p className={s.about} role="status">
        {full ? 'Three at a time. Click one of them to send it home first'
          : failed === 'draw' ? 'This browser cannot show them at the bottom right'
            : failed === 'load' ? 'They could not be loaded. Check the internet, then reload the page'
              : about || (set.who.length < MAX ? 'Choose up to three' : '')}
      </p>

      <div className={s.rows}>
        <Seg label="Speaks" now={set.lang} of={[['zh', '中文'], ['en', 'English']]} pick={lang => { chooseBuddies({ lang }); setTimeout(() => stage.show('hi'), 60) }} />
        <Seg label="Talks" now={set.talk} of={[['all', 'Always', 'After everything you do'], ['big', 'Big moments', 'Only at big moments']]}
          pick={talk => { chooseBuddies({ talk }); stage.show(talk === 'all' ? 'chat' : 'done') }} />
        <Seg label="Looks after you" now={set.care} of={[['hour', '1 hour'], ['half', '30 min'], ['off', 'Off']]}
          pick={care => { chooseBuddies({ care }); if (care !== 'off') stage.show('care-water') }} />
        {set.care === 'off' ? null : fold('remind', 'Reminders', kept === CARES.length ? 'All' : `${kept} of ${CARES.length}`, (
          <div className={s.chips} role="group" aria-label="Reminders">
            {CARES.map(c => {
              const on = !set.skip.includes(c)
              return (
                <button key={c} type="button" className={on ? s.chipOn : undefined} aria-pressed={on}
                  onClick={() => { chooseBuddies({ skip: on ? [...set.skip, c] : set.skip.filter(x => x !== c) }); if (!on) stage.show(`care-${c}`) }}>
                  <Icon name={CARE_ICON[c]} />{CARE_LABEL[c]}
                </button>
              )
            })}
          </div>
        ))}
        {fold('bday', 'Birthday', bday ? `${dd} ${MONTHS[mm - 1]}` : 'Not set', (
          <div className={s.born}>
            <div className={s.months} role="group" aria-label="Month">
              {MONTHS.map((m, i) => <button key={m} type="button" aria-pressed={seen === i + 1} onClick={() => setMonth(i + 1)}>{m}</button>)}
            </div>
            {seen ? (
              <div className={s.days} role="group" aria-label="Day">
                {Array.from({ length: daysIn(seen) }, (_, i) => {
                  const v = `${two(seen)}-${two(i + 1)}`
                  return (
                    <button key={v} type="button" aria-pressed={v === bday} onClick={() => {
                      if (v === bday) return chooseBuddies({}, '')
                      chooseBuddies({}, v)
                      setMore(null)
                      setMonth(0)
                      stage.show('noted')
                    }}>{i + 1}</button>
                  )
                })}
              </div>
            ) : null}
          </div>
        ))}
        {fold('play', 'How to play', null, (
          <ul className={s.play}>
            {([['pat', touch ? 'Tap' : 'Click', 'Pat'], ['grab', 'Drag', 'Carry'], ['rocket', 'Hold', 'Fly'], ['cookie', 'Plate', 'Feed'], ['more', touch ? 'Tap twice' : 'Right click', 'Menu']] as const).map(([icon, how, what]) => (
              <li key={icon}><Icon name={icon} /><b>{how}</b><span>{what}</span></li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  )
}

function NameField({ kind, name, own, left, onName }: { kind: BuddyKind; name: string; own: string; left: string; onName: (k: BuddyKind, typed: string) => void }) {
  const [typed, setTyped] = useState(name)
  return (
    <input id={`bdn-${kind}`} className={s.name} style={{ left }} aria-label={`Name of ${ownName(kind, 'en')}`} title="Rename" placeholder={own} maxLength={NAME} autoComplete="off"
      value={typed} onChange={e => setTyped(e.target.value)} onBlur={() => onName(kind, typed)} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
  )
}
