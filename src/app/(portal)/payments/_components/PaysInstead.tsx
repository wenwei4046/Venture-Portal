import { insteadWords, type Asked } from '@/lib/payment-requests/instead'
import c from './create.module.css'

// A PV that pays something else than its requests ask for (2026-12-27): what, against what they say now. It is saved with a yes to
// just that; another figure typed after it wants another.
export function PaysInstead({ asked, pays, yes, onYes, disabled = false }: { asked: Asked; pays: Asked; yes: boolean; onYes: (yes: boolean) => void; disabled?: boolean }) {
  return (
    <label className={c.instead}>
      <input type="checkbox" checked={yes} disabled={disabled} onChange={(e) => onYes(e.target.checked)} />
      {insteadWords(asked, pays)}
    </label>
  )
}
