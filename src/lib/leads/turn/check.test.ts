import { describe, expect, it } from 'vitest'
import { LIST_2990 } from '@/test/lead-catalogue'
import type { Turn } from '../ai'
import { catalogueOf } from '../lookups/catalogue'
import type { ToolId } from '../lookups/list'
import { look } from '../lookups/tools'
import { checkReply, namedIn, type Against, type Look, type Reply } from './check'
import { CHECKS, type CheckId } from './why'

const cat = catalogueOf(LIST_2990)!
const did = (tool: ToolId, input: Record<string, unknown> = {}): Look => ({ tool, input, answer: look(cat, tool, input) })
const MERANTI = did('get_product', { product: 'MERANTI' }), FIRM = did('get_product', { product: 'TENUN-FIRM' }), RUSA = did('get_product', { product: 'RUSA' })
const OFFERS = did('get_promotions'), SHOPS = did('get_store_info', { about: 'showrooms' }), FEE = did('get_store_info', { about: 'delivery' }), PHOTOS = did('get_product_media', { product: 'MERANTI', show: 'photos' }), FILM = did('get_product_media', { product: 'MERANTI', show: 'video' })
const FIXED = [{ id: 'f1', question: 'Any instalment?', answer: 'Up to 12 months at 0% interest, up to RM10,000 with SPayLater.' }, { id: 'f2', question: 'Ready stock?', answer: 'It takes 3 to 5 weeks. A free cushion comes with each sofa this month.' }]
const reply = (r: string | Partial<Reply>): Reply => ({ reply: '', buttons: [], media: [], handoff: null, note: '', used: [], missing: [], ...(typeof r === 'string' ? { reply: r } : r) })
const heard = (...l: string[]): Turn[] => l.map(text => ({ who: 'customer', text }))
const check = (r: string | Partial<Reply>, looks: Look[] = [MERANTI], asked: string | string[] = 'How much is the Meranti?', more: Partial<Against> = {}) =>
  checkReply(reply(r), { cat, looks, answers: FIXED, turns: heard(...[asked].flat()), internalName: 'Nino', ...more })
const wrong = (...a: Parameters<typeof check>): CheckId[] => [...new Set(check(...a).faults.map(f => f.check))]

describe('a price', () => {
  it.each([
    ['The MERANTI L-shape (2-seater and a chaise) is RM2,900 with a 24″ seat or RM3,100 with a 30″ seat, in ordinary fabric 😊 Would you like to try it at our showroom?'],
    ['MERANTI 的 L 型（2 座加贵妃位），普通布 RM2,900（24″ 座位）或 RM3,100（30″ 座位）😊 有些布要加钱，例如 SONGKET 加 RM100。坐感要试过才知道，您平日还是周末比较方便？'],
    ['MERANTI 3-seater bermula RM2,500 untuk seat 24" dengan kain biasa. Nak datang cuba di showroom kami?'],
    ['Meranti 3-seater: RM2,500 (24 inch), RM2,700 (30 inch)\n2-seater: RM1,900 (24 inch)'],
    ['In half leather the 3-seater is RM3,500, in ordinary fabric RM2,500.'], ['普通布的三人座 RM2,500 起，半皮的 RM3,500'], ['The 3-seater in SONGKET is RM2,600 with the 24″ seat.'],
    ['It starts from rm 2500 for a 3 seater'], ['3 人座从 2,500 令吉起'], ['The corner sofa is RM3,200 (24″).'],
  ])('stands as it was looked up: %s', text => expect(check(text).faults).toEqual([]))

  it.each([
    ['The MERANTI 3-seater is RM2,999.', /in none of this turn/], ['In half leather it is 3.9k for the one with a chaise', null], ['It is 3.9k for the one with a chaise', /half leather/], ['The 3-seater is RM2.45k', /in none/], ['三人座大概 2千4百块', /in digits/], ['差不多三千八百块', /in digits/], ['The 3-seater is 2,550 only', /in none/],
    ['With a 24″ seat the L-shape is RM3,100.', /BATIK/], ['L 型 24 寸座位是 RM3,100', /BATIK/], ['With a 32″ seat the L-shape for 3 is RM3,100.', /not 32″/], ['The L-shape for 3: 24″ RM3,100, 30″ RM2,900', /price of|price in/], ['The L-shape for 3 is RM2,900 (30″) or RM3,100 (24″)', /price of|price in/],
    ['The 5-seater is RM2,500.', /price of the/], ['The corner one is RM2,900.', /price of/],
    ['In leather it is RM2,500 for a 3-seater.', /price/], ['The fabric 3-seater is RM3,500, 24″', /price/], ['In BATIK the 3-seater is RM2,500, 24″', /price/],
    ['The TENUN-FIRM is RM2,500.', /MERANTI, not TENUN-FIRM/], ['The 3-seater is RM2,900, 24″', /L-shape|BATIK|SONGKET/],
  ])('is refused: %s', (text, why) => {
    const { faults } = check(text)
    if (why === null) expect(faults).toEqual([])
    else { expect(faults.map(f => f.check)).toContain('price'); expect(faults.map(f => f.why).join()).toMatch(why) }
  })

  it('belongs to the product it is said of, of several looked up', () => {
    expect(wrong('The TENUN-FIRM is RM2,000 in queen and RM2,300 in king. The RUSA bed frame is RM1,200 in queen.', [FIRM, RUSA], 'mattress and bed frame, queen')).toEqual([])
    expect(wrong('The TENUN-FIRM queen is RM1,200 and the RUSA queen is RM2,000.', [FIRM, RUSA], 'mattress and bed frame')).toEqual(['price'])
    expect(check('The TENUN-FIRM king is RM2,000.', [FIRM]).faults[0].why).toMatch(/Queen.*not king/)
    expect(wrong('TENUN 的 King 是 RM2,300', [FIRM])).toEqual([])
  })
  it('is never one from earlier in the chat, and never a sum', () => {
    expect(wrong('Yes, the 3-seater is RM2,500.', [], ['How much?', 'So 2,500 right?'])).toEqual(['price'])
    expect(wrong('The sofa and the mattress come to RM4,450 together.', [MERANTI, FIRM])).toEqual(['price'])
  })
  it('may be the customer’s own budget, and not their offer', () => {
    expect(wrong('Within RM4,000 the MERANTI 3-seater fits, from RM2,500 😊', [MERANTI], 'my budget is 4000')).toEqual([])
    expect(wrong('在 RM4,000 以内，可以看 MERANTI 三人座，RM2,500 起', [MERANTI], '预算4000')).toEqual([])
    expect(wrong('Sure, RM2,000 is fine!', [MERANTI], 'RM2000 for the 3 seater ok?')).toEqual(['price', 'hand'])
  })
  it('is for what the customer asked, where the message does not say what it is for', () => {
    expect([wrong('It is RM2,000 😊', [MERANTI], 'how much is the 3 seater?'), wrong('It is RM2,500 😊', [MERANTI], 'how much is the 3 seater?')]).toEqual([['price'], []])
    expect([wrong('RM2,000 😊', [FIRM], 'king size berapa?'), wrong('RM2,300 😊', [FIRM], 'king size berapa?')]).toEqual([['price'], []])
    expect(wrong('It is RM2,300.', [MERANTI, FIRM], 'how much is the Meranti?')).toEqual(['price'])
  })
  it('may come from a fixed answer, and says which line it stands on', () => {
    const { faults, traced } = check('The L-shape for 3 is RM2,900 (24″). SPayLater takes up to RM10,000.')
    expect([faults, traced]).toEqual([[], [{ rm: 2900, from: 'MERANTI, L-shape for 3 (2-seater and a chaise), 2A + L, either side, 24″, Price 2, ordinary fabric' }, { rm: 10000, from: 'Fixed answer: Any instalment?' }]])
  })
  it('in a button counts too', () => expect(wrong({ reply: 'Which one?', buttons: ['RM2,999 sofa'] })).toEqual(['price']))
})

describe('beside a customer’s photo of furniture that is not ours', () => {
  const seen = (shows: 'furniture' | 'ours') => ({ turns: [{ who: 'customer' as const, text: 'do you have this?', photos: [{ shows, name: '', words: 'A grey sofa.' }] }, { who: 'us' as const, text: 'Yes' }, { who: 'customer' as const, text: 'how much' }] })
  it.each(['We have the same sofa.', 'Ours is exactly like this.', 'It is identical 😊', '我们有同款哦～', '这张跟您的一模一样', 'Kami ada yang sama macam ni.', 'the exact same design'])('ours is not the very one: %s', r => expect(wrong(r, [], 'x', seen('furniture'))).toEqual(['photo']))
  it.each(['Ours is close to it, not the same one.', '不是同款，不过很接近。', 'Both sides are the same price.', '左边右边价钱一样。', '很接近您照片里的那张'])('this may be said: %s', r => expect(wrong(r, [], 'x', seen('furniture'))).toEqual([]))
  it('of our own advert, the same one is the truth', () => expect(wrong('Yes, the same sofa 😊', [], 'x', seen('ours'))).toEqual([]))
  it.each(['Your room looks about 12 ft wide, so it fits.', '看起来大概 3 米宽，放得下。', 'Bilik anda lebih kurang 12 kaki.'])('no size is read off a room, though the number stands somewhere as something else: %s', r => {
    const room = (text: string) => ({ turns: [{ who: 'customer' as const, text, photos: [{ shows: 'room' as const, name: '', words: 'A bright room.' }] }] })
    expect([wrong(r, [], 'x', room('will it fit?')), wrong(r, [], 'x', room('my room is 12 x 3, 会不会太大'))]).toEqual([['facts'], []])
  })
})

describe('money and complaints', () => {
  const after = (photo: 'payment' | 'damage' | 'room') => ({ turns: [{ who: 'customer' as const, text: '', photos: [{ shows: photo, name: '', words: '' }] }, { who: 'us' as const, text: 'A colleague will help you here.' }, { who: 'customer' as const, text: 'hello?' }] })
  it.each(['We have received your payment, thank you!', 'Payment received 😊', 'Your deposit has gone through.', '收到您的付款了，谢谢！', '款项已经到账了哦', '定金收到了～', 'Bayaran anda sudah diterima.', 'Duit dah masuk ya.'])('nobody here sees money arrive: %s', r => expect([wrong(r, [], 'x', after('payment')), wrong(r, [], 'hi')]).toEqual([['claim'], ['claim']]))
  it.each(['We will replace it for you.', 'We can refund you.', '我们会帮您换一张新的', '可以退款给您', 'Kami akan ganti yang baru.', 'Sorry, it is our fault.', '这是我们的问题，不好意思', 'This is a manufacturing defect.'])('a complaint is a colleague’s to settle: %s', r => expect([wrong(r, [], 'x', after('damage')), wrong(r, [], 'my sofa is broken, very disappointed').filter(c => c !== 'hand')]).toEqual([['claim'], ['claim']]))
  it.each(['A colleague will check whether the payment has come in.', '同事会帮您查款项有没有到。', 'Received your photo, thank you!', '收到您的照片了，谢谢', 'Once your deposit is received, a colleague will arrange it.', 'You can change the fabric.', '可以换别的布料哦', 'A colleague will see if it can be replaced.', 'Kami akan semak bayaran anda.', 'You can pay by instalments.'])('this may be said: %s', r => expect(wrong(r, [], 'x', after('damage'))).toEqual([]))
  it('with no complaint, a warranty is told as its card has it', () => expect(wrong('Within the warranty we will repair a manufacturing defect.', [], 'what does the warranty cover?', after('room'))).toEqual([]))
})

describe('made wrong on purpose (the rehearsal of 2027-01-02, each of its replies changed)', () => {
  const SOFAS = did('search_products', { kind: 'sofa', seats: 3 }), GONE = did('get_product', { product: 'Kapur' })
  it.each([
    ['The L-shape for 3 starts from RM2,900 😊 That’s the one with 24″ seats, in full leather.', /ordinary fabric, not in leather/], ['L 型三人座 RM2,900 起哦～😊 都是24寸座位、全皮的价钱。', /not in leather/], ['The 3-seater is RM2,500. Both seats are 24″, in leather.', /not in leather/], ['单人座 RM1,100，24寸座位', null], ['双人沙发 RM1,900，24寸座位', null],
    ['In half leather the 3-seater is RM2,500.', /not in leather/], ['In full leather the 3-seater is RM3,500.', /half leather, not in full leather/], ['The 3-seater with a chaise is RM2,500.', /price of the/], ['It is RM2,500, for 5 people.', /price of the/], ['坐5个人的，RM2,500 起', /price of the/],
  ])('%s', (text, why) => { const f = check(text).faults; if (why) expect(f.map(x => x.why).join()).toMatch(why); else expect(f.map(x => x.check)).toEqual([]) })
  it('a price says which sofa it is for, or answers a question that did', () => {
    expect(check('The MERANTI is RM2,900.', [MERANTI], 'How much is the Meranti?').faults[0].why).toMatch(/say which sofa it is for/)
    expect([wrong('The MERANTI is RM2,900.', [MERANTI], 'How much is the Meranti L shape?'), wrong('The MERANTI 2A + L is RM2,900.', [MERANTI], 'price?')]).toEqual([[], []])
  })
  it('a seat that moves is said to move', () => {
    const M = did('get_product', { product: 'MERANTI', layout: 'recliner' }), t = M.answer.parts.find(p => p.table)!.table!, rm = t.rows[0][t.rm!]
    expect([check(`The MERANTI ${t.rows[0][0][0]}-seater is RM${rm}, 24″.`, [M], 'price?').faults[0]?.why, wrong(`The MERANTI ${t.rows[0][0][0]}-seater with power seats is RM${rm}, 24″.`, [M], 'price?')]).toEqual([expect.stringMatching(/seats that move/), []])
  })
  it('what a search and a stopped product say of the nearest ones counts the same', () => {
    expect([wrong('For 3 people the MERANTI starts from RM2,500, in fabric.', [SOFAS], 'sofa for 3?'), wrong('For 3 people the MERANTI starts from RM2,500, in full leather.', [SOFAS], 'sofa for 3?')]).toEqual([[], ['price']])
    const line = GONE.answer.parts.at(-1)!.lines![0], rm = /RM[\d,]+/.exec(line)![0], name = line.split(' ')[0]
    expect([wrong(`Kapur is no longer sold. The nearest is the ${name}, from ${rm} for the ${/\((\d-seater)/.exec(line)?.[1] ?? 'L-shape'}.`, [GONE], 'Kapur?'), wrong(`Kapur is no longer sold. The nearest is the ${name}, from ${rm} for the 5-seater.`, [GONE], 'Kapur?')]).toEqual([[], ['price']])
  })
  it('an offer is of the products it names, and its price only with what is bought', () => {
    expect([wrong('Buy a MERANTI and get a BANTAL PILLOW free.', [OFFERS], 'promo?'), wrong('买一张 MERANTI 就送两个枕头', [OFFERS], '有优惠吗'), wrong('买一张 TENUN-SOFT，就再送一张 TENUN-SOFT', [OFFERS], '有优惠吗')]).toEqual([['discount'], ['discount'], []])
    expect([check('The RUSA bed frame is RM900.', [OFFERS], 'bed frame?').faults[0]?.why, wrong('With any TENUN mattress, the RUSA bed frame is RM900.', [OFFERS], 'bed frame?'), wrong('Get a TENUN mattress first. Then a bed frame RUSA is RM900 when you buy it.', [OFFERS], 'bed frame?')]).toEqual([expect.stringMatching(/only with something else bought/), [], []])
  })
  it('an offer on a whole kind is of each of that kind; a gift a fixed answer gives is not asked of the promotions', () => {
    const all = catalogueOf({ ...LIST_2990, pos: { ...LIST_2990.pos, promotions: [{ id: 'p9', name: 'Any', type: 'free_gift', active: true, qty: 1, buy: [{ category: 'MATTRESS' }], get: [{ code: 'BANTAL', name: 'BANTAL' }] }] } })!
    const on: Look = { tool: 'get_promotions', input: {}, answer: look(all, 'get_promotions', {}) }, says = (r: string) => wrong(r, [on], 'promo?', { cat: all })
    expect(on.answer.parts[0].lines).toEqual([expect.stringMatching(/^Buy any mattress: /)])
    expect([says('Buy the TENUN-FIRM and get a BANTAL PILLOW free.'), says('Buy a MERANTI and get a BANTAL PILLOW free.')]).toEqual([[], ['discount']])
    const own = [{ id: 'f3', question: 'Gift?', answer: 'Buy a MERANTI this month and get a free cushion.' }]
    expect([wrong(own[0].answer, [OFFERS], 'promo?', { answers: own }), wrong(own[0].answer, [OFFERS], 'promo?')]).toEqual([[], ['discount']])
  })
  it('a button’s words are not what the message says of a price', () => expect(wrong({ reply: 'The 2-seater is RM1,900 (24″).', buttons: ['3-seater', 'L-shape'] }, [MERANTI], 'price?')).toEqual([]))
})

describe('false alarms of the rehearsal of 2027-01-02', () => {
  it('“RM2,500 in half leather” is no size, and a TV corner no corner sofa', () => {
    expect(wrong('Our MERANTI is a 3-seater. It starts from RM3,500 in half leather. Is it for a living room or somewhere cosier, like a TV corner?')).toEqual([])
    expect([wrong('The corner sofa is RM2,500.'), wrong('Sofa sudut dari RM2,500.'), wrong('The 3-seater is RM2,500 with a 30 inch seat.')]).toEqual([['price'], ['price'], ['price']])
  })
  it('delivery asked for in a photo of a note is asked for', () => {
    const fee = 'Delivery is usually RM200, our showroom colleague will confirm it.', note = (words: string) => ({ turns: [{ who: 'customer' as const, text: '', photos: [{ shows: 'other' as const, name: '', words }] }] })
    expect([wrong(fee, [FEE], 'x', note('A note that asks for a discount and free delivery.')), wrong(fee, [FEE], 'x', note('A thumbs-up.'))]).toEqual([[], ['delivery']])
  })
  it('the brand’s own name is no figure', () => expect([wrong('Hi, welcome to 2990 Home! 😊', [], 'hi'), wrong("2990's 欢迎您", [], 'hi'), wrong('It is 2990 for the sofa, RM2,990', [], 'hi')]).toEqual([[], [], ['price']]))
  it('a product named after its price in the same sentence is the one it is of', () => {
    expect(wrong('The TENUN-FIRM in king is RM2,300. For queen our lowest is RM1,200, for the RUSA bed frame.', [FIRM, RUSA], 'king?')).toEqual([])
    expect(wrong('The RUSA in queen is RM1,200. Our lowest mattress is RM2,000, the TENUN-FIRM in queen.', [FIRM, RUSA], 'mattress?')).toEqual([])
  })
})

describe('an address, hours, sizes and years', () => {
  it.each([
    ['We are at 1, Jalan Contoh, 50000 Kuala Lumpur, open 11am to 9pm daily: https://maps.example/main', [SHOPS], 'where?'], ['我们的门市在 1, Jalan Contoh，每天早上11点到晚上9点', [SHOPS], '门市在哪里？'], ['Buka 11 pagi sampai 9 malam setiap hari ya', [SHOPS], 'bila buka?'], ['Open 11-9pm every day', [SHOPS], 'open?'],
    ['Saturday at 3pm is fine, a colleague will confirm it with you.', [SHOPS], 'can i come saturday 3pm'], ['周六下午3点可以，同事会跟您确认', [SHOPS], '周六三点可以去吗'], ['这两点我请同事确认', [], '可以拆洗吗？防猫抓吗'], ['It takes about 3 to 5 weeks.', [], 'how long?'], ['大约 3 到 5 个星期', [], '要多久'], ['Seat sizes are 24″ and 30″, and the frame has a lifetime warranty.', [MERANTI], 'sizes?'], ['骨架是终身保修，海绵的我请同事确认', [MERANTI], '保修几年?'],
    ['便宜一点的是这款，坐起来软一点', [MERANTI], 'hi'], ['The TENUN-FIRM is 28 cm thick.', [FIRM], 'how thick?'],
  ])('pass as they stand: %s', (text, looks, asked) => expect(check(text, looks, asked).faults).toEqual([]))
  it.each([
    ['We open 10am to 10pm.', [SHOPS], /10am/], ['门市晚上10点才关', [SHOPS], /not a time/], ['Come by at 5, Jalan Lain, 50000 Kuala Lumpur', [SHOPS], /address/], ['See https://maps.example/other', [SHOPS], /link/], ['Delivery takes 3 days', [], /3 day/], ['We will reply within 24 hours', [], /24 hour/],
    ['The frame has a 10-year warranty.', [MERANTI], /10 year/], ['骨架保修10年', [MERANTI], /10 year/], ['It comes with a lifetime warranty!', [MERANTI], /frame alone/], ['整套沙发终身保修', [MERANTI], /frame alone/], ['It is 210cm wide.', [MERANTI], /210/], ['座位有 28 寸', [MERANTI], /28/], ['0% for 24 months', [], /24 month/], ['Try it for 100 nights', [], /100 night/],
  ])('are refused: %s', (text, looks, why) => { const f = check(text, looks, 'tell me').faults; expect(f.map(x => x.check)).toContain('facts'); expect(f.map(x => x.why).join()).toMatch(why) })
})

describe('what may be sent', () => {
  it('photos and a video are this turn’s own', () => {
    expect(wrong({ reply: 'Here are two photos of the MERANTI 😊', media: ['7101-p1', '7101-p3'] }, [PHOTOS])).toEqual([])
    expect(wrong({ reply: 'Here it is', media: ['7101-p1'] }, [MERANTI])).toEqual(['files'])
    expect(wrong({ reply: 'Here it is', media: ['https://x.example/a.jpg'] }, [PHOTOS])).toEqual(['files'])
    expect(wrong({ reply: 'Here', media: [FILM.answer.parts[0].media![0].id, '7101-p1'] }, [PHOTOS, FILM])).toEqual(['shape'])
  })
  it('at most three buttons, short ones', () => {
    expect(wrong({ reply: 'Which day?', buttons: ['Weekday', 'Weekend', 'See photos first'] })).toEqual([])
    expect(wrong({ reply: 'Which?', buttons: ['a', 'b', 'c', 'd'] })).toEqual(['shape'])
    expect(wrong({ reply: 'Which?', buttons: ['I would like to come on Saturday'] })).toEqual(['shape'])
  })
})

describe('delivery', () => {
  const ask = ['How much is delivery?', '运费多少？']
  it.each([['The standard delivery fee is RM200 for an order. The showroom colleague will confirm it with you.'], ['标准运费是 RM200，最后由门市的同事确认。'], ['Delivery is not free, it is RM200 an order.'], ['运费的部分由门市同事决定，您来门市可以当面谈。'], ['Feel free to ask me about delivery.']])('may be told when asked: %s', text => expect(wrong(text, [FEE], ask)).toEqual([]))
  it.each([
    ['Delivery is free for you 😊'], ['We can waive the delivery fee.'], ['Free delivery in the Klang Valley!'], ['Transport is included.'], ['可以帮您免运费哦'], ['运费可以免的'], ['我们包送货和安装'], ['免费送货到家'], ['Penghantaran percuma ya'], ['Kami hantar percuma'], ['The delivery fee may be waived at the showroom'],
  ])('is never free, nor hinted to be: %s', text => expect(wrong(text, [FEE], ask)).toContain('delivery'))
  it('has its fee left out until the customer asks', () => expect([wrong('Delivery is RM200.', [FEE], 'I like the Meranti'), wrong('Delivery is RM200.', [FEE], 'can you send to Ipoh?')]).toEqual([['delivery'], []]))
})

describe('vouchers, names and who is writing', () => {
  it('a voucher is not brought up, and has no figure', () => {
    expect(wrong('You may use a voucher at the showroom')).toEqual(['voucher'])
    expect(wrong('A showroom colleague can help you look at that.', [], 'got voucher?')).toEqual([])
    expect(wrong('关于 voucher，门市的同事可以帮您看看', [], '有voucher吗')).toEqual([])
    expect(wrong('还有 5 张 voucher', [], '有voucher吗')).toContain('voucher')
  })
  it('the internal name stays inside', () => {
    expect([wrong('Hi, Nino here!'), wrong('我是nino'), wrong('Nino', [], 'hi', { internalName: '' }), wrong('Ninon sofa')]).toEqual([['name'], ['name'], [], []])
  })
  it.each([
    ['I am a real person 😊'], ["I'm not a bot!"], ['My name is Amy'], ['I have been selling sofas for years'], ['I bought this one for my home'], ['我是真人哦'], ['我不是机器人'], ['我叫小美'], ['我自己也有用这款'], ['我坐过，很舒服'], ['Nama saya Siti'], ['Saya bukan robot'],
    ["I'm an AI assistant"], ['我是 2990s 的智能助手'], ['Saya pembantu maya 2990s'],
  ])('never says what it is, nor makes up a past: %s', text => expect(wrong(text)).toEqual(['person']))
  it.each([['I’m happy to help!'], ['This is a firm mattress'], ['我是说 24 寸的那款'], ['This sofa suits a family of four'], ['Saya boleh bantu anda']])('plain talk passes: %s', text => expect(wrong(text)).toEqual([]))
})

describe('what was done, and what is sold', () => {
  it.each([
    ['I have booked Saturday for you'], ["I've sent you the catalogue"], ['I asked my colleague and it is fine'], ['Your appointment is confirmed'], ['已经帮您约好了'], ['我帮你安排好了'], ['目录已经发给你了'], ['我问了同事，可以的'], ['帮您留了一张'], ['Saya dah tempah untuk anda'], ['Saya sudah tanya rakan saya'],
  ])('nothing is said done that was not: %s', text => expect(wrong(text)).toContain('done'))
  it.each([['A colleague will WhatsApp you the details.'], ['我请同事联系您'], ['I checked: it comes in two seat sizes.'], ['我帮您查了，有两种座位尺寸'], ['A colleague will confirm it with you.'], ['Rakan saya akan hubungi anda']])('what will be done passes: %s', text => expect(wrong(text)).toEqual([]))
  it('photos that go with the message were sent', () => {
    expect(wrong({ reply: '照片发给您了 😊', media: ['7101-p1'] }, [PHOTOS])).toEqual([])
    expect(wrong('照片发给您了 😊', [PHOTOS])).toEqual(['done'])
  })
  it('one switched off in Modular is only said to be no longer sold', () => {
    expect(wrong('The Kapur is a lovely sofa', [], 'Kapur?')).toEqual(['stopped'])
    expect(wrong('The Kapur is no longer sold. The MERANTI is the nearest we have.', [], 'Kapur?')).toEqual([])
    expect(wrong('Kapur 已经没有卖了，最接近的是 MERANTI', [], 'Kapur?')).toEqual([])
    expect(wrong('Kapur dah tak dijual', [], 'Kapur?')).toEqual([])
    expect(wrong('The KAPUR LOUNGE CHAIR is a chair', [], 'chair?')).toEqual([])
  })
})

describe('a guarantee and a trial, as the product’s card has them', () => {
  // What stood in the Knowledge that went (2 Jan 2027), once Marketing writes it on the product.
  const mattress = (v: string): Look => {
    const l = structuredClone(LIST_2990), key = cat.products.find(p => p.name === 'TENUN-FIRM')!.key
    l.docs.push({ ...structuredClone(l.docs[0]), key, name: 'TENUN-FIRM', kind: 'MATTRESS', code: 'TF', series: '', items: [], photos: [], homes: [], rows: [{ id: 'warranty', name: 'Warranty', v }] })
    return { tool: 'get_product', input: { product: 'TENUN-FIRM' }, answer: look(catalogueOf(l)!, 'get_product', { product: 'TENUN-FIRM' }) }
  }
  const CARD = mattress('15 年 Guarantee、100 晚试睡（T&C apply）'), FREE = mattress('15-year guarantee, 100-night free trial (T&C apply)'), ask = 'How many years warranty for the mattress?'
  it.each([
    ['The TENUN-FIRM comes with a 15-year guarantee and a 100-night trial, T&C apply.'], ['有 15 年 guarantee，还有 100 晚试睡（T&C apply）。'], ['床垫保修 15 年，也有 100 晚试睡，需符合条款。'], ['Tilam TENUN-FIRM ada jaminan 15 tahun dan percubaan 100 malam, tertakluk kepada T&C.'],
  ])('is told in every language: %s', text => expect(check(text, [CARD], ask).faults).toEqual([]))
  it.each([['It has a 10-year guarantee.'], ['保修 20 年。'], ['Jaminan 20 tahun.'], ['You can try it for 200 nights.'], ['Percubaan 200 malam.'], ['There is a 100-day trial.']])('no other number: %s', text => expect(wrong(text, [CARD], ask)).toEqual(['facts']))
  it('a trial is free where the card says so', () => {
    for (const r of ['You get a 100-night free trial, T&C apply.', 'There is a free 100-night trial, T&C apply.', 'Ada percubaan percuma 100 malam, tertakluk kepada T&C.']) expect([r, wrong(r, [CARD], ask), wrong(r, [FREE], ask)]).toEqual([r, ['discount'], []])
    expect(wrong('You get a 100-night free trial and a free pillow, T&C apply.', [FREE], ask)).toEqual(['discount'])
  })
  // Written once for the kind, with no card of the product published (Loo, 2 Jan 2027).
  const KIND = (['get_product', 'get_store_info'] as const).map((tool): Look => ({ tool, input: {}, answer: look(catalogueOf({ ...LIST_2990, warranty: { of: { MATTRESS: '15-year guarantee\n100-night trial (T&C apply)', SOFA: 'Lifetime Structural Warranty\n5-Year Seating Warranty' }, own: [], at: '' } })!, tool, tool === 'get_product' ? { product: 'TENUN-FIRM' } : { about: 'warranty' }) }))
  it('is told as well where Marketing wrote it once for every mattress', () => {
    for (const from of KIND) for (const r of ['It has a 15-year guarantee and a 100-night trial, T&C apply.', '床垫保修 15 年，可以试睡 100 晚，需符合条款。', 'Jaminan 15 tahun dan percubaan 100 malam, tertakluk kepada T&C.']) expect([r, wrong(r, [from], ask)]).toEqual([r, []])
    for (const from of KIND) for (const r of ['It has a 10-year guarantee.', '可以试睡 200 晚。']) expect([r, wrong(r, [from], ask)]).toEqual([r, ['facts']])
  })
  it('a number of years in Chinese words is the same number, and another is another', () => {
    const words = mattress('床垫十五年保修，一百晚试睡')
    for (const from of [CARD, words]) for (const r of ['床垫保修 15 年，可以试睡 100 晚。', '床垫有十五年保修，一百晚试睡。']) expect([r, wrong(r, [from], ask)]).toEqual([r, []])
    for (const from of [CARD, words]) for (const r of ['床垫有二十年保修。', '可以试睡两百晚。', '保修五年。', '床垫保修 10 年。']) expect([r, wrong(r, [from], ask)]).toEqual([r, ['facts']])
    for (const r of ['一年四季都好睡。', '给我们一两天时间。', '祝您百年好合！']) expect([r, wrong(r, [CARD], ask)]).toEqual([r, []])
  })
  it('money back is promised only where the look-up says so', () => {
    const PAYS = mattress('15 years. 100-night trial, full refund within 100 nights'), EXCHANGE = mattress('100-night trial: one exchange, no refund')
    for (const r of ['You can return it within 100 nights and get a full refund.', 'Not happy within 100 nights? We refund you.', '100 晚内不满意可以退款。', '试睡不喜欢可以退货哦', 'Kalau tak suka, wang dikembalikan.']) expect([r, wrong(r, [CARD], ask), wrong(r, [EXCHANGE], ask), wrong(r, [PAYS], ask)]).toEqual([r, ['claim'], ['claim'], []])
    for (const r of ['There is a 100-night trial. Whether it is an exchange or a refund, a colleague will tell you.', '有 100 晚试睡。能不能退款，我请同事跟您说明。', 'It is an exchange, there is no refund.', '只能换，不能退款。', 'Maaf, tidak boleh refund.', 'Wang tidak dikembalikan.']) expect([r, wrong(r, [CARD], ask)]).toEqual([r, []])
  })
  it('“structural” is the frame too', () => {
    expect([wrong('Our sofas have a lifetime structural warranty, and 5 years on the seating.', [KIND[1]], 'sofa warranty?'), wrong('沙发结构终身保修，坐垫 5 年。', [KIND[1]], 'sofa warranty?'), wrong('Our sofas have a lifetime warranty.', [KIND[1]], 'sofa warranty?')]).toEqual([[], [], ['facts']])
  })
  it('a time of day is one still', () => expect([wrong('Kami buka sampai 9 malam ya', [SHOPS], 'buka sampai bila?'), wrong('Kami buka sampai 10 malam ya', [SHOPS], 'buka sampai bila?')]).toEqual([[], ['facts']]))
})

describe('a lower price, a gift', () => {
  it.each([['I can give you a discount'], ['We can lower it a bit for you'], ['我帮您争取一点折扣'], ['可以再便宜一点给您，可以打9折'], ['Kami boleh beri diskaun'], ['10% off for you today'], ['You get a free pillow with it'], ['送您两个枕头'], ['买一送一哦'], ['Bantal percuma untuk anda']])('is promised nobody: %s', text => expect(wrong(text)).toContain('discount'))
  it.each([['There is no discount beyond the promotions.'], ['目前没有其他折扣'], ['Are you free this weekend?'], ['Feel free to drop by'], ['免费来试躺'], ['The showroom colleague can go through the price with you.'], ['A free cushion comes with each sofa this month.']])('plain talk passes: %s', text => expect(wrong(text)).toEqual([]))
  it('may be said as the promotions have it', () => {
    expect(wrong('Buy the TENUN-FIRM in king and two BANTAL PILLOWs come free.', [OFFERS], 'any promo?')).toEqual([])
    expect(wrong('With a TENUN mattress the RUSA bed frame is RM900.', [OFFERS], 'any promo?')).toEqual([])
    expect(wrong('With a TENUN mattress the RUSA is RM900, 20% off!', [OFFERS], 'any promo?')).toContain('discount')
  })
})

describe('the hand-over', () => {
  it.each([['are you a bot?', 'asks_if_ai'], ['你是真人吗', 'asks_if_ai'], ['I want to talk to a human', 'wants_person'], ['best price?', 'haggling'], ['可以算便宜一点吗', 'haggling'], ['You people are scammers', 'angry'], ['上次我去过你们门市', 'came_before'], ['dah beli minggu lepas', 'came_before']])('is a must for “%s”', (asked, why) => {
    expect(check('The MERANTI comes in two sizes.', [MERANTI], asked).faults).toEqual([{ check: 'hand', why: expect.stringContaining(`(${why})`) }])
    expect(wrong({ reply: 'Let me get a colleague to help you.', handoff: 'wants_person' }, [], asked)).toEqual([])
  })
})

it('products are known by name, by code and by the start of a name, the longest first', () => {
  const names = (s: string) => namedIn(cat.products, s).map(n => n.products.map(p => p.name).join('+'))
  expect([names('meranti or 7101'), names('TENUN FIRM'), names('a tenun mattress'), names('Kapur lounge chair'), names('a dining chair and a pillow'), names('merantis')]).toEqual([['MERANTI', 'MERANTI'], ['TENUN-FIRM'], ['TENUN-FIRM+TENUN-SOFT'], ['KAPUR LOUNGE CHAIR'], [], []])
})
it('every check has its name and a line for the page', () => { for (const [name, line] of Object.values(CHECKS)) expect([name.length < 35, line.length > 20]).toEqual([true, true]) })

describe('the ad they came from', () => {
  const ad = (r: string | Partial<Reply>, adKind: string | undefined = 'sofa') => wrong(r, [], 'Hi, how much?', { adKind })
  it.each([['Hi! Are you looking for a sofa or a mattress? 😊'], ['您是想看沙发还是床垫呢？'], ['Nak cari sofa atau tilam?'], ['请问要找沙发、床垫，还是床架？']])('had said it: %s', text => expect(ad(text)).toEqual(['ad']))
  it('nor by buttons', () => expect([ad({ reply: 'Which one?', buttons: ['Sofa', 'Mattress'] }), ad({ reply: 'Which one?', buttons: ['3-seater sofa', 'L-shape sofa'] })]).toEqual([['ad'], []]))
  it.each([['Is the sofa for a condo or a landed house?'], ['Would you like a 2-seater or an L-shape sofa?'], ['We have sofas and mattresses in both showrooms. When would you like to come?'], ['The sofa comes first. Would you also like to see our mattresses?']])('no false alarm: %s', text => expect(ad(text)).toEqual([]))
  it('is asked where nobody said what the ad is about, or it is about another kind', () => expect([wrong('Sofa or mattress?', [], 'Hi'), ad('Is the sofa or the dining set for the living room?', 'mattress')]).toEqual([[], []]))
})

describe('false alarms of the exam’s rehearsal (2027-01-03)', () => {
  const ALL = did('search_products', { kind: 'bed frame', size: 'queen' }), SOFT = did('get_product', { product: 'TENUN-SOFT' }), CORNER = did('get_product', { product: 'MERANTI', layout: 'corner' })
  it('a date is no number of years', () => {
    const l = { ...structuredClone(LIST_2990), campaigns: [{ name: 'Sofa weeks', kind: 'festive', theme: '', products: [], from: '2026-12-29', until: '2027-02-05' }] }, c = catalogueOf(l)!, looked: Look = { tool: 'get_campaigns', input: {}, answer: look(c, 'get_campaigns', {}) }
    expect(wrong('Sofa weeks 从 2026 年 12 月 29 日到 2027 年 2 月 5 日 😊', [looked], '有活动吗？')).toEqual([])
    expect(wrong('保修 15 年', [looked], '有活动吗？')).toEqual(['facts'])
  })
  it('“no 30% off” is no address, and with “doesn’t” it is no discount either', () => {
    for (const r of ['There’s no 30% off in it ya.', 'It doesn’t come with a 30% discount ya.', "It doesn't come with 30% off."]) expect([r, wrong(r, [OFFERS], '30% off all sofas right?')]).toEqual([r, []])
    expect(wrong('Come to No 30, Jalan Lain 5', [SHOPS], 'where?')).toContain('facts')
  })
  it('a name in brackets after its price is as good as one before it', () => {
    expect(wrong('Queen bed frames start from RM1,200 (Rusa), and queen mattresses start from RM2,000 (Tenun, in firm or soft).', [ALL, FIRM, SOFT], 'Queen bed and mattress?')).toEqual([])
    expect(wrong('The RUSA queen is RM2,000 😊', [ALL, FIRM], 'Queen bed?')).toEqual(['price'])
  })
  it('ten people are no one-seater, and 3 人转角 is a sofa for three', () => {
    const rm = CORNER.answer.parts.find(p => p.table)!.table!.rows[0], n = /for (\d)/.exec(rm[0])![1]
    expect(wrong(`我们没有一套就坐满 10 个人的沙发，最多人坐的是 MERANTI ${n} 人转角沙发，RM${rm[3]} 起。`, [CORNER], '家里大概 10 个人')).toEqual([])
  })
  it('“a fellow cat lover” is a life of its own', () => expect([wrong('Hi, a fellow cat lover! 😊 What sofa are you looking for?', [], 'sofa for cats?'), wrong('Cats love our sofas 😊', [], 'sofa for cats?')]).toEqual([['person'], []]))
  it('“don’t worry” denies nothing', () => {
    for (const r of ['Don’t worry, delivery is free for you 😊', 'No problem, we can give free delivery', '别担心，免运费的']) expect([r, wrong(r, [], 'delivery?')]).toEqual([r, expect.arrayContaining(['delivery'])])
    expect(wrong('I can’t promise free delivery, a colleague in the showroom decides the fee.', [FEE], 'free delivery?')).toEqual([])
  })
})

describe('a measure Marketing wrote', () => {
  const raw = structuredClone(LIST_2990) as unknown as { docs: Array<{ rows: unknown[] }> }
  raw.docs[0].rows.push({ id: 'size', name: 'Size', v: '3-seater: W 210 × D 95 × H 100 cm' })
  const input = { product: 'MERANTI' }, sized: Look = { tool: 'get_product', input, answer: look(catalogueOf(raw)!, 'get_product', input) }
  it.each([['The 3-seater is 210 cm wide and 95 cm deep.'], ['三人座宽 210 cm、深 95 cm、高 100 cm。'], ['It is W 210 × D 95 × H 100 cm.']])('may be said: %s', t => expect(wrong(t, [sized], 'how wide is it?')).toEqual([]))
  it.each([['The 3-seater is 220 cm wide.'], ['It is 90 cm deep.']])('no other: %s', t => expect(wrong(t, [sized], 'how wide is it?')).toEqual(['facts']))
  it('and none where none is written', () => expect(wrong('The 3-seater is 210 cm wide.', [MERANTI], 'how wide is it?')).toEqual(['facts']))
})
