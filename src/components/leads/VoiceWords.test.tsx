import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import VoiceWords from './VoiceWords'

const draw = (label: string, words = '') => render(<VoiceWords voice={{ label, words }} />).container
describe('a voice note’s words under it', () => {
  it('a word that was not heard for sure is marked, the rest is plain', () => {
    const c = draw('ok', '我要⟦两个⟧人坐的 sofa')
    expect(c.textContent).toBe('我要两个?人坐的 sofa')
    expect([...c.querySelectorAll('[title="Not heard for sure"]')].map(x => x.textContent)).toEqual(['两个?'])
  })
  it('one that is hard to hear as a whole, one with nothing in it, and one nobody could write down say so', () => {
    expect(draw('unclear', '⟦hm⟧').textContent).toBe('hm?Hard to hear')
    expect(draw('empty').textContent).toBe('Nothing said')
    expect(draw('failed').textContent).toBe('Not written down')
  })
  it('nothing is drawn while it is being written down, nor of one nobody has listened to', () => {
    for (const label of ['wait', 'busy']) expect(draw(label).innerHTML).toBe('')
    expect(render(<VoiceWords voice={null} />).container.innerHTML).toBe('')
  })
})
