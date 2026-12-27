import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe("the routes of the CRM's leads for Lead Gen OS", () => {
  const source = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')
  const leads = source('src/app/api/leadgen/v1/leads/route.ts'), people = source('src/app/api/leadgen/v1/leads/people/route.ts'), read = source('src/lib/leadgen-feed/leads-read.ts')

  it('read, and write nothing', () => {
    for (const text of [leads, people, read]) expect(text).not.toMatch(/\.(insert|update|upsert|delete)\(/)
    // The one function asked is the read the CRM's own sales figures come from.
    expect([...read.matchAll(/\.rpc\('([a-z_]+)'/g)].map((m) => m[1])).toEqual(['conts_sales_rows'])
    expect(leads + people).not.toMatch(/\.rpc\(/)
  })
  it('leads is asked with a GET, people with a POST whose ids stay out of the address', () => {
    expect([...leads.matchAll(/export async function (\w+)/g)].map((m) => m[1])).toEqual(['GET'])
    expect([...people.matchAll(/export async function (\w+)/g)].map((m) => m[1])).toEqual(['POST'])
    expect(people).not.toMatch(/searchParams/)
  })
  it("ask for the feed's key before anything else, as the orders route does", () => {
    const orders = source('src/app/api/leadgen/v1/orders/route.ts')
    for (const text of [leads, people, orders]) {
      const body = text.slice(text.indexOf('export async function'))
      expect(body.indexOf('feedKeyRefusal(request.headers)')).toBeGreaterThan(0)
      expect(body.indexOf('feedKeyRefusal(request.headers)')).toBeLessThan(body.search(/adminClient\(\)|request\.text\(\)|new URL\(/))
    }
  })
  it('the leads route answers with what feedLeads made, and the people route alone reads names', () => {
    const reader = (name: string) => read.slice(read.indexOf(`export async function ${name}`))
    const ofLeads = reader('readLeads').slice(0, reader('readLeads').indexOf('export async function readPeople'))
    expect(ofLeads).toContain('leads: feedLeads(page,')
    expect(ofLeads).not.toContain('PEOPLE_COLUMNS')
    // The names and numbers read to tell one person from two go to keptLeads and nowhere else.
    expect(ofLeads.match(/\beverybody\b/g)).toHaveLength(2)
    expect(ofLeads).toMatch(/keptLeads\(cands, ads, everybody\)/)
    expect(reader('readPeople')).toContain('PEOPLE_COLUMNS')
  })
  it('say in the log how many were asked for, never who', () => {
    const logged = [...(leads + people).matchAll(/console\.(?:info|error|warn|log)\(([^\n]*)\)/g)].map((m) => m[1])
    expect(logged).toHaveLength(4)
    // What is logged besides its own words: counts, the CRM, the days asked for, an error's message.
    for (const line of logged) expect(line.replace(/'[^']*'/g, '')).not.toMatch(/(?<!Object\.keys\()\bpeople\b|asked\.ids(?!\.length)|answer\.leads(?!\.length)|\bbody\b/)
    expect(people).toContain('JSON.stringify({ crm: asked.crm, asked: asked.ids.length, found: Object.keys(people).length })')
  })
})
