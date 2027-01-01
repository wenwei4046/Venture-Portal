// Lead View v2 › AI Agent (2026-11-02, the v2 handoff §7.12): the page's left lists' categories. The settings and the prompt are agent.ts's.

/** Fixed answers' three lists, as drawn: Payment · Delivery · Product, by the question's words. */
export const FAQ_CATS: ReadonlyArray<['pay' | 'del' | 'prod', string, string]> = [['pay', 'Payment', 'credit-card'], ['del', 'Delivery', 'truck'], ['prod', 'Product', 'sofa']]
export function faqCat(q: string): 'pay' | 'del' | 'prod' {
  if (/instal|pay|price|cash|card|bayar|分期|付款/i.test(q)) return 'pay'
  if (/deliver|penang|ship|送/i.test(q)) return 'del'
  return 'prod'
}

/** The playbook's three lists, as drawn: Price · Hesitating · Choosing, by the situation's name. */
export const PLAY_CATS: ReadonlyArray<['price' | 'hes' | 'choose', string, string]> = [['price', 'Price', 'badge-dollar-sign'], ['hes', 'Hesitating', 'hourglass'], ['choose', 'Choosing', 'list-checks']]
export function pbCat(name: string): 'price' | 'hes' | 'choose' {
  if (/expens|price|cheap|mahal|贵|貴/i.test(name)) return 'price'
  if (/which|sure|choose|compare/i.test(name)) return 'choose'
  return 'hes'
}
