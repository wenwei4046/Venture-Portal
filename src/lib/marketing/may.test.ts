import { describe, expect, it } from 'vitest'
import type { User } from '@/types'
import { mayNewTask } from './may'

// 2026-12-27 — who may open New Task (Marketing View v2, note 08): Marketing · Create as its page keeps it.

const user = (more: Partial<User> = {}) => ({ id: 'u', role: 'staff', permissions: ['marketing'], tabs: ['mkt.projects.view'], actions: { 'marketing.view': 'all', 'marketing.create': 'all' }, ...more }) as unknown as User

describe('who may open New Task', () => {
  it('whoever may make a task and opens the page', () => {
    expect(mayNewTask(user())).toBe(true)
    expect(mayNewTask(user({ actions: { 'marketing.view': 'all' } } as Partial<User>))).toBe(false)
    expect(mayNewTask(user({ tabs: ['mkt.calendar.view'] }))).toBe(false)
    expect(mayNewTask(user(), ['mkt.calendar.view'])).toBe(false)
  })
  it('never while viewing as somebody, nor where the page’s Create box is unticked', () => {
    expect(mayNewTask(user({ viewingAs: { id: 'x', name: 'Mei' } } as Partial<User>))).toBe(false)
    expect(mayNewTask(user({ closed: ['mkt.projects.create'] } as Partial<User>))).toBe(false)
  })
})
