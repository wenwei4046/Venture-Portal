import { expect, it } from 'vitest'
import { html } from '../src/html'

it('whatever is put into a page is text; only markup made here is markup', () => {
  const words = `</textarea><script>alert("1")</script>'&`
  expect(html`<p title="${words}">${words}</p>`.markup).not.toMatch(/<script|<\/textarea|"1"/)
  expect(html`<ul>${['a<b', 'c'].map((x) => html`<li>${x}</li>`)}</ul>${null}${undefined}${false}${0}`.markup).toBe('<ul><li>a&#60;b</li><li>c</li></ul>0')
})
