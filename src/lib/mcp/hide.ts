/**
 * What an AI agent never gets, whoever's session it reads under (2026-12-24): NRICs, passport numbers, the keys and codes
 * that open something, and all but the last four digits of a bank account. Everything the agent reads leaves the portal
 * for the AI provider, so these are taken out here, on top of what the database already keeps back.
 *
 * By the field's NAME, spelled either way (`bank_account_no`, `bankAccountNo`), at any depth; and wherever it stands in a
 * text, an NRIC by its shape and a password by the word before it.
 */

export const HIDDEN = '[hidden]'

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')

const IDENTITY_OR_KEY =
  /nric|passport|^ic(no|number)?$|password|secret|token|apikey|p256dh|^auth$|^endpoint$|pinhash|^pin$|signature|sha256|keyhash|(link|link2|cal|cal2|guest)code$/
/** A payment request's payee account is `payeeAccount` (2026-12-27: whoever approves it reads it whole on the page — never here). */
const ACCOUNT_NUMBER = /account(no|number)2?$|^accno$|^payeeaccount$/
const NRIC_SHAPE = /\b\d{6}-\d{2}-\d{4}\b/g
/**
 * An NRIC typed without its dashes: twelve digits that open on a day (a payee's name on a real voucher held one, 2026-12-26).
 * Not a mobile's, 601…, which looks the same — so one of somebody born in the last months of 1960 is not caught.
 */
const NRIC_UNDASHED = /(?<![\d-])(?!601)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{6}(?!\d)/g
/** What opens something, typed into a remark or a chat: "Password: abc123", and a door's, a mailbox's or a lock's digits. */
const PASSWORD_SAID = /((?:\bpass ?word|\bpass ?code|\bpwd|\bpw|密码|密碼)\s*(?:[:：=]\s*|is\s+(?=\S*\d)))[^\s,;，；。]*[^\s,;.，；。]/gi
const CODE_SAID = /(pass ?word|pass ?code|pin (?:code|number|no\.?)|(?:door|access|gate|key|lock ?box) code|lock ?box|密码|密碼)(\s*(?:is|are|是|为|為)?\s*[:：=]?\s*)[#*]?\d[\d#*-]*/gi
/** What a row about one field calls that field by: `{ key: 'bank_account_no', from, to }`, `{ config_key: 'director_pin_hash', … }`. */
const NAMES_A_FIELD = ['key', 'field', 'column', 'column_name', 'config_key', 'label'] as const

/** A column whose value is hidden, wholly or in part — it may not be filtered or sorted by either. */
export function isHiddenField(name: string): boolean {
  const key = plain(name)
  return IDENTITY_OR_KEY.test(key) || ACCOUNT_NUMBER.test(key)
}

function hideField(name: string, value: unknown): unknown {
  if (value === null || typeof value === 'boolean') return value
  if (ACCOUNT_NUMBER.test(plain(name)) && (typeof value === 'string' || typeof value === 'number')) {
    if (typeof value === 'string' && /^•+ ?\w{1,4}$/.test(value)) return value // its last four already
    const digits = String(value).replace(/\W/g, '')
    return digits.length > 6 ? `••••${digits.slice(-4)}` : digits ? HIDDEN : value
  }
  return HIDDEN
}

/**
 * The code that opens a public link, under a name other answers use for something harmless — by the report that hands it to
 * the page drawing the link (2026-12-26): the Library's shares and the links kept in it — on a task, too, and where the page
 * before this one read them —, a Marketing project's PIC links, the CRM's partners, the showrooms' visit log.
 */
export const LINK_CODES: Readonly<Record<string, ReadonlySet<string>>> = {
  mkt_lib_tree: new Set(['code']),
  mkt_lib_list: new Set(['url']),
  mkt_task_library: new Set(['url']),
  mkt_library: new Set(['code', 'url']),
  mkt_project: new Set(['link', 'link2']),
  mkt_product_project: new Set(['link', 'link2']),
  crm_partner_links_read: new Set(['code']),
  showroom_log_admin: new Set(['code']),
}

/** A text with what is private taken out of it. */
export const hideInText = (text: string): string =>
  text.replace(NRIC_SHAPE, HIDDEN).replace(NRIC_UNDASHED, HIDDEN).replace(CODE_SAID, `$1$2${HIDDEN}`).replace(PASSWORD_SAID, `$1${HIDDEN}`)

/** `also`: the fields hidden in this one answer besides (`LINK_CODES`). */
export function hidePrivate(value: unknown, also?: ReadonlySet<string>): unknown {
  if (typeof value === 'string') return hideInText(value)
  if (Array.isArray(value)) return value.map(v => hidePrivate(v, also))
  if (value === null || typeof value !== 'object') return value
  const row = value as Record<string, unknown>
  const aboutPrivate = NAMES_A_FIELD.some(k => typeof row[k] === 'string' && isHiddenField(row[k]))
  const hidden = (name: string, v: unknown) => v !== null && (also?.has(name) || (aboutPrivate && typeof v === 'string' && v !== '' && !(NAMES_A_FIELD as readonly string[]).includes(name)))
  return Object.fromEntries(Object.entries(row).map(([name, v]) => [name, isHiddenField(name) ? hideField(name, v) : hidden(name, v) ? HIDDEN : hidePrivate(v, also)]))
}
