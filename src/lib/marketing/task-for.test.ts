import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { linkNewTask } from './task-for'

// 2026-12-27 — New Task (note 08): what a task was made for hears of it — a campaign, minutes (note 09), a line of the billing (note 17) — each by itself.

const TASK = { id: 't1', track: 'TSK-CAR-2612-001' }
const db = (refuse: Record<string, string> = {}) => {
  const rpc = vi.fn(async (name: string) => ({ data: null, error: refuse[name] ? { message: refuse[name], code: 'P0002' } : null }))
  return { rpc, client: { rpc } as unknown as SupabaseClient }
}

describe('what a task was made for', () => {
  it('a campaign, minutes, and a product sold: each is told of the task', async () => {
    const { rpc, client } = db()
    await linkNewTask(client, TASK, { campaign: 'c1', sold: 'l1', minutes: 'm1' })
    expect(rpc.mock.calls).toEqual([
      ['mkt_campaign_link', { p_campaign: 'c1', p_kind: 'task', p_id: 't1', p_on: true }],
      ['mkt_minutes_link', { p_minutes: 'm1', p_project: 't1', p_on: true }],
      ['mkt_sold_task', { p_sold: 'l1', p_project: 't1' }],
    ])
    await linkNewTask(client, TASK, {})
    expect(rpc).toHaveBeenCalledTimes(3)
  })

  it('one refused holds the others back in nothing; what was refused is said, with the task it was for', async () => {
    const { rpc, client } = db({ mkt_campaign_link: 'That campaign is not there any more.' })
    expect(await linkNewTask(client, TASK, { campaign: 'c1', sold: 'l1' })).toEqual(['That campaign is not there any more.'])
    expect(rpc.mock.calls.map(c => c[0])).toEqual(['mkt_campaign_link', 'mkt_sold_task'])
  })

  // The line would not know its task, and *Start the rest* would make it again.
  it('nobody answered: it is told once more', async () => {
    const { rpc, client } = db()
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'fetch failed', code: '' } })
    expect(await linkNewTask(client, TASK, { sold: 'l1' })).toEqual([])
    expect(rpc.mock.calls).toEqual([['mkt_sold_task', { p_sold: 'l1', p_project: 't1' }], ['mkt_sold_task', { p_sold: 'l1', p_project: 't1' }]])
    // …nor then: said in words of our own.
    rpc.mockResolvedValue({ data: null, error: { message: 'fetch failed', code: '' } })
    expect(await linkNewTask(client, TASK, { sold: 'l1' })).toEqual(['It could not be linked.'])
  })
})
