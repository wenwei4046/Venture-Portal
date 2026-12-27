'use client'

import { everybody } from '@/lib/marketing/board'
import type { MktTaskPage } from '@/lib/marketing/task'
import { calledBy } from '@/lib/marketing/work-list'
import { fileRoute } from '@/lib/storage/browser'
import { Layer } from '../frame/Layer'
import TaskFlowCelebration from './TaskFlowCelebration'

/** Its last stage was finished just now: what its workflow plays then — on its page, and where a card's Finish was pressed.
 * Nothing for a task made on the spot. */
export default function Cheer({ page, onClose }: { page: MktTaskPage; onClose: () => void }) {
  const { finish, wf, title } = page.project
  if (!finish) return null
  const all = everybody(page)
  const team = new Set(page.stages.flatMap(s => calledBy(all.find(x => x.id === s.owner)) || []))
  return (
    <Layer>
      <TaskFlowCelebration kind={finish.celebration} gif={finish.gifPath ? fileRoute('marketing', finish.gifPath) : null} category={wf?.category || title}
        finished={null} team={[...team].join(', ')} onClose={onClose} />
    </Layer>
  )
}
