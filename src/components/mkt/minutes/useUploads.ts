'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { files, MAX_FILES, type MinFile, type MinPart } from '@/lib/marketing/minutes-doc'
import { putBack } from '@/lib/marketing/put-back'
import { freshOf, letGo, sendShot, type Fresh } from '../campaign/photo'
import type { Tell } from '../campaign/useTell'
import type { FileHands } from './Parts'
import type { MinEdit } from './useMinutes'

/** A section's photos and files on their way up (note 09): each stands there from the moment it is picked, and is the minutes' once it is
 * in; one taken off can be put back. While one is on its way, leaving the page is asked about. */
export function useUploads(edit: MinEdit, say: Tell, on: boolean): FileHands {
  const [up, setUp] = useState<readonly (Fresh & { part: string })[]>([])
  const live = useRef({ edit, up })
  live.current = { edit, up }
  useEffect(() => {
    if (!up.length) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [up.length])

  const add = useCallback(async (p: MinPart, picked: File[]) => {
    const { edit: e, up: going } = live.current
    const room = MAX_FILES - files(e.now.vals[p.k]).length - going.filter(x => x.part === p.k).length
    if (picked.length > room) e.tell(`At most ${MAX_FILES} files`)
    const got = (await freshOf(picked.slice(0, Math.max(0, room)), e.tell)).map(x => ({ ...x, part: p.k }))
    if (!got.length) return
    setUp(l => [...l, ...got])
    await Promise.all(got.map(async x => {
      const sent = await sendShot(x, live.current.edit.tell, 'minutes')
      if (sent) {
        const file: MinFile = { path: sent.path, name: x.file.name, size: x.file.size, mime: x.file.type, ...(sent.preview ? { look: sent.preview } : {}) }
        live.current.edit.put(n => ({ vals: { ...n.vals, [p.k]: [...files(n.vals[p.k]), file] } }))
      }
      setUp(l => l.filter(y => y.key !== x.key))
      letGo([x])
    }))
  }, [])
  const cut = useCallback((p: MinPart, path: string) => {
    let was: readonly MinFile[] = []
    live.current.edit.put(n => { was = files(n.vals[p.k]); return { vals: { ...n.vals, [p.k]: was.filter(f => f.path !== path) } } })
    say('Removed', () => live.current.edit.put(n => ({ vals: { ...n.vals, [p.k]: putBack(files(n.vals[p.k]), was, path, f => f.path) } })))
  }, [say])
  return useMemo(() => ({ going: k => up.filter(x => x.part === k).map(x => ({ key: x.key, name: x.file.name, url: x.url })), ...(on ? { add: (p, l) => void add(p, l), cut } : {}) }), [up, on, add, cut])
}
