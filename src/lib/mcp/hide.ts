/**
 * What an AI agent never gets, whoever's session it reads under (2026-12-24): NRICs, passport numbers, the keys and codes
 * that open something, and all but the last four digits of a bank account. Everything the agent reads leaves the portal
 * for the AI provider, so these are taken out here, on top of what the database already keeps back.
 *
 * By the field's NAME, spelled either way (`bank_account_no`, `bankAccountNo`), at any depth; and an NRIC by its shape,
 * wherever it stands in a text.
 */

export const HIDDEN = '[hidden]'

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')

const IDENTITY_OR_KEY =
  /nric|passport|^ic(no|number)?$|password|secret|token|apikey|p256dh|^auth$|^endpoint$|pinhash|^pin$|signature|sha256|keyhash|(link|link2|cal|cal2|guest)code$/
const ACCOUNT_NUMBER = /account(no|number)2?$|^accno$/
const NRIC_SHAPE = /\b\d{6}-\d{2}-\d{4}\b/g

/** A column whose value is hidden, wholly or in part — it may not be filtered or sorted by either. */
export function isHiddenField(name: string): boolean {
  const key = plain(name)
  return IDENTITY_OR_KEY.test(key) || ACCOUNT_NUMBER.test(key)
}

function hideField(name: string, value: unknown): unknown {
  if (value === null || typeof value === 'boolean') return value
  if (ACCOUNT_NUMBER.test(plain(name)) && (typeof value === 'string' || typeof value === 'number')) {
    const digits = String(value).replace(/\W/g, '')
    return digits.length > 6 ? `••••${digits.slice(-4)}` : digits ? HIDDEN : value
  }
  return HIDDEN
}

export function hidePrivate(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(NRIC_SHAPE, HIDDEN)
  if (Array.isArray(value)) return value.map(hidePrivate)
  if (value === null || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value).map(([name, v]) => [name, isHiddenField(name) ? hideField(name, v) : hidePrivate(v)]),
  )
}
