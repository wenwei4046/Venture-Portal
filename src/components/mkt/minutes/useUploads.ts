'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { files, MAX_FILES, type MinFile, type MinPart } from '@/lib/marketing/minutes-doc'
import { putBack } from '@/lib/marketing/put-back'
import { freshOf, letGo, sendShot, type Fresh } from '../campaign/photo'
import type { Tell } from '../campaign/useTell'
import type { FileHands } from './Parts'
import type { MinEdit } from './useMinutes'

export interface Uploads extends FileHands {
  /** Something is still on its way. */
  busy: boolean
  /** One of what was on its way did not arrive: that was said. */
  lost: boolean
}

/** A section's photos and files on their way up (note 09): each stands there from the moment it is picked, and is the minutes' once it is
 * in; one taken off can be put back. While one is on its way, leaving the page is asked about. */
export function useUploads(edit: MinEdit, say: Tell, on: boolean): Uploads {
  const [up, setUp] = useState<readonly (Fresh & { part: string })[]>([])
  /** What was picked together and is not through yet, its small pictures being made too. */
  const [runs, setRuns] = useState({ n: 0, lost: false })
  const live = useRef({ edit, up })
  live.current = { edit, up }
  useEffect(() => {
    if (!runs.n) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [runs.n])

  const add = useCallback(async (p: MinPart, picked: File[]) => {
    const { edit: e, up: going } = live.current
    const room = MAX_FILES - files(e.now.vals[p.k]).length - going.filter(x => x.part === p.k).length
    if (picked.length > room) e.tell(`At most ${MAX_FILES} files`)
    let lost = true
    setRuns(r => ({ n: r.n + 1, lost: r.n > 0 && r.lost }))
    try {
      const got = (await freshOf(picked.slice(0, Math.max(0, room)), e.tell)).map(x => ({ ...x, part: p.k }))
      setUp(l => [...l, ...got])
      const all = await Promise.all(got.map(async x => {
        const sent = await sendShot(x, live.current.edit.tell, 'minutes')
        if (sent) {
          const file: MinFile = { path: sent.path, name: x.file.name, size: x.file.size, mime: x.file.type, ...(sent.preview ? { look: sent.preview } : {}) }
          live.current.edit.put(n => ({ vals: { ...n.vals, [p.k]: [...files(n.vals[p.k]), file] } }))
        }
        setUp(l => l.filter(y => y.key !== x.key))
        letGo([x])
        return !!sent
      }))
      lost = all.includes(false)
    } finally {
      setRuns(r => ({ n: r.n - 1, lost: r.lost || lost }))
    }
  }, [])
  const cut = useCallback((p: MinPart, path: string) => {
    let was: readonly MinFile[] = []
    live.current.edit.put(n => { was = files(n.vals[p.k]); return { vals: { ...n.vals, [p.k]: was.filter(f => f.path !== path) } } })
    say('Removed', () => live.current.edit.put(n => ({ vals: { ...n.vals, [p.k]: putBack(files(n.vals[p.k]), was, path, f => f.path) } })))
  }, [say])
  return useMemo(() => ({
    busy: runs.n > 0, lost: runs.lost, going: k => up.filter(x => x.part === k).map(x => ({ key: x.key, name: x.file.name, url: x.url })), ...(on ? { add: (p, l) => void add(p, l), cut } : {}),
  }), [up, runs, on, add, cut])
}
