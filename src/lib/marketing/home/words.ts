import type { FoodKind } from '../buddy/rules'
import type { Lang } from '../buddy/words'

// What the buddies say of the house itself (Marketing View v2, note 03), in the language they speak: what one may press, and
// what somebody just did to it. Their own lines — a hello, a pat, a snack — are the Working Buddy's (lib/marketing/buddy).

interface House {
  sofa: string
  music: string
  ledge: string
  slide: string
  lamp: string
  own: string
  out: string
  thanks: string
  hung: string
  new: string
}
export const HOUSE: Record<Lang, House> = {
  zh: {
    sofa: '点沙发，我就坐上去', music: '点唱机，大家一起跳', ledge: '架子上都是你赢的', slide: '滑梯！点一下！', lamp: '关灯，我们就睡觉',
    own: '装修里能放你自己的 3D 模型', out: '天气真好', thanks: '谢谢你喜欢！', hung: '挂好了，好漂亮！', new: '哇，新的！',
  },
  en: {
    sofa: 'Click the sofa and I sit', music: 'Click the records, we dance', ledge: 'You won what is on that shelf', slide: 'The slide! Click it!', lamp: 'Lights off, we sleep',
    own: 'Decorate takes your own 3D models', out: 'What a day', thanks: 'Thank you!', hung: 'It hangs. Beautiful!', new: 'Ooh, new!',
  },
}
/** The clock on the wall, pressed: the time, and what it means. */
export function clockLine(lang: Lang, h: number, m: number): string {
  const lunch = h === 13
  const late = h >= 18
  const soon = h === 17
  if (lang === 'en') return `${h}:${String(m).padStart(2, '0')}. ${lunch ? 'Lunch!' : late ? 'Time to go home!' : soon ? 'Almost home!' : 'Time flies!'}`
  return `${h} 点${m ? ` ${m} 分` : '整'}。${lunch ? '吃饭啦！' : late ? '该回家啦！' : soon ? '快下班了！' : '时间过得真快！'}`
}
/** The hands of it, in degrees. */
export const handsAt = (h: number, m: number) => ({ hour: ((h % 12) + m / 60) * 30, minute: m * 6 })

/** A snack, as a note in the chat says it. */
export const ONE_OF: Record<FoodKind, string> = { toast: 'some toast', popcorn: 'popcorn', icecream: 'an ice cream', boba: 'a boba', cake: 'a cake', durian: 'durian' }
export const FOOD_NAME: Record<FoodKind, string> = { toast: 'Toast', popcorn: 'Popcorn', icecream: 'Ice cream', boba: 'Boba', cake: 'Cake', durian: 'Durian' }
