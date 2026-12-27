'use client'

import type { SupabaseClient } from '@supabase/supabase-js'
import { copyMktFlow, deleteMktFlow, saveMktFlow, undoMktFlow } from '@/lib/marketing/actions'
import { blankDoc, docPatch, docPayload, isBlank, tidyDoc, type FlowDoc } from '@/lib/marketing/flow-doc'
import { flowsFromRow, flowSign, NEW_FLOW, unnamed, type Flow } from '@/lib/marketing/flows'
import { createClient } from '@/lib/supabase/client'
import { isChanged, type Draft, type Kind } from './useDrafts'

// Builder › Workflow, what it keeps (note 08; how: useDrafts.ts): what a workflow is called, its sign, its stages and what they ask for.

interface Known { name: string; icon: string | null; doc: FlowDoc }
export type OpenFlow = Draft<Flow, Known>

export const FLOWS: Kind<Flow, Known, Parameters<typeof saveMktFlow>[2]> = {
  known: ({ name, icon, doc }) => ({ name, icon, doc }),
  patch: (now, kept) => {
    const name = now.name.trim()
    if (!kept) return { ...(name ? { name } : {}), ...(now.icon ? { icon: now.icon } : {}), ...docPayload(now.doc) }
    const patch = { ...(name && name !== kept.name ? { name } : {}), ...(now.icon && now.icon !== kept.icon ? { icon: now.icon } : {}), ...(docPatch(kept.doc, now.doc) ?? {}) }
    return Object.keys(patch).length ? patch : null
  },
  blank: x => !x.name.trim() && !x.icon && isBlank(x.doc),
  named: name => !unnamed(name),
  fresh: from => ({
    inUse: false, name: from ? `${from.name.trim() || NEW_FLOW} copy`.slice(0, 60) : '', icon: from ? flowSign(from) : null, doc: from ? structuredClone(from.doc) : blankDoc(),
  }),
  tidy: x => ({ doc: tidyDoc(x.doc) }),
  seen: ({ inUse }) => ({ inUse }),
  save: saveMktFlow,
  copy: async (id, to) => { const r = await copyMktFlow(id, to); return r.ok ? { ok: true, now: r.flow } : r },
  undo: async (id, rev) => { const r = await undoMktFlow(id, rev); return r.ok ? { ok: true, now: r.flow } : r },
  remove: deleteMktFlow,
  read: async () => {
    const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_workflows')
    return error ? null : flowsFromRow(data)
  },
}
/** Not what New Task offers. */
export const isEdited = (f: OpenFlow) => isChanged(FLOWS, f)
