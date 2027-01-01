import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { savePicture } from './saved'

// 2027-01-02 — Loo: "i need have button to download, so that they can edit more detail". On a computer a file; on a phone its share sheet, the way into its photos.

const jpg = new Blob(['x'], { type: 'image/jpeg' })
const pressed: { href: string; name: string }[] = []
const share = vi.fn()
const phone = (is: boolean) => {
  vi.stubGlobal('matchMedia', () => ({ matches: is }))
  Object.assign(navigator, { canShare: () => true, share })
}

beforeEach(() => {
  pressed.length = 0
  share.mockReset()
  URL.createObjectURL = () => 'blob:it'
  URL.revokeObjectURL = () => undefined
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { pressed.push({ href: this.href, name: this.download }) })
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('a picture the page made', () => {
  it('on a computer it is downloaded, under its name', async () => {
    phone(false)
    await savePicture(jpg, 'KABBIN photo 1.jpg')
    expect([pressed, share.mock.calls.length]).toEqual([[{ href: 'blob:it', name: 'KABBIN photo 1.jpg' }], 0])
  })
  it('on a phone it goes through the share sheet; closed without a choice, nothing more happens', async () => {
    phone(true)
    share.mockResolvedValueOnce(undefined).mockRejectedValueOnce(Object.assign(new Error('closed'), { name: 'AbortError' }))
    await savePicture(jpg, 'a.jpg')
    await savePicture(jpg, 'a.jpg')
    expect([share.mock.calls.map(c => c[0].files[0].name), pressed]).toEqual([['a.jpg', 'a.jpg'], []])
  })
  it('a phone that refuses the sheet, for the press was too long ago, downloads it after all', async () => {
    phone(true)
    share.mockRejectedValueOnce(Object.assign(new Error('no'), { name: 'NotAllowedError' }))
    await savePicture(jpg, 'a.jpg')
    expect(pressed.length).toBe(1)
  })
})
