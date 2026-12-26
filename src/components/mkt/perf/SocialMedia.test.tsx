import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { PostOn, Social, SocialPost } from '@/lib/marketing/social'
import { DropHost } from '../frame/Drop'
import SocialMedia, { type SocialProps } from './SocialMedia'

// Performance › Social Media (2026-12-27 — note 13): what the brands posted and what people did, on Facebook and Instagram;
// one post in a window, platform by platform. The counting is lib/marketing/social.test.ts. "Today" is 10 December.

const router = vi.hoisted(() => ({ replace: vi.fn(), refresh: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', async () => (await import('@/test/mkt-address')).navigation(router))

const TODAY = '2026-12-10'
const CAR = { code: 'CAR', name: 'Carres' }
const HOME = { code: '2990', name: '2990 Home' }
const on = (views: number | null, likes: number | null, over: Partial<PostOn> = {}): PostOn => ({ id: 'x', page: '', url: 'https://www.facebook.com/1/posts/2', views, reach: views && views / 2, likes, comments: likes && 1, shares: 1, saves: null, ...over })
const post = (id: string, over: Partial<SocialPost> = {}): SocialPost => ({ id, day: '2026-12-04', title: `Post ${id}`, kind: 'photo', brand: CAR, photo: null, track: null, code: null, link: null, on: {}, ...over })
const POSTS = [
  post('sofa', { track: 'TSK-CAR-2612-004', on: { facebook: on(100, 8) } }),
  post('bed', { day: '2026-12-08', brand: HOME, kind: 'reel', on: { facebook: on(300, 8), instagram: on(600, 38, { url: 'https://www.instagram.com/p/abc' }) } }),
  post('week', { day: '2026-12-09', kind: 'deck', on: { instagram: on(200, 3) } }),
  post('before', { day: '2026-11-04', on: { facebook: on(500, 1) } }),
]
const READ = Date.parse('2026-12-10T11:10:00Z')
const SOCIAL: Social = {
  from: '2026-10-01', refused: [], tasksMissing: false, readAt: READ, posts: POSTS,
  crowds: [{ net: 'facebook', brand: CAR, n: 1200 }, { net: 'instagram', brand: CAR, n: 300 }, { net: 'facebook', brand: HOME, n: 90 }, { net: 'instagram', brand: HOME, n: null }],
}
const NO = 'Carres: views need read_insights'

const again = vi.fn(async (_: { past: boolean }) => undefined)
const draw = async (social: Social = SOCIAL, over: Partial<SocialProps> = {}, at = '') => {
  window.history.replaceState(null, '', `/marketing/performance/social${at}`)
  const props: SocialProps = { days: { from: '2026-12-01', to: TODAY }, today: TODAY, first: '2026-07-01', span: { from: '2026-10-01', to: TODAY }, gone: null, read: Promise.resolve({ at: READ, missing: social.refused.length > 0 }), onAgain: again, post: '', social: Promise.resolve(social), ...over }
  await act(async () => { render(<DropHost><SocialMedia {...props} /></DropHost>) })
}
const press = async (el: HTMLElement) => { await act(async () => { fireEvent.click(el, { detail: 1 }) }) }
const tiles = () => within(screen.getByRole('group', { name: 'What to look at' })).getAllByRole('button')
const see = (name: string) => press(within(screen.getByRole('group', { name: 'What to look at' })).getByRole('button', { name: new RegExp(`^${name}`) }))
/** The view's buttons and the search stand twice: on the bar, and on a phone's own line. */
const view = (name: string) => press(screen.getAllByRole('button', { name })[0])
const find = async (words: string) => { await act(async () => { fireEvent.change(screen.getAllByLabelText('Search posts')[0], { target: { value: words } }) }) }
const shown = () => [...document.querySelectorAll('button[aria-haspopup="dialog"]')].map(b => b.querySelector('span[title], span > b')?.textContent).filter(t => t?.startsWith('Post '))

beforeEach(() => {
  again.mockClear()
  Object.values(router).forEach(f => f.mockReset())
  document.cookie = 'vp-mkt-days=; max-age=0; path=/'
})
afterEach(cleanup)

describe('the five figures', () => {
  it('are of the days, on both platforms, against the days before', async () => {
    await draw()
    expect(tiles().map(t => [t.querySelector('b')?.textContent, t.querySelector('small > span')?.textContent])).toEqual([
      ['1,200', '400 a post'], ['600', 'Added up by post'], ['65', '5.4% of views'], ['–', '1,590 in all'], ['3', '4 on 2 platforms'],
    ])
    expect(tiles()[0]).toHaveTextContent('up 140%')
  })
  it('say that Meta does not count who came since: a dash, and why', async () => {
    await draw()
    expect(tiles()[3].title).toBe('Meta says how many follow today, not how many came in these days')
    await see('New followers')
    expect(within(screen.getByRole('region', { name: 'New followers by day' })).queryByRole('img')).toBeNull()
    const crowd = within(screen.getByRole('region', { name: 'Followers' }))
    expect(crowd.getByText('Facebook').closest('p')).toHaveTextContent('Facebook1,290')
  })
  it('are drawn over time and by type when pressed', async () => {
    await draw()
    expect(screen.getByRole('img', { name: /4 Dec.*: 100, .*8 Dec.*: 900, .*9 Dec.*: 200/ })).toBeInTheDocument()
    const kinds = () => [...screen.getByRole('region', { name: /by type/i }).querySelectorAll('p')].map(p => p.textContent)
    expect(kinds()).toEqual(['Reel900', 'Carousel200', 'Photo100'])
    await see('Posts')
    expect(screen.getByRole('region', { name: 'Posts by day' })).toBeInTheDocument()
    expect(kinds()).toEqual(['Reel1', 'Carousel1', 'Photo1'])
  })
  it('are one platform’s from the buttons, or from its line below; pressed again, all of them', async () => {
    await draw()
    await press(within(screen.getByRole('group', { name: 'Platform' })).getByRole('button', { name: 'Instagram' }))
    expect(tiles()[0]).toHaveTextContent('800')
    expect(shown()).toEqual(['Post bed', 'Post week'])
    const line = screen.getAllByRole('row').find(r => r.textContent?.startsWith('Instagram')) as HTMLElement
    expect(within(line).getAllByRole('cell').slice(1, 7).map(c => c.textContent)).toEqual(['800', '2', '400', '45', '5.6%', '300'])
    await press(within(line).getByRole('button'))
    expect(tiles()[0]).toHaveTextContent('1,200')
  })
  it('are one brand’s when that is asked', async () => {
    await draw()
    await press(screen.getByTitle('Brand'))
    await press(within(screen.getByRole('listbox')).getByRole('option', { name: /2990 Home/ }))
    expect(tiles()[0]).toHaveTextContent('900')
    expect(tiles()[3]).toHaveTextContent('90 in all')
    expect(shown()).toEqual(['Post bed'])
  })
})

describe('what Meta does not give', () => {
  const bare: Social = { ...SOCIAL, refused: [NO], posts: POSTS.map(p => ({ ...p, on: Object.fromEntries(Object.entries(p.on).map(([k, c]) => [k, { ...c, views: null, reach: null, ...(k === 'facebook' ? { likes: null, comments: null } : {}) }])) })) }
  it('is a dash with its reason, and the page opens on the first figure there is', async () => {
    await draw(bare)
    expect([tiles()[0].textContent, tiles()[1].textContent]).toEqual(['Views–Not given', 'Reach–Not given'])
    expect(tiles()[0].title).toBe(NO)
    expect(tiles().map(t => t.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true', 'false', 'false'])
    expect(shown()[0]).toBe('Post bed')
    await press(screen.getByRole('button', { name: 'Not everything came from Meta' }))
    expect(screen.getByRole('status')).toHaveTextContent(NO)
  })
  it('a platform’s line reads as not known, never as nobody', async () => {
    await draw(bare)
    const line = screen.getAllByRole('row').find(r => r.textContent?.startsWith('Facebook')) as HTMLElement
    expect(within(line).getAllByRole('cell').slice(1, 7).map(c => c.textContent)).toEqual(['–', '2', '–', '–', '–', '1,290'])
  })
  it('nothing at all: why', async () => {
    await draw({ ...SOCIAL, posts: [], crowds: [], refused: [NO] })
    expect(screen.getByText('Meta gave no posts').title).toBe(NO)
    cleanup()
    await draw({ ...SOCIAL, posts: [], crowds: [] })
    expect(screen.getByText('No posts')).toBeInTheDocument()
  })
  it('Marketing’s own tasks that could not be read are said apart: the posts are Meta’s and stand', async () => {
    await draw({ ...SOCIAL, tasksMissing: true })
    await press(screen.getByRole('button', { name: 'Marketing’s tasks could not be read' }))
    expect(screen.getByRole('status')).toHaveTextContent('Which task made a post is not said until they can be read again')
    expect(shown()).toHaveLength(3)
    expect(screen.queryByRole('button', { name: 'Not everything came from Meta' })).toBeNull()
  })
  it('days an address of before asked for that are no longer read', async () => {
    await draw(SOCIAL, { gone: '1 – 31 May' })
    expect(screen.getByRole('button', { name: '1 – 31 May is no longer read' })).toBeInTheDocument()
  })
})

describe('when it was read', () => {
  it('is when Meta was asked, in the bar and beside each platform; pressed, Meta is asked again', async () => {
    await draw()
    const line = screen.getAllByRole('row').find(r => r.textContent?.startsWith('Facebook')) as HTMLElement
    expect(within(line).getAllByRole('cell').at(-1)).toHaveTextContent('7:10 pm')
    await press(screen.getByRole('button', { name: 'Read at 7:10 pm. Read the numbers again' }))
    expect(again).toHaveBeenCalledExactlyOnceWith({ past: false })
    cleanup()
    // Something was refused: what is over is asked for too.
    await draw({ ...SOCIAL, refused: [NO], readAt: Date.parse('2026-12-08T11:10:00Z') })
    expect(within(screen.getAllByRole('row').find(r => r.textContent?.startsWith('Facebook')) as HTMLElement).getAllByRole('cell').at(-1)).toHaveTextContent('8 Dec')
    await press(screen.getByRole('button', { name: /Read the numbers again/ }))
    expect(again).toHaveBeenLastCalledWith({ past: true })
  })
})

describe('the posts', () => {
  const heads = () => screen.getAllByRole('columnheader').filter(h => h.getAttribute('aria-sort') === 'descending').map(h => h.textContent)
  it('as a list, by the figure that is pressed', async () => {
    await draw()
    await view('Posts, list')
    expect(screen.queryByRole('group', { name: 'What to look at' })).toBeNull()
    expect([heads(), shown()]).toEqual([['Views'], ['Post bed', 'Post week', 'Post sofa']])
    await press(screen.getByRole('button', { name: 'Rate' }))
    expect([heads(), shown()]).toEqual([['Rate'], ['Post sofa', 'Post bed', 'Post week']])
  })
  it('as cards, in the order asked for', async () => {
    await draw()
    await view('Posts, cards')
    await press(screen.getByTitle('Order'))
    await press(within(screen.getByRole('listbox')).getByRole('option', { name: 'Newest' }))
    expect(shown()).toEqual(['Post week', 'Post bed', 'Post sofa'])
  })
  it('are searched from any view: the cards that say it', async () => {
    await draw()
    await find('reel')
    expect(shown()).toEqual(['Post bed'])
    expect(screen.getByRole('heading', { level: 2, name: '1 post' })).toBeInTheDocument()
    await find('tsk-car-2612-004')
    expect(shown()).toEqual(['Post sofa'])
    await view('Overview')
    expect(shown()).toHaveLength(3)
  })
  it('one the portal alone knows says so, and leads to where it stands', async () => {
    await draw({ ...SOCIAL, posts: [post('tok', { link: 'https://www.tiktok.com/@c/video/1' })] })
    await press(screen.getByRole('button', { name: /Post tok/ }))
    const box = within(screen.getByRole('dialog', { name: 'Post tok' }))
    expect(box.getByText(/Meta gave no figures for it/)).toBeInTheDocument()
    expect(box.getByRole('link', { name: 'Open the post' })).toHaveAttribute('href', 'https://www.tiktok.com/@c/video/1')
  })
})

describe('one post', () => {
  it('platform by platform, each leading there; Esc closes it and gives the focus back', async () => {
    await draw()
    const card = screen.getByRole('button', { name: /Post bed/ })
    card.focus()
    await press(card)
    const box = within(screen.getByRole('dialog', { name: 'Post bed' }))
    expect(box.getAllByRole('link').map(l => [l.textContent, l.getAttribute('href')])).toEqual([['Instagram', 'https://www.instagram.com/p/abc'], ['Facebook', 'https://www.facebook.com/1/posts/2']])
    expect(box.getByTitle('Open on Instagram').closest('div')).toHaveTextContent('Instagram600381')
    await act(async () => { fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' }) })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(card).toHaveFocus()
  })
  it('that a link leads to is open at once, with the task that made it', async () => {
    await draw(SOCIAL, { post: 'sofa' }, '?post=sofa')
    const box = within(screen.getByRole('dialog', { name: 'Post sofa' }))
    expect(box.getByRole('link', { name: 'TSK-CAR-2612-004' })).toHaveAttribute('href', '/marketing/projects/TSK-CAR-2612-004')
    await press(box.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
