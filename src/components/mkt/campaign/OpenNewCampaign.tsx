'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import type { CampKit } from '@/lib/marketing/campaigns'
import { seedKit } from './kit'
import { openNewCampaign, type NewCampPreset } from './open-new'

/** New Campaign's address: opens its window over the page it is drawn on; closed, the address is that page's own again. */
export default function OpenNewCampaign({ preset, kit }: { preset: Pick<NewCampPreset, 'sub' | 'from' | 'until' | 'task' | 'minutes'>; kit: CampKit }) {
  const router = useRouter()
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current) return
    opened.current = true
    seedKit(kit)
    openNewCampaign({ ...preset, onClose: () => router.replace('/marketing/projects', { scroll: false }) })
  }, [preset, kit, router])
  return null
}
