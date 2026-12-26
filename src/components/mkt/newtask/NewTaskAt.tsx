'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import type { TaskLinks } from '@/lib/marketing/new-task-links'
import { useNewTaskHere } from './open'

/** New Task by its address: it opens over the Work List, which is what is left once it is closed. */
export default function NewTaskAt({ links }: { links: TaskLinks }) {
  const open = useNewTaskHere()
  const router = useRouter()
  const opened = useRef(false)
  useEffect(() => {
    if (!open || opened.current) return
    opened.current = true
    open(links, { onClose: () => router.replace('/marketing/projects') })
  }, [open, links, router])
  return null
}
