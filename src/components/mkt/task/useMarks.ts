'use client'

import { useEffect, useMemo, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { marksFromRow, type WorkMark } from '@/lib/marketing/marks'
import type { MktTaskPage } from '@/lib/marketing/task'
import { createClient } from '@/lib/supabase/client'

const NONE: readonly WorkMark[] = []

/** What the @ in a task's words mean (`mkt_work_marks_of`), read in the browser on the person's own session: once a task, and only of one with an @ in it. */
export function useMarks(page: MktTaskPage): [readonly WorkMark[], (next: readonly WorkMark[]) => void] {
  const [marks, setMarks] = useState<readonly WorkMark[]>(NONE)
  const { id } = page.project
  const any = useMemo(() => /[@＠]/.test(JSON.stringify([...page.stages, ...page.subtasks].map(x => [x.work.notes, x.work.vals]))), [page])
  useEffect(() => {
    if (!any) return
    let live = true
    void (async () => {
      try {
        const { data, error } = await (createClient() as unknown as SupabaseClient).rpc('mkt_work_marks_of', { p_project: id })
        if (live && !error) setMarks(marksFromRow(data))
      } catch { /* The words stand as words. */ }
    })()
    return () => { live = false }
  }, [id, any])
  return [marks, setMarks]
}
