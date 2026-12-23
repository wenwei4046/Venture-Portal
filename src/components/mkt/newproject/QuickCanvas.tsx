'use client'

import type { OptionLists } from '@/lib/marketing/options'
import type { DraftStage, FormField } from '@/lib/marketing/tasks'
import FieldsEditor from '../builder/FieldsEditor'
import b from '../builder/builder.module.css'

// New Project's *Canvas template* tab (2026-12-20 — greyed since ②a; the user: "有些功能还没有 Active"): the task page's
// sections as they will stand — one a stage, in order, with the fields it fills in and each one's settings. The same
// fields as the stage's own last setting: changed here, changed there.

export default function QuickCanvas({ stages, lists, hasPic, onForm }: {
  stages: readonly DraftStage[]
  lists: OptionLists
  hasPic: boolean
  onForm: (stage: number, form: FormField[]) => void
}) {
  return (
    <div className={b.canvas}>
      {stages.map((x, i) => (
        <section key={x.key} aria-label={x.name || 'Untitled stage'}>
          <h3 className={b.canvasTitle}><span className={b.wbNum}>{i + 1}</span>{x.name || 'Untitled stage'}</h3>
          <FieldsEditor form={x.form} onChange={form => onForm(i, form)} presetRows={!!x.sid} stageName={x.name} lists={lists} hasPic={hasPic} />
        </section>
      ))}
    </div>
  )
}
