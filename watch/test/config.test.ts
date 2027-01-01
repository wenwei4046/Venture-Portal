import { describe, expect, it } from 'vitest'
import config from '../wrangler.jsonc?raw'

// What the watch may hold, kept by a test: names of secrets, never a value, and never the key that passes every row policy.

const settings = JSON.parse(config.replace(/^\s*\/\/.*$/gm, '')) as {
  triggers: { crons: string[] }
  routes: unknown[]
  workers_dev: boolean
  preview_urls: boolean
  vars: Record<string, string>
  secrets: { required: string[] }
}
const sources = import.meta.glob('../{src,scripts,migrations}/**/*', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('wrangler.jsonc', () => {
  it('runs every minute, at one address — no workers.dev, no preview links beside Access', () => {
    expect(settings.triggers.crons).toEqual(['* * * * *'])
    expect(settings.routes).toHaveLength(1)
    expect([settings.workers_dev, settings.preview_urls]).toEqual([false, false])
  })

  it('names its secrets and holds only addresses', () => {
    expect(Object.keys(settings.vars).filter((name) => /KEY|SECRET|TOKEN|PASSWORD|EMAIL/.test(name))).toEqual([])
    for (const value of Object.values(settings.vars)) for (const address of value.split(',')) expect(address).toMatch(/^https:\/\/[\w.-]+$/)
    expect(settings.secrets.required.filter((name) => name in settings.vars)).toEqual([])
  })
})

describe('the source', () => {
  it('asks for no service-role key, and carries no key of any kind', () => {
    const files = Object.entries(sources)
    expect(files.length).toBeGreaterThan(12)
    for (const [file, text] of files) {
      expect(text, file).not.toMatch(/SERVICE_ROLE/)
      // A JWT, a Supabase key, a private key's scalar or an uncompressed P-256 point.
      expect(text, file).not.toMatch(/eyJ[\w-]{20,}|sb_(secret|publishable)_\w{8,}|["'`][\w-]{43}["'`]|["'`]B[\w-]{86}["'`]|BEGIN [A-Z ]*PRIVATE KEY/)
      expect(text, file).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/)
    }
  })
})
