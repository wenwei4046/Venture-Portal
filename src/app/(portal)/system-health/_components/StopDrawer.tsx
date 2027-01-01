'use client'

import { Facts } from '@/components/hrv/kit'
import { Drawer } from '@/components/hrv/overlay'
import type { Problem } from '@/lib/system-health/reading'
import { affects, evidence, names, placesOf, span, stamp } from '@/lib/system-health/words'
import CopyPrompt from './CopyPrompt'
import Evidence from './Evidence'

/** One outage that is over. The watch does not know how it was repaired, and the page does not guess. */
export default function StopDrawer({ problem: p, to, today, onClose }: { problem: Problem; to: number; today: number; onClose: () => void }) {
  return (
    <Drawer
      open onClose={onClose} width={520} eyebrow="Stopped" title={names(placesOf(p))}
      sub={`${stamp(p.from, today)} to ${stamp(to, today)} · ${span(to - p.from)}`}
      footer={<CopyPrompt prompt={p.prompt} />}
    >
      <Facts
        labelWidth={88}
        gap="14px 14px"
        rows={[
          { l: 'Why', v: p.causes.map(c => <div key={c.words}>{c.words}</div>) },
          { l: 'Affected', v: affects(p, placesOf(p), true) },
          { l: 'Repaired by', v: 'Not recorded' },
          { l: 'Evidence', v: <Evidence lines={evidence(p, today)} /> },
        ]}
      />
    </Drawer>
  )
}
