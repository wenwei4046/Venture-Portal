import type { Campaign } from '@/lib/leads/campaign'
import type { BusinessHours, LeadInfo } from '@/lib/leads/info'
import type { PhoneInsight, PhonePeriod } from '@/lib/leads/insight'
import type { StaffLeave } from '@/lib/leads/pages'

/**
 * Part ③'s sample as LeadPhone.dc.html has it (renderVals: `F` per period, `brandRates`, `campaigns`, Profile's Lead View
 * line, open till 22:00) on the brands of `leadSample` — for the tests and the local preview.
 */
export function pagesSample(): {
  insight: Record<PhonePeriod, PhoneInsight>
  campaigns: Campaign[]
  info: LeadInfo
  hours: BusinessHours
  leave: StaffLeave[]
} {
  const LABELS = ['Chats', 'Got phone', 'Handed to sales', 'Came to showroom', 'Closed']
  const F: Record<PhonePeriod, number[]> = { '7': [58, 31, 22, 9, 4], '30': [241, 132, 97, 41, 18], q: [612, 340, 251, 104, 47] }
  const RATES: Array<[string, number, number]> = [['2990s', 0.55, 0.58], ['2990s mini', 0.2, 0.46], ['Carress', 0.25, 0.55]]
  const insight = Object.fromEntries((Object.keys(F) as PhonePeriod[]).map(p => [p, {
    funnel: F[p].map((n, i) => ({ label: LABELS[i], n })),
    brands: RATES.map(([name, share, rate]) => { const chats = Math.round(F[p][0] * share); return { name, chats, phones: Math.round(chats * rate) } }),
    onlyTests: false,
  }])) as Record<PhonePeriod, PhoneInsight>

  const campaign = (over: Partial<Campaign> & Pick<Campaign, 'id' | 'brandId' | 'name' | 'status'>): Campaign => ({
    channel: 'all', audience: {}, body: '', buttons: [], scheduledAt: null, sentAt: null, sentByName: '', updatedByName: 'Kai Yee', updatedAt: '2026-11-20T02:00:00Z',
    sent: 0, paid: 0, replied: 0, phones: 0, ...over,
  })
  const campaigns = [
    campaign({ id: 'c-raya', brandId: 'b-2990', name: 'Raya sofa promo', status: 'sent', sentAt: '2026-11-12T02:00:00Z', sentByName: 'Kai Yee', sent: 184, paid: 60, replied: 41, phones: 17, bought: 9 }),
    campaign({ id: 'c-yearend', brandId: 'b-carress', name: 'Year-end mattress sale', status: 'scheduled', scheduledAt: '2026-11-30T02:00:00Z' }),
    campaign({ id: 'c-pj', brandId: 'b-2990', name: 'New showroom PJ', status: 'draft' }),
  ]

  const info: LeadInfo = {
    cats: [
      { id: 'cat-show', kind: 'showroom', label: 'Showrooms', icon: 'store', custom: false },
      { id: 'cat-del', kind: 'topic', label: 'Delivery', icon: 'truck', custom: false },
      { id: 'cat-pay', kind: 'topic', label: 'Payment methods', icon: 'credit-card', custom: false },
      { id: 'cat-war', kind: 'topic', label: 'Warranty and returns', icon: 'shield-check', custom: false },
    ],
    cards: [
      { id: 'i-kj', catId: 'cat-show', brandId: 'b-2990', brandIds: ['b-2990'], name: '2990s Kelana Jaya', code: 'kj', status: 'on', validFrom: null, validUntil: null, note: 'Free parking at the back.', uses: [],
        fields: [
          { key: 'address', label: 'Address', value: '12, Jalan SS 7/26, Kelana Jaya, 47301 Petaling Jaya' }, { key: 'hours', label: 'Opening hours', value: '10am – 10pm daily' },
          { key: 'phone', label: 'Phone', value: '03-7880 2990' }, { key: 'maps', label: 'Google Maps', value: 'https://maps.app.goo.gl/kj2990' }, { key: 'waze', label: 'Waze', value: '' },
        ] },
      { id: 'i-tm', catId: 'cat-show', brandId: 'b-carress', brandIds: ['b-carress'], name: 'Carress Taman Maluri', code: 'tm', status: 'on', validFrom: null, validUntil: null, note: '', uses: [],
        fields: [{ key: 'address', label: 'Address', value: '3, Jalan Jejaka, Taman Maluri, 55100 Kuala Lumpur' }, { key: 'hours', label: 'Opening hours', value: '10am – 9pm daily' }, { key: 'phone', label: 'Phone', value: '03-9285 1100' }] },
      { id: 'i-del', catId: 'cat-del', brandId: null, brandIds: [], name: 'Klang Valley', code: 'kv', status: 'on', validFrom: null, validUntil: null, note: '', uses: [],
        fields: [{ key: null, label: 'Lead time', value: '7–14 working days' }, { key: null, label: 'Fee', value: 'Free' }] },
      { id: 'i-pay', catId: 'cat-pay', brandId: null, brandIds: [], name: 'Instalments', code: 'ins', status: 'on', validFrom: null, validUntil: null, note: '', uses: [],
        fields: [{ key: null, label: 'Banks', value: 'Maybank, CIMB, Public Bank' }, { key: null, label: 'Months', value: '6 or 12, 0%' }] },
      { id: 'i-war', catId: 'cat-war', brandId: null, brandIds: [], name: 'Sofa warranty', code: 'war', status: 'on', validFrom: null, validUntil: null, note: '', uses: [],
        fields: [{ key: null, label: 'Frame', value: '5 years' }, { key: null, label: 'Fabric', value: '1 year' }] },
      { id: 'i-old', catId: 'cat-pay', brandId: null, brandIds: [], name: 'Raya cash rebate', code: 'raya', status: 'on', validFrom: null, validUntil: '2026-10-31', note: '', uses: [],
        fields: [{ key: null, label: 'Rebate', value: 'RM 200' }] },
    ],
  }

  const hours: BusinessHours = {
    week: [1, 2, 3, 4, 5, 6, 7].map(day => ({ day, on: true, from: '10:00', to: '22:00' })),
    specials: [{ id: 'sp-xmas', name: 'Christmas', from: '2026-12-25', to: '2026-12-25', mode: 'closed', open: '', close: '' }],
  }
  const leave: StaffLeave[] = [{ id: 'lv-1', userId: 'u-kai', name: 'Kai Yee', from: '2026-12-03', to: '2026-12-04' }]

  return { insight, campaigns, info, hours, leave }
}
