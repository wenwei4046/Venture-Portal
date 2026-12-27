'use client'

import { useState } from 'react'

/** A price in ringgit: figures alone, as they are typed. Nothing typed here, it shows what stands without it (`asks`: the POS's);
 * taken out, that again. */
export default function PriceField({ price, asks = null, hint, low = false, title, onPrice }: {
  price: number | null
  asks?: number | null
  /** What stands in it while there is neither. */
  hint: string
  low?: boolean
  title?: string
  onPrice: (price: number | null) => void
}) {
  const [typed, setTyped] = useState<string | null>(null)
  const stands = price ?? asks
  return (
    <label title={title}>
      RM{' '}
      <input
        inputMode="decimal" maxLength={10} aria-label="Price in RM" placeholder={hint} aria-invalid={low || undefined}
        value={typed ?? (stands === null ? '' : stands.toLocaleString('en-MY', { maximumFractionDigits: 2 }))}
        onChange={e => { const [t] = /^\d{0,6}(\.\d{0,2})?/.exec(e.target.value.replace(/[^\d.]/g, ''))!; setTyped(t); onPrice(t && t !== '.' ? Number(t) : null) }}
        onBlur={() => setTyped(null)}
      />
    </label>
  )
}
