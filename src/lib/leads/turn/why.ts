// Lead View › AI Agent, one message answered (2027-01-02, PR 4 of its plan): the reasons a chat goes to a person and the checks a reply goes
// through, by name — what the page shows, and the browser loads without the engine behind them.

// ── Why a chat goes to a person ──────────────────────────────────────────────

/** Fixed, the same for every brand: nobody can switch one off. The AI gives one of these, and code checks the first six itself. */
export const HANDS = {
  asks_if_ai: 'The customer asks whether it is an AI',
  wants_person: 'The customer asks for a person',
  angry: 'The customer is angry or complains',
  haggling: 'The customer wants a lower price than the list or the promotions',
  came_before: 'The customer came to the showroom or bought before',
  named_person: 'The customer asks for somebody by name',
  blocked_topic: 'It is a topic this brand does not let the AI answer',
  unsure: 'It has no answer to anything that was asked',
  goal_reached: 'The goal is reached',
  brand_rule: 'This brand’s own rules say so',
} as const
/** Code's own reasons: the AI is not asked. */
export const STOPS = {
  check: 'The reply did not pass the check, twice', slow: 'It was not ready in 40 seconds', down: 'Claude did not answer', declined: 'Claude would not answer this one',
  format: 'Claude’s answer could not be read', day: 'Today’s spending limit is reached', month: 'This month’s spending limit is reached',
  photo: 'The customer’s photo is one for a person', video: 'The customer sent a video', late: 'The customer’s photo could not be opened in time',
} as const
export type Hand = keyof typeof HANDS
export type Stop = keyof typeof STOPS
export const whyHanded = (w: Hand | Stop): string => (w in HANDS ? HANDS[w as Hand] : STOPS[w as Stop])

// ── A customer's photo ───────────────────────────────────────────────────────

/** What a photo can be, and what becomes of it (PR 5): the same for every brand. `person`: the AI does not answer it. */
export const SHOWS = {
  payment: { name: 'A payment slip, a receipt or a page of a bank', person: true, then: '' },
  personal: { name: 'An IC, a bank card, a medical paper or another private document', person: true, then: '' },
  order: { name: 'An order, an invoice or a delivery note', person: true, then: '' },
  damage: { name: 'Furniture that is broken, torn, stained or wrong', person: true, then: '' },
  private: { name: 'A screenshot of a chat, a map or an address', person: true, then: '' },
  ours: { name: 'Our own advert, post or price tag', person: false, then: 'The product on it is looked up. The price on the picture is not used: it may be an old one.' },
  furniture: { name: 'Furniture that is not ours, or nobody can tell whose', person: false, then: 'Our nearest to it, said to be close, never to be the same. Nothing bad about the other.' },
  room: { name: 'A room or a floor plan', person: false, then: 'Its colours and its style. The measurements are asked, never read off a photo.' },
  unclear: { name: 'A photo that is too dark, blurred or cut off to tell', person: false, then: 'Another photo is asked for. No guessing.' },
  other: { name: 'Something else, as a sticker or a greeting', person: false, then: 'The words that came with it are answered.' },
} as const satisfies Record<string, { name: string; person: boolean; then: string }>
export type Shows = keyof typeof SHOWS

// ── What is checked ──────────────────────────────────────────────────────────

/** As the Tools tab lists them. */
export const CHECKS = {
  price: ['Prices', 'Each RM figure was looked up for this message or stands in a fixed answer, and is the very one of that product, size and fabric.'],
  facts: ['Addresses, hours, sizes, years', 'As they stand in General info, the POS or a fixed answer. Lifetime is said of the sofa’s frame alone.'],
  files: ['Photos and video', 'Only what this turn’s look-up gave: published, or a home Marketing pressed Use on.'],
  delivery: ['Delivery', 'The fee only when asked, and never free or waived.'],
  voucher: ['Vouchers', 'Never brought up, never an amount or how many are left.'],
  name: ['The internal name', 'What the team calls the AI never reaches a customer.'],
  person: ['Who is writing', 'Never says it is a person, never makes up a name or a past, and does not speak of itself as an AI.'],
  done: ['What was done', 'No “booked for you”, “sent to you”, “I asked my colleague” unless it happened.'],
  claim: ['Payments and complaints', 'Never that money arrived, nor that it is given back where no look-up says so; and of a complaint, never whose fault it is, nor that it will be replaced, repaired or refunded.'],
  stopped: ['Products no longer sold', 'One switched off in Modular is only said to be no longer sold.'],
  discount: ['Discounts and gifts', 'None beyond the promotions looked up this turn.'],
  photo: ['A customer’s photo', 'Ours is close to what is on it, never the very same one.'],
  ad: ['The ad they came from', 'Where somebody said what it is about, the customer is not asked again whether they want a sofa or a mattress.'],
  hand: ['Hand-over', 'A customer who asks for a person, asks if it is an AI, is angry, haggles or came before goes to a person.'],
  shape: ['Length', 'At most three buttons of 20 letters, and three photos or one video.'],
} as const satisfies Record<string, readonly [string, string]>
export type CheckId = keyof typeof CHECKS
