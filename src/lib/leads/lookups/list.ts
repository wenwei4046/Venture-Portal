// Lead View › AI Agent › Tools (2027-01-02): the six look-ups by name — what the page calls each, what the AI is told of it, what it takes —
// and the shape of what one answers. How each answers is in tools.ts, which the browser never needs.

// ── What an answer is ────────────────────────────────────────────────────────

/** A file the AI may send: one this answer named, and no other. */
export interface Media { id: string; kind: 'photo' | 'video'; shows: string; mime: string; path?: string; url?: string; small?: string }
/** `rm`: from this column on, every figure is in RM and written without it. */
export interface Table { head: string[]; rows: string[][]; rm?: number }
export interface Part { title: string; lines?: string[]; table?: Table; media?: Media[] }
/**
 * found: it can be answered from this. none: there is nothing like it here. off: it is no longer sold. unknown: this brand has no such
 * thing in the system yet.
 */
export interface Answer { is: 'found' | 'none' | 'off' | 'unknown'; parts: Part[]; rules: string[]; missing: Missing[] }
/** Something the system should have and does not: what, and of which product or what else. */
export interface Missing { what: string; about: string }

// ── What each one takes ──────────────────────────────────────────────────────

export type ToolId = 'search_products' | 'get_product' | 'get_product_media' | 'get_promotions' | 'get_campaigns' | 'get_store_info'
/** `label`, `eg`: how the page asks for it. The AI is told the rest. */
export type Field = { label: string; eg?: string; description: string } & ({ type: 'string'; enum?: readonly string[] } | { type: 'integer' })
export interface Tool {
  id: ToolId
  /** What the AI Agent page calls it, and what it is for. */
  name: string
  does: string
  /** What the AI is told of it. */
  about: string
  fields: Record<string, Field>
}

/** What a customer may be after, and what the POS calls it. */
export const KINDS = { sofa: ['SOFA'], mattress: ['MATTRESS'], 'bed frame': ['BEDFRAME'], dining: ['DINING'], accessory: ['ACCESSORY', 'FABRIC_ACCESSORY'] } as const
export const SIZE_OF: Record<string, string> = { single: 'S', 'super single': 'SS', queen: 'Q', king: 'K', 'super king': 'SK' }
const any = <T extends string>(l: readonly T[]) => ['any', ...l]

// ── The six ──────────────────────────────────────────────────────────────────

const PRODUCT: Field = { label: 'Product', eg: 'Name or code', type: 'string', description: 'The product’s name or code as the customer, the ad or search_products says it, old or new: "Sellat" and "2392" are the same one.' }
export const TOOLS: readonly Tool[] = [
  {
    id: 'search_products', name: 'Find a product', does: 'Finds products by what a customer says: the kind, how many seats, the shape, the size, the budget, or a name.',
    about: 'Finds products this brand sells today, five at most, each with its lowest price and what that price is for. Use it when a customer describes what they want, asks what there is, or names a product you have not looked up. Leave anything the customer did not say at "any", 0 or "".',
    fields: {
      words: { label: 'Name or code', eg: 'If one was said', type: 'string', description: 'A product name or code the customer said, or "firm" or "soft" of a mattress, else "". Never a colour or a size.' }, kind: { label: 'Kind', type: 'string', enum: any(Object.keys(KINDS)), description: 'What kind of product.' },
      seats: { label: 'Seats', eg: 'e.g. 3', type: 'integer', description: 'A sofa for how many people, a chaise counting as one seat. 0 when not said.' }, shape: { label: 'Shape', type: 'string', enum: any(['straight', 'L-shape', 'corner', 'recliner']), description: 'The shape of a sofa.' },
      size: { label: 'Bed size', type: 'string', enum: any(Object.keys(SIZE_OF)), description: 'The size of a mattress or a bed frame.' }, covered: { label: 'Covered in', eg: 'leather, grey …', type: 'string', description: 'What a sofa or a bed frame should be covered in, in English: "leather", "half leather", "fabric", a fabric series, a colour as "grey", or what it should stand, as "waterproof" or "pet friendly". "" when not said.' },
      budget: { label: 'Budget, RM', eg: 'e.g. 4000', type: 'integer', description: 'The most the customer wants to pay, in RM. 0 when not said.' },
    },
  },
  {
    id: 'get_product', name: 'One product', does: 'Everything there is to say of one product: sizes, fabrics, what each costs, its warranty, and what Marketing published of it.',
    about: 'One product, whole: its sizes, the fabrics and leathers it comes in, what each sofa or size costs in each of them, the extras, its warranty, guarantee and trial, and what Marketing has published of its measurements, its materials, its comfort and where it is made. Use it before saying any price, size, fabric, material, origin or warranty. Say the layout, size and fabric the customer named to get just those.',
    fields: {
      product: PRODUCT, layout: { label: 'Sofa layout', eg: '3-seater, L-shape, 2A + L', type: 'string', description: 'A sofa’s layout: "3-seater", "L-shape", "corner", "recliner", or its pieces as "2A + L"; "pieces" for what each single piece costs; "" for all of them.' },
      size: { label: 'Size', eg: '28, or queen', type: 'string', description: 'A sofa’s seat size in inches as "28", or a bed size as "queen"; "" for all.' }, fabric: { label: 'Fabric', eg: 'Series, colour, leather', type: 'string', description: 'A fabric series or colour the customer named, or "leather", "half leather", "full leather", "fabric", or what it should stand, as "waterproof" or "pet friendly"; "" for all.' },
    },
  },
  {
    id: 'get_product_media', name: 'Photos and video', does: 'Photos or a video of one product that may be sent: published ones, and customers’ homes Marketing pressed Use on.',
    about: 'Photos (three at most) or one video of a product that may be sent to a customer, each with its id and what it shows. Use it when the customer asks to see a product, or a picture would help them choose. Send by id only what it gives you.',
    fields: { product: PRODUCT, show: { label: 'Show', type: 'string', enum: ['photos', 'video'], description: 'Photos, or a video.' }, of: { label: 'Of what', eg: 'e.g. headrest', type: 'string', description: 'What they want to see of it, as "headrest" or "in a home"; "" for any.' } },
  },
  {
    id: 'get_promotions', name: 'Promotions', does: 'What is on in the POS today: what to buy, what is got with it, and how many.',
    about: 'The promotions on today: what the customer buys and what they get with it, at a special price or free. Use it when a customer asks for a promotion, an offer or a free gift, or before naming one.',
    fields: { product: { label: 'Product', eg: 'Empty for all', type: 'string', description: 'Only the promotions with this product, or with a kind as "mattress"; "" for all.' } },
  },
  {
    id: 'get_campaigns', name: 'Campaigns', does: 'Marketing’s campaigns that run today and may be told to customers: what each is about, on which products, until when. What one gives is the promotions’ to say. Each has a switch on its own page, under What AI reads, off until somebody turns it on.',
    about: 'The campaigns this brand is running that customers may be told of: the theme, the dates, the products. It never gives a price or a discount. Use it when a customer asks about an event, a fair or a campaign.',
    fields: {},
  },
  {
    id: 'get_store_info', name: 'Showrooms and delivery', does: 'General info’s showrooms and instalments, the warranty Marketing wrote for each kind of product, and the POS’s delivery fee, which is said only when a customer asks.',
    about: 'The showrooms with their address, hours and map link; or the instalment plans; or the warranty, guarantee and trial of each kind of product, when no product was named; or the standard delivery fee and what can be added to an order. Use it before saying any of these. Ask for delivery only when the customer asked about delivery.',
    fields: { about: { label: 'About', type: 'string', enum: ['showrooms', 'instalments', 'warranty', 'delivery'], description: 'Which of them.' } },
  },
]
export const toolOf = (id: string) => TOOLS.find(t => t.id === id) ?? null
/** As the API takes a tool whose arguments must fit: every part required, no part beside them. */
export const schemaOf = (t: Tool) => ({
  type: 'object' as const, required: Object.keys(t.fields), additionalProperties: false as const,
  properties: Object.fromEntries(Object.entries(t.fields).map(([k, f]) => [k, { type: f.type, description: f.description, ...('enum' in f && f.enum ? { enum: [...f.enum] } : {}) }])),
})

/** Where a tool reads for a brand, what is there, and when it last changed. An old day is no fault: the POS sends its list when something in it changes. */
export interface Source { from: string; has: string; at: string | null }
