import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ProductDoc, Shot } from '@/lib/marketing/stories'
import { DropHost } from '../frame/Drop'
import PhotosTab from './PhotosTab'

vi.mock('@/lib/storage/browser', () => ({ fileRoute: (b: string, p: string) => `/files/${b}/${p}` }))
afterEach(cleanup)

// 2027-01-02 — Lead View's AI Agent sends a customer what a chat can take, and Marketing sees here which files it cannot.
it('a video or a photo too large for a chat says so, and the others say nothing', () => {
  const shot = (id: string, more: Partial<Shot>): Shot => ({ id, path: `product/a/${id}`, mime: 'video/mp4', size: 1_000_000, name: `${id}.mp4`, ...more })
  const photos = [shot('p0', { mime: 'image/jpeg', name: 'face.jpg' }), shot('p1', { size: 30_000_000 }), shot('p2', {}), shot('p3', { mime: 'image/png', size: 9_000_000 }), shot('p4', { mime: 'image/png', size: 9_000_000, preview: 'product/a/p4-small' }), shot('p5', { size: undefined })]
  const d = { photos, face: photos[0], typed: false } as unknown as ProductDoc
  render(<DropHost at="/"><PhotosTab d={d} can put={vi.fn()} cut={vi.fn()} onFiles={vi.fn()} onLibrary={vi.fn()} busy={false} /></DropHost>)
  const tiles = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5'].map(id => document.querySelector<HTMLElement>(`[data-photo="${id}"]`)!)
  expect(tiles.map(t => t.textContent)).toEqual(['Main', 'Over 25 MB', '', 'Over 8 MB', '', ''])
  expect(tiles.slice(0, 3).map(t => t.title)).toEqual(['face.jpg', 'p1.mp4. Over 25 MB: too large to be sent to a customer in a chat', 'p2.mp4'])
  expect(screen.getByRole('button', { name: 'Video 2, over 25 MB: too large for a chat' })).toBe(tiles[1])
})
