'use client'

import type { SupabaseClient } from '@supabase/supabase-js'
import { copyMktPack, deleteMktPack, saveMktPack, undoMktPack, type PackPatch } from '@/lib/marketing/pack-actions'
import type { BillKind } from '@/lib/marketing/bill-book'
import { linesPayload, NEW_PACK, packsFromRow, sameLines, type Pack, type PackLine } from '@/lib/marketing/packs'
import { createClient } from '@/lib/supabase/client'
import type { Draft, Kind } from '../flow/useDrafts'

// Builder › Product, what it keeps (note 17; how: flow/useDrafts.ts): what a product is called, the workflows in it, its price.

export interface Known { name: string; lines: PackLine[]; price: number | null; kind: BillKind }
export type OpenPack = Draft<Pack, Known>

export const PACKS: Kind<Pack, Known, PackPatch> = {
  known: ({ name, lines, price, kind }) => ({ name, lines, price, kind }),
  patch: (now, kept) => {
    const name = now.name.trim()
    if (!kept) return { ...(name ? { name } : {}), ...(now.lines.length ? { groups: linesPayload(now.lines) } : {}), ...(now.price === null ? {} : { price: now.price }), kind: now.kind }
    const patch = {
      ...(name && name !== kept.name ? { name } : {}), ...(sameLines(now.lines, kept.lines) ? {} : { groups: linesPayload(now.lines) }),
      ...(now.price === kept.price ? {} : { price: now.price }), ...(now.kind === kept.kind ? {} : { kind: now.kind }),
    }
    return Object.keys(patch).length ? patch : null
  },
  blank: x => !x.name.trim() && !x.lines.length && x.price === null,
  named: name => !!name.trim(),
  fresh: from => ({ name: from ? `${from.name.trim() || NEW_PACK} copy` : '', lines: from?.lines ?? [], price: from?.price ?? null, kind: from?.kind ?? 'one' }),
  save: saveMktPack,
  copy: async (id, to) => { const r = await copyMktPack(id, to); return r.ok ? { ok: true, now: r.pack } : r },
  undo: async (id, rev) => { const r = await undoMktPack(id, rev); return r.ok ? { ok: true, now: r.pack } : r },
  remove: deleteMktPack,
  read: async () => {
    const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_products')
    return error ? null : packsFromRow(data)
  },
}
