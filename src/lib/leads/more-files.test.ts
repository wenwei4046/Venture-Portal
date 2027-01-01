import { describe, expect, it } from 'vitest'
import { parseMessengerDelivery } from '@/lib/messenger/webhook'
import { eachAlone, metaMid } from './more-files'

// 2027-01-03 — A customer of the CRM's sends several files in one message: each is there, as WhatsApp would have sent them.

const at = (n: number) => `https://scontent.xx.fbcdn.net/v/t1/${n}.jpg?oh=1`
const file = (type: string, url: string, more = {}) => ({ type, payload: { url, ...more } })
const delivery = (message: object) => ({ object: 'page', entry: [{ id: '100', messaging: [{ sender: { id: '77' }, recipient: { id: '100' }, timestamp: 1767312000000, message: { mid: 'm_1', ...message } }] }] })
const taken = (body: object) => eachAlone(parseMessengerDelivery(body).messages, body)

describe('a CRM customer’s message with several files', () => {
  it('is one message a file, all at the time of the first and by its customer', () => {
    const l = taken(delivery({ attachments: [file('image', at(1)), file('image', at(2)), file('video', at(3))] }))
    expect(l.map(m => [m.externalId, m.kind, m.body, m.mediaUrl, m.psid, m.pageId])).toEqual([['m_1', 'image', null, at(1), '77', '100'], ['m_1#2', 'image', null, at(2), '77', '100'], ['m_1#3', 'video', null, at(3), '77', '100']])
    expect([new Set(l.map(m => m.sentAt)).size, l.map(m => metaMid(m.externalId))]).toEqual([1, ['m_1', 'm_1', 'm_1']])
  })
  it('a file keeps its own name; the words and the ad stay with the first', () => {
    const l = taken(delivery({ text: 'Here', referral: { ad_id: '9', source: 'ADS' }, attachments: [file('image', at(1)), file('file', 'https://cdn.fbsbx.com/v/plan%20A.pdf?x=1')] }))
    expect(l.map(m => [m.body, m.ad?.sourceId ?? null, m.fileName ?? null])).toEqual([['Here', '9', null], [null, null, 'plan A.pdf']])
  })
  it('one file, no file, a sticker (two attachments, one thing) and an address that is not Meta’s are as they were', () => {
    for (const attachments of [undefined, [], [file('image', at(1))], [file('image', at(1), { sticker_id: 5 }), file('image', at(1), { sticker_id: 5 })], [file('image', at(1)), file('image', 'https://elsewhere.example/a.jpg')]]) expect(taken(delivery({ attachments }))).toHaveLength(1)
    expect([eachAlone([], null), eachAlone([], { entry: [null] })]).toEqual([[], []])
  })
})
