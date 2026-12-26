// The PIC's links of a task (②a-4, ②a-5): each PIC their own — to copy, or to send on WhatsApp with what waits for them.
// Pure.

import { linkUrl, whatsappUrl } from './project'
import { picMessage, picWaiting, type MktTaskPage } from './task'

export interface PicLinkTo {
  who: string
  url: string
  /** WhatsApp with the message written; null without a number. */
  wa: string | null
}

export function picLinks(page: Pick<MktTaskPage, 'project' | 'stages'>, origin: string): PicLinkTo[] {
  const p = page.project
  const pm = p.picMinutes?.status === 'minutes' ? null : p.picMinutes
  const from = p.picLink ?? pm
  if (!from) return []
  const waits = picWaiting(page)
  return [
    { who: from.pic, code: from.link, number: from.whatsapp },
    { who: from.pic2, code: from.pic2.trim() ? from.link2 : null, number: from.whatsapp2 },
  ].flatMap(x => {
    if (!x.code) return []
    const who = x.who.trim() || 'PIC'
    const url = linkUrl(origin, x.code)
    return [{ who, url, wa: whatsappUrl(x.number, picMessage(who, p.title, url, waits)) }]
  })
}
