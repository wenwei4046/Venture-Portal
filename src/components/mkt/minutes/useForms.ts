'use client'

import type { SupabaseClient } from '@supabase/supabase-js'
import { copyMktForm, deleteMktForm, saveMktForm, undoMktForm } from '@/lib/marketing/minutes-actions'
import { blankForm, copyForm, docOf, formPatch, formsFromRow, isBlankForm, NO_REST, savedForm, unnamedForm, type Form, type FormDoc, type FormRest } from '@/lib/marketing/minutes-form'
import { createClient } from '@/lib/supabase/client'
import type { Draft, Kind } from '../flow/useDrafts'

// Builder › Minutes, what it keeps (note 09; how: flow/useDrafts.ts): what a template is called, its sign, its sections with what is
// already written in them, who is always there, whether the PIC approves — and, carried along, what the page does not draw of it.

interface Known extends FormDoc { rest: FormRest }
export type OpenForm = Draft<Form, Known>

export const FORMS: Kind<Form, Known, Record<string, unknown>> = {
  known: x => ({ ...docOf(x), rest: x.rest }),
  patch: (now, kept) => formPatch(kept, now, now.rest),
  blank: isBlankForm,
  named: name => !unnamedForm(name),
  fresh: from => ({ ...(from ? copyForm(from) : blankForm()), rest: from?.rest ?? NO_REST, names: from?.names ?? {}, inUse: false }),
  tidy: x => savedForm(x, x.rest),
  seen: ({ inUse, names, rest }) => ({ inUse, names, rest }),
  save: saveMktForm,
  copy: async (id, to) => { const r = await copyMktForm(id, to); return r.ok ? { ok: true, now: r.form } : r },
  undo: async (id, rev) => { const r = await undoMktForm(id, rev); return r.ok ? { ok: true, now: r.form } : r },
  remove: deleteMktForm,
  read: async () => {
    const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_minutes_templates')
    return error ? null : formsFromRow(data)
  },
}
