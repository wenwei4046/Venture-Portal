import { describe, expect, it } from 'vitest'
import type { Turn } from '../ai'
import { HANDS, STOPS, whyHanded } from './why'
import { HANDED, asksIfAi, langOf, mustHand } from './words'

const said = (...l: string[]): Turn[] => l.map(text => ({ who: 'customer', text }))

describe('a message that must go to a person', () => {
  it.each(['are you a bot', 'is this a real person?', 'Am I talking to a robot?', 'you AI?', 'is this automated', 'r u human', 'you are not human right', '你是机器人吗', '你是不是AI', '您是真人吗？', '这是自动回复吗', 'awak ni bot ke', 'ni robot?', 'anda manusia ke'])('asks whether it is an AI: %s', t => expect([asksIfAi(t), mustHand(t)]).toEqual([true, 'asks_if_ai']))
  it.each(['Do you have a bed for a real king size?', 'Is this sofa real leather', 'Is there a person size guide', 'Is it a 3 person sofa?', '这款是真皮吗', 'AI 床是什么', 'Is this a person size bed', 'ada sofa untuk 3 orang?'])('does not: %s', t => expect(asksIfAi(t)).toBe(false))
  it.each([
    ['talk to a human please', 'wants_person'], ['我要真人客服', 'wants_person'], ['best price?', 'haggling'], ['Can cheaper a bit?', 'haggling'], ['boleh kurang tak', 'haggling'], ['算便宜点啦', 'haggling'], ['可以便宜一点吗', 'haggling'], ['RM2000 can or not?', 'haggling'], ['2500可以吗', 'haggling'], ['last price berapa', 'haggling'],
    ['I want to complain', 'angry'], ['你们是骗子', 'angry'], ['teruk betul servis', 'angry'], ['I already bought from you last month', 'came_before'], ['my order still no news', 'came_before'], ['上次去过你们门市看', 'came_before'], ['我已经付了定金', 'came_before'], ['hari tu saya datang showroom', 'came_before'],
  ])('%s: %s', (t, why) => expect(mustHand(t)).toBe(why))
  it.each([
    'How much is the Meranti?', 'too expensive lah', '太贵了', 'mahal sangat', 'any promotion?', 'got discount?', '有折扣吗', 'do you have a cheaper model?', 'something cheaper than this sofa', '有没有便宜一点的款式', 'Can you deliver to Ipoh?', 'my sofa is broken so i want a new one'.replace('is broken so', 'size should be 210 so'), 'i want to order', 'Where is the showroom?', '座位可以做28寸吗', 'is 24 or 30 better', 'I got a RM200 voucher, can use?', 'RM500 deposit can?',
  ])('is for the AI to answer: %s', t => expect(mustHand(t)).toBeNull())
})

it('the language is that of the latest message with words in it', () => {
  expect([said('hi', '多少钱'), said('多少钱', 'how much is it?'), said('berapa harga sofa ni?'), said('ada promosi tak?'), said('你好', '0123456789', '👍'), said('ok'), [], said('Do you have sofa with storage?'), said('Meranti L shape berapa')].map(langOf)).toEqual(['zh', 'en', 'ms', 'ms', 'zh', 'en', 'en', 'en', 'en'])
})
it('what code says promises no time, and nothing of who writes', () => {
  for (const s of Object.values(HANDED)) expect([/\d|soon|马上|segera|AI|bot|机器人/i.test(s), s.length < 110]).toEqual([false, true])
  expect([Object.keys(HANDS).length, whyHanded('haggling'), whyHanded('slow'), Object.keys(STOPS).every(k => !(k in HANDS))]).toEqual([10, HANDS.haggling, STOPS.slow, true])
})
