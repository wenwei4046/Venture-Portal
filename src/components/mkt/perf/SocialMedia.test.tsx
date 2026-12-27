import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { Net, PostOn, Social, SocialGap, SocialPost } from '@/lib/marketing/social'
import { WithLink } from '@/test/next-link'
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
const asked = (net: Net, brand: Social['asked'][number]['brand'], at: number | null = READ, late = false) => ({ net, brand, at, late })
const SOCIAL: Social = {
  from: '2026-10-01', refused: [], gaps: [], asked: [asked('facebook', CAR), asked('instagram', CAR), asked('facebook', HOME), asked('instagram', HOME)], tasksMissing: false, readAt: READ, posts: POSTS,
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

// 27 Dec 2026, the user's own test: Meta was busy, the views fell from 55,892 to 15,246 and the page said ↓47%.
describe('a platform that did not answer', () => {
  const DEC = { from: '2026-12-01', to: TODAY }
  const gone = (brand: SocialGap['brand'], days = DEC, what: string[] = []): SocialGap => ({ net: 'instagram', brand, of: brand?.name ?? '', ...days, what })
  const BUSY = '@carres, @2990: Meta says it is busy — try again in a few minutes.'
  const less = (of: string[]) => POSTS.map(p => ({ ...p, on: Object.fromEntries(Object.entries(p.on).filter(([k]) => k !== 'instagram' || !of.includes(p.brand.code))) }))
  const LOST: Social = { ...SOCIAL, refused: [BUSY], posts: less(['CAR', '2990']), gaps: [gone(CAR), gone(HOME)], asked: SOCIAL.asked.map(a => (a.net === 'instagram' ? { ...a, at: null } : a)) }
  const line = (name: string) => within(screen.getAllByRole('row').find(r => r.textContent?.startsWith(name)) as HTMLElement).getAllByRole('cell').map(c => c.textContent)
  it('a brand of which nothing came has not posted nothing', async () => {
    const all = (['facebook', 'instagram'] as const).map(net => ({ ...gone(CAR), net }))
    await draw({ ...SOCIAL, refused: [BUSY], posts: POSTS.filter(p => p.brand.code !== 'CAR'), gaps: all })
    await press(screen.getByTitle('Brand'))
    await press(within(screen.getByRole('listbox')).getByRole('option', { name: /Carres/ }))
    expect(screen.getByText('Meta gave no posts')).toBeInTheDocument()
    expect(screen.queryByText('No posts')).toBeNull()
  })
  it('is named beside every sum it is missing from, and no rise or fall is said', async () => {
    await draw(LOST)
    expect(tiles().map(t => [t.querySelector('b')?.textContent, t.querySelector('small')?.textContent])).toEqual([
      ['400', 'without Instagram'], ['200', 'without Instagram'], ['20', 'without Instagram'], ['–', '1,590 in all'], ['2', 'without Instagram'],
    ])
    expect(tiles()[0].title).toBe(BUSY)
    expect(screen.getByRole('img', { name: /8 Dec.*: 300 without Instagram/ })).toBeInTheDocument()
    expect(screen.getByText('without 1 – 10 Dec')).toBeInTheDocument()
    expect(line('Instagram').slice(1)).toEqual(['–', '–', '–', '–', '–', '300', 'No answer'])
    expect(line('Facebook').at(-1)).toBe('7:10 pm')
    await press(screen.getByRole('button', { name: 'Instagram is missing' }))
    expect(screen.getByRole('status')).toHaveTextContent(BUSY)
    // Facebook alone is whole, and so are its days before.
    await press(within(screen.getByRole('group', { name: 'Platform' })).getByRole('button', { name: 'Facebook' }))
    expect(tiles()[0].querySelector('small')).toHaveTextContent('200 a postdown 20%')
  })
  it('of one brand alone: that brand is named, the other’s figures are whole', async () => {
    await draw({ ...LOST, posts: less(['2990']), gaps: [gone(HOME)] })
    expect(tiles()[0]).toHaveTextContent('600without 2990 Home on Instagram')
    await press(screen.getByTitle('Brand'))
    await press(within(screen.getByRole('listbox')).getByRole('option', { name: /Carres/ }))
    expect(tiles()[0]).toHaveTextContent('300150 a postdown 40%')
    expect(screen.queryByRole('button', { name: /missing/ })).toBeNull()
  })
  it('missing from the days before alone: nothing is held against them', async () => {
    await draw({ ...SOCIAL, refused: [BUSY], gaps: [gone(CAR, { from: '2026-11-01', to: '2026-11-30' }), gone(HOME, { from: '2026-11-01', to: '2026-11-30' })] })
    expect(tiles()[0]).toHaveTextContent('1,200400 a post')
    expect(tiles()[0].textContent).not.toContain('%')
    expect(screen.getByRole('button', { name: 'Instagram is missing, 1 – 30 Nov' })).toBeInTheDocument()
  })
  it('stands as it said it last, with its hour: the sums are whole', async () => {
    const then = Date.parse('2026-12-10T08:50:00Z')
    await draw({ ...SOCIAL, refused: [BUSY], readAt: then, asked: SOCIAL.asked.map(a => (a.net === 'instagram' ? { ...a, at: then, late: true } : a)) })
    expect(tiles()[0]).toHaveTextContent('1,200400 a postup 140%')
    expect(screen.getByRole('button', { name: 'Instagram as of 4:50 pm' })).toBeInTheDocument()
    expect([line('Instagram').at(-1), line('Facebook').at(-1)]).toEqual(['4:50 pm', '7:10 pm'])
  })
  it('a figure it never gives of a platform is in neither: named, and still held against the days before', async () => {
    const what = ['views', 'reach']
    const posts = POSTS.map(p => ({ ...p, on: { ...p.on, ...(p.on.instagram ? { instagram: { ...p.on.instagram, views: null, reach: null } } : {}) } }))
    await draw({ ...SOCIAL, refused: [NO], posts, gaps: [CAR, HOME].flatMap(b => [gone(b, DEC, what), gone(b, { from: '2026-11-01', to: '2026-11-30' }, what)]) })
    expect(tiles()[0]).toHaveTextContent('400without Instagramdown 20%')
    expect(tiles()[2].querySelector('small > span')).toHaveTextContent('of views')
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
    const then = Date.parse('2026-12-08T11:10:00Z')
    await draw({ ...SOCIAL, refused: [NO], readAt: then, asked: SOCIAL.asked.map(a => ({ ...a, at: then })) })
    expect(within(screen.getAllByRole('row').find(r => r.textContent?.startsWith('Facebook')) as HTMLElement).getAllByRole('cell').at(-1)).toHaveTextContent('8 Dec')
    await press(screen.getByRole('button', { name: /Read the numbers again/ }))
    expect(again).toHaveBeenLastCalledWith({ past: true })
  })
})

// His point 10, 27 Dec 2026: the database stood still, and the page with it — no link moved until *Read again* had its answer.
describe('read again, while the database does not answer', () => {
  const props = (over: Partial<SocialProps> = {}): SocialProps => ({ days: { from: '2026-12-01', to: TODAY }, today: TODAY, first: '2026-07-01', span: { from: '2026-10-01', to: TODAY }, gone: null, read: Promise.resolve({ at: READ, missing: false }), onAgain: again, post: '', social: Promise.resolve(SOCIAL), ...over })
  const page = (p: SocialProps) => <WithLink to="/marketing/performance"><DropHost><SocialMedia {...p} /></DropHost></WithLink>
  const button = () => screen.getByTitle<HTMLButtonElement>('Read the numbers again')
  const open = async () => {
    window.history.replaceState(null, '', '/marketing/performance/social')
    const drawn = await act(async () => render(page(props())))
    return (over: Partial<SocialProps>) => act(async () => { drawn.rerender(page(props(over))) })
  }
  beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) })
  afterEach(() => { vi.useRealTimers() })
  const never = () => { again.mockImplementationOnce(() => new Promise(() => undefined)) }
  const later = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

  it('a link pressed meanwhile moves at once', async () => {
    never()
    await open()
    await press(button())
    expect(button()).toBeDisabled()
    await press(screen.getByRole('button', { name: 'Another page' }))
    expect(screen.getByLabelText('Address')).toHaveTextContent('/marketing/performance')
  })
  it('has an end: it is said, what was there stands, and it can be pressed again', async () => {
    never()
    const arrive = await open()
    await press(button())
    await later(39_900)
    expect(screen.queryByText('Could not be read again')).toBeNull()
    await later(200)
    expect(screen.getByRole('status')).toHaveTextContent('Could not be read again')
    expect([tiles()[0].querySelector('b')?.textContent, button().disabled]).toEqual(['1,200', false])
    // The answer comes after all: its numbers take the place, and nothing is said any more.
    await arrive({ read: Promise.resolve({ at: READ + 60_000, missing: false }), social: Promise.resolve({ ...SOCIAL, posts: POSTS.slice(0, 1) }) })
    expect(screen.queryByText('Could not be read again')).toBeNull()
    expect(tiles()[0].querySelector('b')).toHaveTextContent('100')
  })
  it('is under way until the page with the new numbers is in, not only until it was answered', async () => {
    const arrive = await open()
    await press(button())
    await later(1_000)
    expect(button()).toBeDisabled()
    await arrive({ read: Promise.resolve({ at: READ + 60_000, missing: false }), social: Promise.resolve(SOCIAL) })
    expect(button()).toBeEnabled()
    await later(60_000)
    expect(screen.queryByText('Could not be read again')).toBeNull()
  })
  it('refused, it says so at once and the page stays', async () => {
    again.mockRejectedValueOnce(new Error('no answer'))
    await open()
    await press(button())
    expect(screen.getByRole('status')).toHaveTextContent('Could not be read again')
    expect(tiles()[0].querySelector('b')).toHaveTextContent('1,200')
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
