'use client'

import type { ReactNode, Ref, SyntheticEvent } from 'react'
import Link from 'next/link'
import { fieldPart, stagePart } from '@/lib/marketing/talk'
import type { TaskCol } from '@/lib/marketing/task'
import { askedOf, askSign, NOBODY, partsToGive, type DocLine, type DocStage, type DocSub, type TaskDoc } from '@/lib/marketing/task-doc'
import type { FormField } from '@/lib/marketing/tasks'
import f from '../frame/frame.module.css'
import { Icon } from '../frame/icons'
import { PlanDay, Sign } from '../frame/State'
import { Marks, TalkCount } from '../talk'
import Given from './Given'
import t from './page.module.css'

// One stage of a task (note 06): its number — a tick once it is done — its name, who has it and by when; what it asks for or
// what was handed in; its records, one line each, and who still has to say yes; the parts somebody else does; and, on the
// stage in hand, the buttons of whoever looks.

type Press = (e: SyntheticEvent<HTMLElement>) => void

export function Record({ line, onPress }: { line: DocLine; onPress?: Press }) {
  const look = line.look === 'yes' ? t.lineYes : line.look === 'back' ? t.lineBack : line.look === 'now' ? t.lineNow : ''
  return (
    <div className={`${t.line} ${look}`}>
      <Icon name={line.icon} />
      {onPress ? <button type="button" aria-haspopup="menu" onClick={onPress}><span>{line.says}</span></button> : <span>{line.says}</span>}
      <time>{line.when}</time>
      {line.why ? <q>{line.why}</q> : null}
    </div>
  )
}

function SubLine({ sub, here }: { sub: DocSub; here: boolean }) {
  return (
    <Link href={sub.href} prefetch={false} className={`${t.sub}${here ? ` ${t.subHere}` : ''}`} data-sub={sub.id} aria-current={here ? 'page' : undefined}>
      <span className={t.subName}><Sign look={sub.stand} part={sub.stand.part} /><span>{sub.name}</span><TalkCount id={sub.id} code={sub.code} /></span>
      <span className={t.by}><span className={t.who}>{sub.who}</span><PlanDay of={sub.stand} /><time className={sub.stand.late ? t.isLate : undefined}>{sub.when}</time></span>
    </Link>
  )
}

export function Mark({ n, done }: { n: number; done: boolean }) {
  return <b className={t.mark}>{done ? <Icon name="check" /> : n}</b>
}

export default function Stage({ stage: g, doc, box, id, title, look = '', onGo, fields, after, extraOf, onWho, onDue, onLine, foot, assigns = false, here = null }: {
  stage: DocStage
  doc: TaskDoc
  box: Ref<HTMLElement>
  /** Where an address leads to on the page. */
  id?: string
  /** In the place of its name: the line it is written in, where its workflow is being built. */
  title?: ReactNode
  look?: string
  /** A press on it shows it, there. */
  onGo?: () => void
  /** Its fields to fill in, for its person. */
  fields: ReactNode
  /** Beside a thing handed in: what may still be done with it. */
  after?: (field: FormField) => ReactNode
  extraOf: (field: FormField) => readonly TaskCol[]
  onWho: Press
  onDue: Press
  /** Presses a line: an approver to change, the PIC's link; null: it is only read. */
  onLine: (line: DocLine) => Press | null
  /** What stands at its foot, on the stage in hand. */
  foot: ReactNode
  /** Beside its name, as beside each thing it asks for: all of it given to somebody. */
  assigns?: boolean
  /** The sub-task whose page this stands on, by its ID. */
  here?: string | null
}) {
  const ask = g.at === 'now' && doc.sent
  // What somebody is asked to say yes to is shown at the size it is judged at: a stage's own work, and what a sub-task delivered — its yes is the step after.
  const big = g.shows === 'gave' && doc.sent && (ask || !!doc.part)
  // A thing given to somebody else stands in its field while its person fills the stage in.
  const own = g.shows === 'fill' ? g.subs.filter(u => !u.field || !partsToGive(g.form).some(x => x.label === u.field)) : g.subs
  const stands = `${t.sec} ${g.at === 'done' ? t.done : g.at === 'now' ? t.now : t.next}${ask ? ` ${t.ask}` : ''}${big ? ` ${t.big}` : ''} ${look}`
  return (
    <section className={stands} aria-label={g.name} ref={box} id={id} data-stage={g.idx} tabIndex={-1} data-part={stagePart(g.idx)} data-name={g.name} data-to={g.staff ? g.who : undefined} data-mild="" onClick={onGo}>
      <Mark n={g.idx + 1} done={g.at === 'done'} />
      {title ?? <h3>{g.name}<Marks part={stagePart(g.idx)} className={t.inName} />{assigns && g.may.pass ? (
        <button type="button" className={`${f.round} ${t.pass}`} title="Assign" aria-label={`Assign ${g.name}`} aria-haspopup="listbox" onClick={onWho}><Icon name="user" /></button>
      ) : null}</h3>}
      <div className={t.by}>
        {g.may.pass ? (
          <button type="button" className={`${f.choice} ${t.pick}`} title="Assignee" aria-haspopup="listbox" onClick={onWho}><span>{g.who}</span><Icon name="pick" /></button>
        ) : <span className={t.who}>{g.who === NOBODY && g.at === 'done' ? '–' : g.who}</span>}
        <PlanDay of={g.plan} />
        {g.may.move ? (
          <button type="button" className={`${f.choice} ${t.pick}${g.late ? ` ${t.late}` : ''}`} title="Due" aria-haspopup="dialog" onClick={onDue}>
            {g.late ? <Icon name="late" /> : null}<span>{g.when}</span><Icon name="pick" />
          </button>
        ) : <time className={g.late ? t.isLate : undefined}>{g.when}</time>}
      </div>
      <div className={t.work}>
        {g.shows === 'fill' ? fields : g.shows === 'gave' ? <Given stage={g.idx} form={g.form} work={g.work} big={big} extraOf={extraOf} sid={g.sid} after={after} /> : (
          <div className={t.bits}>
            {askedOf(g.form).map(x => {
              const part = fieldPart(g.idx, g.form.indexOf(x), x.label)
              return <span key={x.label} className={t.bit} data-field={g.at === 'now' ? x.label : undefined} data-part={part} data-name={x.label}><Icon name={askSign(x)} />{x.label}<Marks part={part} className={t.inWords} /></span>
            })}
          </div>
        )}
      </div>
      <div className={t.told}>
        {g.log.map(l => <Record key={l.key} line={l} onPress={onLine(l) ?? undefined} />)}
      </div>
      {own.map(u => <SubLine key={u.id} sub={u} here={u.code === here} />)}
      {foot}
    </section>
  )
}
