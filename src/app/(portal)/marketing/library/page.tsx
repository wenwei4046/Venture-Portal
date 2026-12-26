import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { requireAuth, requirePage } from '@/lib/auth'
import { askOf, libAt, libHref, libIx } from '@/lib/marketing/library'
import { readLibPage, readLibTree } from '@/lib/marketing/server'
import { MKT_LIB_COOKIE } from '@/lib/marketing-view'
import { canDo } from '@/lib/permission-actions'
import { startRead } from '@/lib/start-read'
import Library from '@/components/mkt/library/Library'

export const dynamic = 'force-dynamic'

/** The Library (Marketing View v2, 2026-12-27 — note 14): the companies, their folders, their files. ?co=CAR, ?folder=<id>,
 * ?bin=1 say where it opens, ?q= what it looks for, ?file=<id> whose window is open. */
export default async function MarketingLibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePage('/marketing/library')
  const user = await requireAuth()
  const reading = startRead(readLibTree())
  const [sp, jar] = await Promise.all([searchParams, cookies()])
  const one = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : '')
  const tree = await reading
  const ix = libIx(tree)
  const q = one('q').slice(0, 100)
  // One file, named from another page: the folder it is in, its window open.
  if (one('file') && !one('folder')) {
    const file = (await readLibPage({ in: 'ids', ids: [one('file')] })).files[0]
    redirect(libHref(ix, ix.dir(file?.folder) ? { t: 'dir', id: file.folder } : { t: 'home' }, { file: ix.dir(file?.folder) ? file.id : null }))
  }
  const ask = askOf(ix, libAt(ix, { co: one('co'), folder: one('folder'), bin: one('bin') }), { q })
  const page = await readLibPage(ask)
  // Viewing as somebody is read-only: nothing to write.
  const writes = !user.viewingAs
  const can = { edit: writes && canDo(user, 'marketing', 'edit'), manage: writes && canDo(user, 'marketing', 'manage') }
  return <Library sent={{ tree, first: { ask, page } }} can={can} list={jar.get(MKT_LIB_COOKIE)?.value === 'list'} first={q} open={one('file') || null} />
}
