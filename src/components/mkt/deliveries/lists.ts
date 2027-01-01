import type { DeliveredSofa } from '@/lib/marketing/deliveries'
import { sofaWords } from '@/lib/marketing/stories'
import type { DropList } from '../frame/Drop'

/** Which of a delivery's sofas a photo shows: asked where it brought two of one model that are not the same. */
export const whichSofa = (sofas: readonly DeliveredSofa[], then: (i: number) => void): DropList => ({
  label: 'Which sofa?', title: 'Which sofa?', pick: v => then(Number(v)),
  items: sofas.map((x, i) => ({ v: String(i), name: sofaWords(x) || x.code || `Sofa ${i + 1}`, ...(x.seatSize ? { note: x.seatSize } : {}) })),
})
