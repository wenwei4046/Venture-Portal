'use client'

import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { taskFilesFromRow, type TaskFile } from '@/lib/marketing/library'
import { optionListsFromRow, type OptionLists } from '@/lib/marketing/options'
import { taskFromRow, type MktTaskPage } from '@/lib/marketing/task'
import { createClient } from '@/lib/supabase/client'

// The tasks open under their line on a campaign's page (note 10): read in the browser on the person's own session, as the line
// is pointed at — never a Server Action, and nothing is read for a line nobody opens. They stay open when the person comes
// back from another page, drawn at once as they were and read again.

export interface TaskRead { page: MktTaskPage; at: string; files: TaskFile[]; lists: OptionLists }

const reads = new Map<string, TaskRead>()
const going = new Map<string, Promise<TaskRead | null>>()
/** The lines left open, by their campaign. */
const left = new Map<string, readonly string[]>()

async function read(task: string): Promise<TaskRead | null> {
  const db = createClient() as unknown as SupabaseClient
  const [one, files] = await Promise.all([db.rpc('mkt_project', { p_key: task }), db.rpc('mkt_task_library', { p_project: task })])
  const page = one.error ? null : taskFromRow(one.data)
  if (!page) return null
  const shared = page.stages.some(s => s.form.some(f => !!f.list))
  const lists = shared ? await db.rpc('mkt_option_lists') : null
  const got = { page, at: new Date().toISOString(), files: files.error ? [] : taskFilesFromRow(files.data), lists: lists && !lists.error ? optionListsFromRow(lists.data) : {} }
  reads.set(task, got)
  return got
}
/** One read at a time of each. */
function ask(task: string): Promise<TaskRead | null> {
  const now = going.get(task) ?? read(task).catch(() => null).finally(() => going.delete(task))
  going.set(task, now)
  return now
}

/** One task beside another page — the minutes it is linked to —, read as it is shown and again each time it is; null: it is not there
 * any more. */
export function useBeside(task: string | null): { read: TaskRead | undefined | null; keep: (page: MktTaskPage) => void; again: () => void } {
  const [none, setNone] = useState<string | null>(null)
  const [, drawn] = useState(0)
  useEffect(() => {
    if (!task) return
    let on = true
    void ask(task).then(got => {
      if (!on) return
      if (!got && !reads.has(task)) setNone(task)
      drawn(n => n + 1)
    })
    return () => { on = false }
  }, [task])
  const again = useCallback(() => { if (task) void ask(task).then(() => drawn(n => n + 1)) }, [task])
  return { read: task ? (none === task ? null : reads.get(task)) : undefined, keep, again }
}
/** The task as a change on it left it. */
function keep(page: MktTaskPage) {
  const was = reads.get(page.project.id)
  if (was) reads.set(page.project.id, { ...was, page, at: new Date().toISOString() })
}

export function useOpened(campaign: string, onMissing: (task: string) => void) {
  const [open, setOpen] = useState<readonly string[]>([])
  const [, drawn] = useState(0)
  const again = useCallback((task: string) => ask(task).then(got => { drawn(n => n + 1); return got }), [])
  const put = useCallback((next: readonly string[]) => {
    left.set(campaign, next)
    setOpen(next)
  }, [campaign])
  // Back on this page: as it was left, and read again.
  useEffect(() => {
    const was = left.get(campaign) ?? []
    setOpen(was)
    was.forEach(t => void again(t))
  }, [campaign, again])
  return {
    open,
    readOf: (task: string) => reads.get(task),
    warm: (task: string) => { if (!reads.has(task)) void again(task) },
    /** What it shows is not so any more, or the window comes back (frame/useAgain.ts). */
    again: (task: string) => { void again(task) },
    flip: (task: string) => {
      if (open.includes(task)) return put(open.filter(t => t !== task))
      put([...open, task])
      void again(task).then(got => {
        if (got || reads.has(task)) return
        put((left.get(campaign) ?? []).filter(t => t !== task))
        onMissing(task)
      })
    },
    keep,
  }
}
