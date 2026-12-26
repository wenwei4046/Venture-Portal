import type { ComponentProps } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

// 2026-12-27 — My Space's three views (note 02) on one toggle: on the page itself the first two are drawn at once, on Home
// they lead there; either way the thumb goes where one pressed, before the page has come, and the choice is kept.

vi.mock('next/link', () => ({
  default: ({ onNavigate, ...p }: ComponentProps<'a'> & { onNavigate?: () => void }) => <a {...p} onClick={e => { e.preventDefault(); if (!e.ctrlKey) onNavigate?.() }} />,
}))

import SpaceTools, { keepBy, seenBy } from './SpaceTools'

const thumb = () => (document.querySelector('[role=group] > i') as HTMLElement).style.transform
afterEach(() => { cleanup(); keepBy('lane') })

it('on Home the first two lead to the lanes and the weeks, and what was picked opens', () => {
  render(<SpaceTools at="home" />)
  expect(screen.getAllByRole('link').map(a => [a.getAttribute('title'), a.getAttribute('href'), a.getAttribute('aria-current')])).toEqual([
    ['By status', '/marketing', null], ['By week', '/marketing', null], ['Home', '/marketing?home=1', 'page'],
  ])
  expect(thumb()).toBe('translateX(80px)')
  // In a window of its own it changes nothing here.
  fireEvent.click(screen.getByRole('link', { name: 'By week' }), { ctrlKey: true })
  expect([thumb(), seenBy('lane')]).toEqual(['translateX(80px)', 'lane'])
  fireEvent.click(screen.getByRole('link', { name: 'By week' }))
  expect([thumb(), seenBy('lane'), document.cookie.includes('vp-mkt-space=week')]).toEqual(['translateX(40px)', 'week', true])
})

it('on the page itself they are pressed; Home is a page of its own', () => {
  const pick = vi.fn()
  render(<SpaceTools at="lane" onPick={pick} />)
  expect(screen.getAllByRole('button').map(b => [b.title, b.getAttribute('aria-pressed')])).toEqual([['By status', 'true'], ['By week', 'false']])
  fireEvent.click(screen.getByRole('button', { name: 'By week' }))
  expect(pick).toHaveBeenCalledExactlyOnceWith('week')
  fireEvent.click(screen.getByRole('link', { name: 'Home' }))
  expect(thumb()).toBe('translateX(80px)')
})
