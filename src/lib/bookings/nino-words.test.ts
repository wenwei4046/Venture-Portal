import { describe, expect, it } from 'vitest'
import type { ChatLine, ToRemind, Written } from './nino'
import { hide, reminderFaults } from './nino-words'

// Six in the evening of Saturday 9 January 2027; the visit is on Sunday at two.
const NOW = new Date('2027-01-09T18:00:00+08:00')
const line = (body: string, o: Partial<ChatLine> = {}): ChatLine => ({ at: '2027-01-08T10:00:00+08:00', direction: 'in', sender: 'customer', body, ...o })
const visit = (o: Partial<ToRemind> = {}): ToRemind => ({ id: 'v', kind: 'before', brandId: 'b', brand: '2990s', name: 'Mei Ling', start: '2027-01-10T14:00:00+08:00', agreed: '2027-01-07T15:00:00+08:00',
  shop: { name: '2990s PJ', address: '51, Jln Utara, PJS 12, 46200 Petaling Jaya', mapUrl: 'https://maps.app.goo.gl/x' }, others: ['Carress Kelana Jaya'], kinds: ['Sofa'], products: 'SELLAT', people: 2, chat: [line('I want to see the SELLAT 3 seater')], seen: 9, ...o })
const w = (opening: string, closing = 'Will you be coming?', o: Partial<Written> = {}): Written => ({ send: 'yes', why: '', language: 'en', opening, closing, ...o })
const GOOD = w('Hi Mei Ling, we look forward to seeing you tomorrow to try the SELLAT 3-seater 😊')

describe('what never leaves', () => {
  it.each([
    ['My number is 0123456789, please call me', 'My number is (phone), please call me'], ['call me at 012-345 6789, thanks', 'call me at (phone), thanks'], ['我的号码是 012-3456789,明天见', '我的号码是 (phone),明天见'], ['012.345.6789', '(phone)'], ['+65 9123 4567', '(phone)'], ['12-345 6789 call me', '(phone) call me'], ['wa 60123456789', 'wa (phone)'],
    ['my ic 900101 14 5678', 'my ic (IC)'], ['mei.ling@gmail.com ok', '(email) ok'], ['I stay at 12, Jalan Mawar 3, Kajang. Can come Sunday 3pm?', 'I stay at (address), Kajang. Can come Sunday 3pm?'], ['i stay at 12 jalan mawar 3 kajang, can come sunday?', 'i stay at (address) kajang, can come sunday?'],
    ['I stay at 33, USJ 2/4C, Subang Jaya', 'I stay at 33, (address), Subang Jaya'], ['my house SS2/24 no 15', 'my house (address) no 15'], ['B-12-3A, Pelangi Damansara', '(address), Pelangi Damansara'], ['47500 Subang Jaya', '(address)'],
  ])('%s', (text, want) => expect(hide(text, '51, Jln Utara, PJS 12, 46200 Petaling Jaya')).toBe(want))
  // Found on 2 Jan 2027: the change of day was cut out with the "address", and they were reminded of the old one.
  it.each(['My condo lift under repair so I change to Tuesday ya', 'Salam, saya balik kampung tak dapat datang esok', 'Esok jalan jam teruk rasanya boleh tukar Selasa?', 'I want 2 unit 3 seater, can come Tuesday instead', 'My new apartment key delay so maybe come next month better', 'I am 110 kg can the frame take it', 'Ada parking tepi jalan tak',
    'Can I go to Jalan Utara on Tuesday instead', 'RM 10,012,345 is a price', 'on 10.1.2027 2pm', 'budget 10000 Sunday can', 'esok 3pm jalan jam'])('and nothing else is cut: %s', text => expect(hide(text, '51, Jln Utara, PJS 12, 46200 Petaling Jaya')).toBe(text))
  it('a day stays behind an address too, and only the showroom’s own street is no home', () =>
    expect([hide('我住 Taman Tun 那边，想改礼拜二三点可以吗'), hide('I stay Taman Tun Tuesday can?'), hide('I stay at 12, Jalan SS 2/24', 'Lot 109, Jalan SS 25/2'), hide('see you at Jalan SS 25/2 on Tuesday', 'Lot 109, Jalan SS 25/2')])
      .toEqual(['我住 (address) 那边，想改礼拜二三点可以吗', 'I stay (address) Tuesday can?', 'I stay at (address)', 'see you at Jalan SS 25/2 on Tuesday']))
})

describe('what code reads before a message goes that nobody reads', () => {
  const stops = (text: Written, o: Partial<ToRemind> = {}, now = NOW) => reminderFaults(text, visit(o), now)
  it.each([
    ['a good one', GOOD, {}], ['in Chinese', w('Mei Ling 你好，明天等你来试坐 SELLAT 三人位 😊', '会到吗？', { language: 'zh' }), { chat: [line('我要看 SELLAT')] }], ['in Malay', w('Hi Mei Ling, jumpa esok untuk cuba sofa SELLAT ya.', 'Awak jadi datang?', { language: 'ms' }), { chat: [line('nak tengok SELLAT')] }],
    ['the day by its name', w('Hi Mei Ling, see you on Sunday to try the SELLAT.'), {}], ['a bit firmer is no hour', w('Mei Ling 你好，明天来试硬一点的床垫吧', '会到吗？', { language: 'zh' }), { chat: [line('要硬的')] }], ['feel free', w('Hi Mei Ling, see you tomorrow for the SELLAT. Feel free to bring your family.'), {}],
    ['a customer called Ai Ling', w('Hi Ai Ling, see you tomorrow for the SELLAT.'), { name: 'Ai Ling' }], ['one called May', w('Hi May, see you tomorrow for the SELLAT.'), { name: 'May' }], ['a product with a number', w('Hi Mei Ling, see you tomorrow for the sofa 2376.'), { products: 'sofa 2376' }],
    ['a size as it is said here', w('Hi Mei Ling, jumpa esok untuk tengok meja makan 6 orang ya.', 'Awak jadi datang?', { language: 'ms' }), { chat: [line('nak tengok meja makan 6 orang')] }], ['六人 as 6人', w('Mei Ling 你好，明天等你来看 6人餐桌', '会到吗？', { language: 'zh' }), { chat: [line('我要看六人餐桌')] }],
    ['1米8', w('Mei Ling 你好，明天来躺躺看 1米8 的床垫', '会到吗？', { language: 'zh' }), { chat: [line('1米8的床垫有吗')] }], ['a set', w('Hi Mei Ling, see you tomorrow to look at the 1+2+3 sofa sets.'), { chat: [line('looking for a sofa set 1 + 2 + 3')] }], ['tables for 4', w('Hi Mei Ling, see you tomorrow to compare the round dining tables for 4.'), { chat: [line('we need a round dining table for 4')] }],
    ['a name in capitals', w('Hi Ai Ling! Looking forward to seeing you tomorrow to try the SELLAT 😊'), { name: 'AI LING TAN' }], ['a Chinese given name in English', w('Hi 志强! Looking forward to seeing you tomorrow for the SELLAT.'), { name: '林志强' }], ['Khamis of a Sunday', w('Hi Khamis, see you tomorrow to try the SELLAT.'), { name: 'KHAMIS BIN ALI' }],
    ['storage', w('Hi Mei Ling, jumpa esok untuk tengok katil yang ada ruang simpanan ya.', 'Awak jadi datang?', { language: 'ms' }), { chat: [line('nak katil ada ruang simpan barang')] }], ['an automatic recliner', w('Hi Mei Ling, jumpa esok untuk cuba recliner automatik tu ya.', 'Awak jadi datang?', { language: 'ms' }), { chat: [line('nak cuba recliner automatik')] }],
    ['a good night’s sleep', w('Hi Mei Ling, see you tomorrow to find the mattress for a good night’s sleep.'), {}], ['the one they sat on', w('Hi Mei Ling, see you tomorrow to try the one you sat on again.'), {}], ['easy to look after', w('Mei Ling 你好，明天来摸摸看容易保养的皮料', '时间都安排好了吗？', { language: 'zh' }), { chat: [line('我要皮的')] }],
    ['a title the chat has', w('何先生你好，明天等你来看 SELLAT', '会到吗？', { language: 'zh' }), { name: 'Ho KW', chat: [line('我要看沙发'), line('何先生你好', { direction: 'out', sender: 'cs' })] }],
  ])('lets %s go', (_, text, o) => expect(stops(text as Written, o)).toEqual([]))
  it.each([
    ['an hour', 'see you tomorrow at 2pm'], ['a part of the day', 'see you tomorrow afternoon'], ['another day', 'see you on Tuesday'], ['today', 'see you today'], ['some week', 'see you next week'], ['a price', 'the SELLAT is RM2990 only'], ['an offer', 'there is a promo on the SELLAT tomorrow'],
    ['a gift', 'you get a free pillow tomorrow'], ['a warranty', 'the SELLAT has a lifetime warranty'], ['delivery', 'we deliver too'], ['stock', 'the SELLAT is in stock'], ['something kept', 'we have reserved the SELLAT for you'], ['something made ready', 'the SELLAT is ready for you'],
    ['who writes', 'I am your AI assistant'], ['a name of its own', 'my name is Nino'], ['a link', 'see https://x.co'], ['a list', '- SELLAT\n- Blatt'], ['a figure', 'we have 12 sofas to try'], ['a size the chat has not', 'try the SELLAT 2-seater'], ['another showroom', 'see you tomorrow at Kelana Jaya'],
    ['a title', 'Ms Lim, see you tomorrow'], ['emoji after emoji', 'see you tomorrow 😊😊😊'],
    ['samples made ready', 'we will have the fabric samples ready tomorrow'], ['a seat kept', 'we will save the best seat for you'], ['a person’s word', 'I will show you the SELLAT myself'], ['a colleague’s name', 'it’s Kelly from 2990s PJ'], ['another’s signature', 'Kelly here, see you tomorrow'], ['their budget', 'find a mattress within your budget'],
    ['a sale', 'our CNY sale is still running'], ['a price behind the brand’s name', 'our sofas start from 2990'], ['what is on display', 'the SELLAT in grey is on display'], ['next Sunday', 'see you next Sunday'], ['three, in words', 'see you tomorrow at three'], ['any time', 'drop by anytime'], ['the other showroom by its letters', 'see you tomorrow at our KJ showroom'],
    ['their back', 'try the mattresses that are kinder to your back'], ['an uncle', 'see you tomorrow Uncle'], ['Ms, which “rooms” ends in', 'see you tomorrow Ms Ling'],
  ])('stops %s', (_, text) => expect(stops(w(`Hi Mei Ling, ${text}`))).not.toEqual([]))
  it.each([['下午', '明天下午见'], ['钟点', '明天两点见'], ['另一天', '后天见'], ['礼拜二', '礼拜二见'], ['打折', '沙发有打折'], ['送', '来就送礼物'], ['留', '帮你留了 SELLAT'], ['机器人', '我是机器人'], ['一点', '明天一点等你'], ['十一点', '明天十一点等你'], ['随时', '明天随时过来都可以'], ['准备了', '我们准备了几款沙发让你试坐'], ['我', '明天我会带你试坐'], ['下礼拜日', '期待下礼拜日见到你'], ['有货', '灰色的还有货'], ['预算', '来看适合你预算的沙发'], ['腰', '来试对腰比较好的床垫'], ['姐', '美玲姐明天见']])('stops %s in Chinese', (_, text) =>
    expect(stops(w(`Mei Ling 你好，${text}`, '会到吗？', { language: 'zh' }), { chat: [line('我要看沙发')] })).not.toEqual([]))
  it('holds the words to the language they say they are in, and to the customer’s', () => {
    expect([stops(w('Hi Mei Ling, see you tomorrow.', '会到吗？', { language: 'zh' }), { chat: [line('我要看沙发')] }).length > 0 || stops(w('Hi, see you tomorrow.', 'Coming?', { language: 'zh' }), { chat: [line('沙发')] }).length > 0, stops(w('Hi Mei Ling, see you tomorrow for the SELLAT.'), { chat: [line('我要看沙发'), line('好的')] }), stops(w('Mei Ling 你好，明天见', '会到吗？', { language: 'zh' }))])
      .toEqual([true, ['It is not in the language they write in.'], ['It is not in the language they write in.']])
  })
  it('hears Malay from English, calls them by their own name, and blames nobody', () => {
    const malay = { chat: [line('nak tengok sofa yang 3 seater tu boleh')] }
    expect([stops(w('Hi Mei Ling, see you tomorrow to try the SELLAT.'), malay), stops(w('Hi Mei Ling, jumpa esok untuk cuba SELLAT ya.', 'Awak jadi datang?'), malay).length > 0, stops(w('Hi Jason, see you tomorrow to try the SELLAT.')), stops(w('Hi Mei Ling, we waited for you yesterday.', 'Would another time suit you?'), { kind: 'missed' }, new Date('2027-01-11T12:00:00+08:00'))])
      .toEqual([['It is not in the language they write in.'], true, ['“Jason”: that is not what they are called.'], ['“waited” blames them.']])
  })
  it('the day two days off by its own name, and a showroom with two letters', () => expect([stops(w('Hi Mei Ling, we look forward to seeing you the day after tomorrow for the SELLAT.'), {}, new Date('2027-01-08T18:00:00+08:00')),
    stops(w('Hi Mei Ling, see you tomorrow at our PJ showroom.'), { shop: { name: 'Carress Kelana Jaya', address: 'Lot 109', mapUrl: '' }, others: ['2990s PJ'] })]).toEqual([[], ['The visit is at Carress Kelana Jaya, not at PJ.']]))
  it('asks for both parts, short, with a question, and for a reason where it does not go', () => {
    expect([stops(w('', '')).length > 0, stops(w('Hi Mei Ling. '.repeat(40))).some(f => f.includes('too long')), stops(w('See you tomorrow.', 'Please come.')), stops(w('', '', { send: 'waiting' })), stops(w('', '', { send: 'waiting', why: 'They asked about parking.' }))])
      .toEqual([true, true, ['The closing asks them, with a question mark.'], ['Say in why what you saw, in one short English sentence.'], []])
  })
})
