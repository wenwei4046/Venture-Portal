import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { MktSub } from '@/lib/marketing/board'
import SubsMenu from './SubsMenu'

const subs = [{ id: 'a', name: 'Carres', dot: 'x' }, { id: 'b', name: 'Hookka', dot: 'y' }] as unknown as MktSub[]
function Box() {
  const [v, set] = useState<string[]>([])
  return <SubsMenu subs={subs} picked={v} onPick={set} />
}

describe('the Calendar’s subsidiaries', () => {
  it('one dropdown: any number ticked, All clears them, Escape closes', () => {
    render(<Box />)
    expect(screen.queryByRole('checkbox')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /All subsidiaries/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: 'Carres' }))
    expect(screen.getByRole('button', { name: /Carres/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hookka' }))
    expect(screen.getByRole('button', { name: /2 subsidiaries/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('checkbox', { name: 'All subsidiaries' }))
    expect(screen.getByRole('button', { name: /All subsidiaries/ })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('checkbox')).toBeNull()
  })
})
