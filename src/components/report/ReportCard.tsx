// The prototype's login screen (its template's first block): the two sun / moss circles and the white card.
// The sign-in form and the "no branch yet" card both stand on it.
import type { ReactNode } from 'react'
import { css } from './css'
import { jakarta, JAKARTA_VARS } from './report-fonts'
import s from './report.module.css'

export default function ReportCard({ children }: { children: ReactNode }) {
  return (
    <div data-report-app="" className={s.root + ' ' + jakarta.variable} style={JAKARTA_VARS}>
      <div data-screen-label="Login" style={css('position:relative;min-height:100vh;background:var(--color-bg);font-family:var(--font-body);color:var(--color-text);display:flex;align-items:center;justify-content:center;padding:48px 24px;overflow:hidden;')}>
        <div style={css('position:absolute;width:520px;height:520px;border-radius:50%;background:var(--sun-light);left:-160px;top:-180px;')}></div>
        <div style={css('position:absolute;width:360px;height:360px;border-radius:50%;background:var(--color-accent-2-300);right:-90px;bottom:-120px;')}></div>
        <div style={css('position:relative;width:100%;max-width:440px;background:var(--color-neutral-100);border-radius:28px;padding:40px 36px 32px;box-shadow:var(--shadow-lg);display:flex;flex-direction:column;gap:22px;')}>
          <div style={css('display:flex;flex-direction:column;gap:6px;')}>
            <div style={css('font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--color-accent-700);font-weight:700;')}>HOUZS Venture</div>
            <h1 style={css('margin:0;font-family:var(--font-heading);font-weight:var(--font-heading-weight);font-size:34px;line-height:1.1;')}>Sales &amp; Marketing Report</h1>
          </div>
          {children}
        </div>
      </div>
    </div>
  )
}
