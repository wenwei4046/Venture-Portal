import { applyD1Migrations, reset } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { afterEach, beforeEach, vi } from 'vitest'

// A fresh D1 for every test, and nothing on the internet: a test that needs an answer puts one there (world.ts).
beforeEach(async () => {
  await reset()
  await applyD1Migrations(env.DB, env.MIGRATIONS)
  vi.stubGlobal('fetch', async (input: RequestInfo) => {
    throw new Error(`A test reached for the internet: ${input instanceof Request ? input.url : String(input)}`)
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
