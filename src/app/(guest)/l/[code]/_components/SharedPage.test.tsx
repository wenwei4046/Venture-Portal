import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { sharedFromRow } from '@/lib/marketing/share'
import SharedPage from './SharedPage'

// 2026-10-23 — ⑥-3: a Library share link's page — closed, a folder's files, one file, view only. Since 2026-12-27 it wears
// the background, the logo and the colour of the company's page in the Library, shows the small pictures, lists the files of
// the folders in a folder under their names, and opens a link kept there.

const CODE = '0123456789abcdef0123456789abcdef'
const [A, B, C, D] = [1, 2, 3, 4].map(n => `30000000-0000-4000-8000-00000000000${n}`)
const row = (over: Record<string, unknown> = {}) => sharedFromRow({
  kind: 'folder', name: 'Christmas 2026', folder: 'Christmas 2026', download: true, expires: '2026-10-31T02:22:00Z',
  sub: { name: 'Carres', code: 'CAR', dot: 'rgb(206 38 84)', client: false, profile: { avatar_path: 'brand/k/logo.webp', banner_path: 'library/k/look~.webp', at: 62 } },
  files: [
    { id: A, name: 'Showroom', ext: 'JPG', size: 1153434, mime: 'image/jpeg', in: '', pic: true },
    { id: B, name: 'Logo pack', ext: 'ZIP', size: 20971520, mime: 'application/zip', in: '' },
    { id: C, name: 'Reel', ext: 'MP4', size: 9437184, mime: 'video/mp4', in: 'Posters', pic: true },
    { id: D, name: 'Footage', ext: 'LINK', in: 'Posters', url: 'https://drive.google.com/x' },
  ],
  ...over,
})
const src = (name: string) => screen.getByRole('img', { name }).getAttribute('src')
afterEach(cleanup)

describe('a share link’s page', () => {
  it('says only that a closed link is closed', () => {
    render(<SharedPage code={CODE} page={null} />)
    expect(screen.getByRole('heading', { name: 'This link is closed' })).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('wears the company’s page, and lists a folder’s files — small pictures, never the originals', () => {
    render(<SharedPage code={CODE} page={row()} />)
    const top = document.querySelector('header')!
    expect([...top.querySelectorAll('img')].map(i => i.getAttribute('src'))).toEqual([`/l/${CODE}/b/banner`, `/l/${CODE}/b/avatar`])
    expect(within(top).getByText('Carres')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Christmas 2026' })).toBeTruthy()
    expect([screen.getByText('4 files'), screen.getByText('Expires Sat 31 Oct, 10:22')].length).toBe(2)
    expect(src('Showroom')).toBe(`/l/${CODE}/f/${A}?small=1`)
    expect(document.querySelector('video')?.getAttribute('poster')).toBe(`/l/${CODE}/f/${C}?small=1`)
    expect(screen.getByRole('link', { name: 'Download Logo pack' }).getAttribute('href')).toBe(`/l/${CODE}/f/${B}?download=1`)
    expect(screen.getByText('ZIP')).toBeTruthy()
  })

  it('the folders in it by their names; a link kept there opens where it points', () => {
    render(<SharedPage code={CODE} page={row()} />)
    const posters = screen.getByRole('heading', { name: 'Posters' }).closest('section')!
    expect(within(posters).getByRole('link', { name: 'Open Footage' }).getAttribute('href')).toBe('https://drive.google.com/x')
    expect(within(posters).getByText('Google Drive')).toBeTruthy()
    expect(within(posters).queryByText('Showroom')).toBeNull()
  })

  it('a company without a logo or a background: the mark it came with, else its word, on its colour', () => {
    const { unmount } = render(<SharedPage code={CODE} page={row({ sub: { name: 'Carres', code: 'CAR', dot: 'rgb(206 38 84)' } })} />)
    expect(document.querySelector('header img')?.getAttribute('src')).toBe('/mkt/co/car.png')
    unmount()
    render(<SharedPage code={CODE} page={row({ sub: { name: 'Lumen Café', code: 'LUME', dot: 'rgb(20 142 152)' } })} />)
    expect([document.querySelector('header img'), screen.getByText('Lumen').textContent]).toEqual([null, 'Lumen'])
  })

  it('without Allow download: View only, nothing to save', () => {
    render(<SharedPage code={CODE} page={row({ download: false })} />)
    expect(screen.getByText('View only')).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Download/ })).toBeNull()
  })

  it('one file: shown large, itself, with its Download', () => {
    render(<SharedPage code={CODE} page={row({ kind: 'file', name: 'Showroom', files: [{ id: A, name: 'Showroom', ext: 'JPG', size: 1153434, mime: 'image/jpeg', pic: true }] })} />)
    expect(screen.getByRole('heading', { name: 'Showroom' })).toBeTruthy()
    expect(src('Showroom')).toBe(`/l/${CODE}/f/${A}`)
    expect(screen.getByRole('link', { name: 'Download' }).getAttribute('href')).toBe(`/l/${CODE}/f/${A}?download=1`)
    expect(screen.getByText('JPG · 1.1 MB')).toBeTruthy()
  })
})
