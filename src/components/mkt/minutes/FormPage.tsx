'use client'

import { memo } from 'react'
import { useRouter } from 'next/navigation'
import { flowStands } from '@/lib/marketing/flows'
import { newMinutesHref } from '@/lib/marketing/minutes-doc'
import { docOf, FORM_ICONS, formIcon, formWords, NEW_FORM, sections, type Form, type FormDoc } from '@/lib/marketing/minutes-form'
import type { MktMate } from '@/lib/marketing/work-list'
import BuilderTab, { type Words } from '../flow/BuilderTab'
import fl from '../flow/flow.module.css'
import { Icon } from '../frame/icons'
import FormEditor, { type FormChange } from './FormEditor'
import Mini from './Mini'
import { FORMS, type OpenForm } from './useForms'

// Builder › Minutes (Marketing View v2, 2026-12-27 — note 09, pictures 09c and 09d): a card a template with its format drawn small; one
// opened, its sections stand at the left, at the right the page itself. Only what is saved is offered in New Minutes.

const WORDS: Words = { fresh: NEW_FORM, one: 'Template', many: 'templates', dots: 'Edit, duplicate, delete' }
const sign = (x: Pick<FormDoc, 'icon' | 'name'>) => formIcon(x.icon, x.name)

export default function FormPage({ forms, mates, today, edit }: {
  forms: readonly Form[]
  mates: readonly MktMate[]
  today: string
  /** Viewing as somebody, they are only read. */
  edit: boolean
}) {
  const router = useRouter()
  return (
    <BuilderTab
      kind={FORMS} sent={forms} edit={edit} page="/marketing/minutes" param="t" words={WORDS} longest={60}
      sign={sign} note={x => sections(x.parts.length)} finds={formWords} stays={(x, of) => (x.inUse ? 'In use' : of < 2 ? 'The only one' : null)}
      card={(x, edited) => <Card form={x} edited={edited} />}
      onCard={(x, { edit: opens, copy, cut }) => [{ name: 'New Minutes', icon: 'plus', off: !x.version, do: () => router.push(newMinutesHref(crypto.randomUUID(), x.id)) }, opens, copy, cut]}
      onOpen={(x, { rename, copy, undo, cut }, put) => [
        rename,
        { name: 'Icon', icon: sign(x), do: next => next({ label: 'Icon', now: sign(x), pick: icon => put({ icon }), items: FORM_ICONS.map(i => ({ v: i.icon, name: i.name, icon: i.icon })) }) },
        copy, undo, cut,
      ]}
    >
      {(x, { head, put, say }) => {
        const change: FormChange = (with_, back, says = 'Removed') => {
          put?.(now => docOf(with_(now)))
          if (back) say(says, () => put?.(now => docOf(back(now))))
        }
        return <FormEditor key={x.id} doc={x} names={x.names} change={put ? change : null} head={head} mates={mates} today={today} />
      }}
    </BuilderTab>
  )
}

const Card = memo(function Card({ form: x, edited }: { form: OpenForm; edited: boolean }) {
  const name = x.name || NEW_FORM
  return (
    <>
      <span className={fl.icon}><Icon name={sign(x)} /></span>
      <button type="button" className={fl.called} title={name}>{name}</button>
      <small>{flowStands({ version: x.version, edited })}{sections(x.parts.length)}</small>
      <Mini parts={x.parts} />
    </>
  )
})
