import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { missingWork, type FormField } from '@/lib/marketing/tasks'
import FieldSettings from './FieldSettings'

afterEach(cleanup)

// 2026-12-27: a quick task's table is asked for as its other fields are — its settings still read *Required* off.
it('Required reads what the stage will ask for — a table too, until it is switched off', () => {
  const table: FormField = { label: 'Shot list', type: 'Table', cols: [{ name: 'Visual', type: 'Text' }] }
  const change = vi.fn()
  const asks = (f: FormField) => missingWork([f, { label: 'Hook', type: 'Text', req: false }], { notes: '', links: [], vals: {}, files: [] })
  const { rerender } = render(<FieldSettings field={table} lists={{}} hasPic={false} onChange={change} />)
  const on = () => screen.getByRole('switch', { name: 'Required' }).getAttribute('aria-checked')
  expect([on(), asks(table)]).toEqual(['true', ['Shot list']])
  fireEvent.click(screen.getByRole('switch', { name: 'Required' }))
  expect(change).toHaveBeenCalledExactlyOnceWith({ ...table, req: false })
  rerender(<FieldSettings field={{ ...table, req: false }} lists={{}} hasPic={false} onChange={change} />)
  expect([on(), asks({ ...table, req: false })]).toEqual(['false', []])
})
