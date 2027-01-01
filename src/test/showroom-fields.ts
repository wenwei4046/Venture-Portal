import type { LogFieldDef, LogKind, LogOption, LogSection } from '@/lib/showroom-log/model'

/** The parts it starts with. */
export const SECTIONS: LogSection[] = [['visit', 'Visit'], ['customer', 'Customer'], ['looking', 'Looking for'], ['result', 'Result'], ['sold', 'When they buy']].map(([v, label]) => ({ v, label }))
/** The form a showroom starts with (mig 20261231090000 › showroom_log_fields_seed), its brand's names given. */
export const showroomFields = (brands: string[]): LogFieldDef[] => {
  const f = (key: string, label: string, kind: LogKind, section: string, must = true, options: LogOption[] = []): LogFieldDef => ({ key, label, kind, section, must, options })
  const o = (l: Record<string, string>): LogOption[] => Object.entries(l).map(([v, label]) => ({ v, label }))
  return [
    f('staff', 'Salesperson', 'one', 'visit'), f('visitOn', 'Date', 'date', 'visit'), f('name', 'Name', 'text', 'customer', false), f('phone', 'Phone', 'text', 'customer', false),
    f('repeat', 'New or repeat', 'one', 'customer', true, o({ new: 'New customer', repeat: 'Repeat customer' })), f('source', 'Source', 'one', 'customer', true, o({ facebook: 'Facebook', instagram: 'Instagram', xhs: 'XHS 小红书' })),
    f('brand', 'Brand', 'one', 'looking', true, brands.map(v => ({ v, label: v === 'Carress' ? 'Carres' : v }))), f('products', 'Products', 'many', 'looking', true, o({ Sofa: 'Sofa', Mattress: 'Mattress', 'Bed frame': 'Bed frame', Dining: 'Dining' })),
    f('status', 'Status', 'one', 'result', true, o({ follow_up: 'Follow Up', close_sales: 'Close Sales', not_buying: 'Failed' })), f('purchaseOn', 'Purchase Date', 'date', 'sold'), f('orderNo', 'Order No.', 'text', 'sold'), f('items', 'Item Purchase', 'many', 'sold'),
    f('addOns', 'Item Add On', 'text', 'sold', false), f('sales', 'Purchase Amount (RM)', 'number', 'sold'), f('remarks', 'Remarks', 'long', 'result', false),
  ]
}

const words = (l: string): LogOption[] => l.split('、').map(v => ({ v, label: v }))
const NOT = '价钱、还在比较、新家还没好、要量尺寸或选颜色、要问家人、送货时间、没有喜欢的款、只是看看、其他'
/** Why, asked of each status (mig 20270101120000 › showroom_log_whys_seed), as the link is handed them: apart from the fields. */
export const showroomWhys = (): LogFieldDef[] => ([['why_follow_up', '为什么还没买', NOT], ['why_close_sales', '为什么买', '款式喜欢、试了舒服、价钱、优惠、送货时间、sales 讲解清楚、朋友介绍、其他'], ['why_not_buying', '为什么不买', NOT]] as const)
  .map(([key, label, choices]) => ({ key, label, kind: 'many', section: 'result', must: true, options: words(choices) }))
