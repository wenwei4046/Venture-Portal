/**
 * The portal's own work on a clock: every cron of vercel.json, its pace in minutes, and each of its steps that may fail alone. A new
 * cron, or a new step of one, gets its line here (job-list.test.ts). Each report brings the list to the watch (check-in.ts), which
 * keeps the keys alone, so they are not for changing: what was kept under an old one is left without a name.
 */
export interface JobStep {
  name: string
  /** Who feels it when it fails: as Problems says it. */
  affects: string
  /** What it does: for the prompt. */
  zh: string
  /** It tries each thing once: what it fails at is not tried again, so one run with nothing but failures is a problem, until something goes. */
  once?: true
  /** Where somebody can put right by hand what it left. */
  byHand?: string
}
export interface Job {
  name: string
  path: string
  /** Minutes from one run to the next. */
  every: number
  /** Who feels it when it does not run at all. */
  affects: string
  steps: Readonly<Record<string, JobStep>>
}

const PHONES = 'Everybody with the app. What the portal tells their phones comes late, or never.'
const SHEETS = 'Sales & Marketing Report and Showroom visits. They show what the sheets said before.'
const FOLLOW_UPS = 'Customers who have not replied. They get no follow-up.'
const BOOKED = 'Customers with a visit booked. Nobody reminds them.'
const ORDERS = 'IR and DC. Commission Calculation misses their newest orders.'
/** A Bin that is not emptied hurts nobody that day; but what it holds was to be gone. */
const KEPT = 'Nobody today. Files that should be gone are still kept.'

export const JOBS = {
  push: {
    name: 'Phone notifications', path: '/api/push-flush', every: 5, affects: PHONES,
    steps: {
      outbox: { name: 'Phone notifications', affects: PHONES, zh: '读出等着要送的手机通知' },
      send: { name: 'Phone notifications', affects: PHONES, zh: '把通知送去手机' },
    },
  },
  sheets: {
    name: 'Showroom sheets', path: '/api/report-sync', every: 5, affects: SHEETS,
    steps: { read: { name: 'Showroom sheets', affects: SHEETS, zh: '把门市的 Google Sheet 读进 Sales & Marketing Report' } },
  },
  chats: {
    name: 'Lead View messages', path: '/api/lead-sync', every: 5, affects: 'Customer Service. Comments, and messages Meta did not hand over by itself, stay missing.',
    steps: {
      chats: { name: 'Messenger and Instagram chats', affects: 'Customer Service. A message Meta did not hand over by itself stays missing.', zh: '跟 Meta 核对 Messenger 和 Instagram 的对话，把漏掉的补进 Lead View' },
      comments: { name: 'Comments on posts and ads', affects: 'Customer Service. New comments do not come into Lead View.', zh: '把 Facebook 和 Instagram 的留言读进 Lead View' },
      photos: { name: 'Photos customers send', affects: 'Customer Service. Meta keeps them for a while only, so some may be lost.', zh: '在 Meta 删掉之前，把顾客送来的照片存一份' },
      voices: { name: 'Voice notes in words', affects: 'Customer Service. New voice notes have no words under them, and the AI Agent passes those chats to a person.', zh: '把语音送去 ElevenLabs 写成文字，写完在那边删掉' },
    },
  },
  'follow-ups': {
    name: 'Lead follow-ups', path: '/api/lead-follow-up', every: 5, affects: 'Customers who have not replied, or have a visit booked. They get no follow-up and no reminder.',
    steps: {
      reminders: { name: 'Visit reminders', affects: BOOKED, zh: '找出今天要提醒的预约，叫 AI Agent 看聊天、写提醒' },
      'reminders-sent': { name: 'Visit reminders', affects: BOOKED, zh: '把预约提醒送去 Messenger 或 Instagram', once: true, byHand: 'Lead View › Calendar › Remind by hand: whom, and why' },
      'follow-ups': { name: 'Lead follow-ups', affects: FOLLOW_UPS, zh: '找出今天要 follow-up 的顾客，写进对话' },
      'follow-ups-sent': { name: 'Lead follow-ups', affects: FOLLOW_UPS, zh: '把 follow-up 送去 Messenger 或 Instagram', once: true, byHand: 'Lead View › Reply rules › Follow-up: how many failed, and what Meta said last' },
    },
  },
  'conts-orders': {
    name: 'The Conts orders', path: '/api/conts/orders-sync', every: 5, affects: ORDERS,
    steps: { read: { name: 'The Conts orders', affects: ORDERS, zh: '把 The Conts ERP 的订单读进 IR 和 DC 的 Commission Calculation' } },
  },
  hourly: {
    name: 'Hourly work', path: '/api/member-queue', every: 60, affects: 'Salespeople, HR and Marketing. Nobody is reminded of anything, and nothing old is cleared.',
    steps: {
      seats: { name: 'Seats waiting list', affects: 'Nobody today. HR gives out the seats itself.', zh: 'Revenue 位子的 waiting list' },
      replacements: { name: 'Replacements on their day', affects: 'The Revenue team. A replacement HR set for today is not carried out.', zh: '到了日子就执行 HR 排好的 replacement' },
      'crm-reminders': { name: 'CRM reminders', affects: 'Salespeople. Nobody is told of a customer who waits, or of tomorrow’s visits.', zh: '写 CRM 的提醒：客人在等、明天有约' },
      leave: { name: 'Leave that has begun', affects: 'Uplines. They are not told that somebody’s leave has begun.', zh: '有人开始放假，通知他的 upline' },
      terms: { name: 'Probation and contract ends', affects: 'HR. Nobody is reminded of an end that comes near.', zh: '试用期或合约快到期，提醒 HR' },
      'monthly-tasks': { name: 'Marketing’s monthly tasks', affects: 'Marketing. This month’s tasks are not made by themselves.', zh: '每个月自动开 Marketing 的工作' },
      'ads-reports': { name: 'Ads reports that are due', affects: 'Marketing. Nobody is told that one is due.', zh: 'Ads report 到期没有发，提醒负责的人' },
      'late-stages': { name: 'Marketing tasks that are late', affects: 'Marketing. Nobody is told that a task is late.', zh: 'Marketing 的工作迟了，提醒负责的人' },
      'ad-status': { name: 'Which ads still run', affects: 'The CRM. Running and Paused are old.', zh: '问 Meta 哪些广告还在跑' },
      'fb-blocked': { name: 'Who blocked us on Messenger', affects: 'The CRM. Somebody who blocked us still looks as if they can be reached.', zh: '问 Meta 哪些顾客把我们 block 了' },
      'crm-files': { name: 'Files customers send to the CRM', affects: 'Salespeople. Meta keeps them for a while only, so some may be lost.', zh: '在 Meta 删掉之前，把顾客送来 CRM 的文件存一份' },
      'hiring-files': { name: 'Hiring’s old files', affects: KEPT, zh: '清 Hiring 和 Talent Bank 的旧文件' },
      'data-center': { name: 'The Data center’s Bin', affects: KEPT, zh: '清 Data center 的 Bin' },
      dustbin: { name: 'Marketing’s Dustbin', affects: KEPT, zh: '清 Marketing 的 Dustbin' },
      'old-products': { name: 'Marketing’s deleted products', affects: KEPT, zh: '清 Marketing 删掉的 product 和它的照片' },
      'driver-photos': { name: 'Drivers’ old photos', affects: KEPT, zh: '清 driver 拍的旧照片' },
      'story-photos': { name: 'Photos on product stories', affects: 'The 2990 POS. A story may miss a photo, or show one that was taken off.', zh: '把 product story 的照片放到平板看得到的地方' },
      files: { name: 'Files nobody needs', affects: KEPT, zh: '清 R2 里没有人用的文件' },
      'conts-skus': { name: 'The Conts products and prices', affects: 'IR. Quotes may show an old price.', zh: '把 The Conts ERP 的 SKU 和价钱读进 IR SKU Master' },
    },
  },
} as const satisfies Record<string, Job>

export type JobKey = keyof typeof JOBS
export type StepKey<J extends JobKey> = keyof (typeof JOBS)[J]['steps'] & string

/** Every job and its pace, as each report tells it. */
export const PACES: Readonly<Record<string, number>> = Object.fromEntries(Object.entries(JOBS).map(([key, job]) => [key, job.every]))

/** What the watch has under a key. Undefined: nothing of that name here any more. */
export const jobOf = (key: string): Job | undefined => (Object.hasOwn(JOBS, key) ? JOBS[key as JobKey] : undefined)
export const stepOf = (job: string, step: string): JobStep | undefined => {
  const steps = jobOf(job)?.steps
  return steps && Object.hasOwn(steps, step) ? steps[step] : undefined
}
