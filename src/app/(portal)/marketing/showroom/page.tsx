import { requireActionOn, requirePage } from '@/lib/auth'
import { readShowroomAdmin } from '@/lib/showroom-log/admin-server'
import ShowroomSetup from '@/components/mkt/showroom/ShowroomSetup'

export const dynamic = 'force-dynamic'

/** Showroom Link (2026-12-30, mig 20261230150000), the manager's: the salespeople's one link, which showrooms log by it, who serves
 * there with their PINs, and the products a visitor may ask for. */
export default async function ShowroomSetupPage() {
  await requirePage('/marketing/showroom')
  await requireActionOn('/marketing/showroom', 'marketing', 'manage')
  return <ShowroomSetup setup={await readShowroomAdmin()} />
}
