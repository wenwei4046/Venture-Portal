import { redirect } from 'next/navigation'
import { requirePage } from '@/lib/auth'

/** All Task (2026-12-20) is the Work List since 2026-12-26: its address leads there. */
export default async function AllTasksPage() {
  await requirePage('/marketing/tasks')
  redirect('/marketing/projects')
}
