import { describe, expect, it } from 'vitest'
import { faqCat, pbCat } from './agent-page'

describe('the left lists', () => {
  it('sorts fixed answers by their words', () => {
    expect(['Can I pay by instalments?', 'Do you deliver to Penang?', 'What colours does the sofa bed come in?'].map(faqCat)).toEqual(['pay', 'del', 'prod'])
  })
  it('sorts the playbook by its names', () => {
    expect(['Too expensive', 'Not sure which one', 'Let me think about it'].map(pbCat)).toEqual(['price', 'choose', 'hes'])
  })
})
