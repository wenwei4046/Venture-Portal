import type { ReactNode } from 'react'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'HOUZS Venture · Sales & Marketing Report' }

/**
 * The Sales & Marketing Report (2026-12-10): a site of its own at /report, with its own sign-in (/report/login) and
 * no portal shell — the handoff's page is the whole screen. The page gates itself (getUser + the database's
 * `report_scope`), as the phone apps do.
 */
export default function ReportLayout({ children }: { children: ReactNode }) {
  return children
}
