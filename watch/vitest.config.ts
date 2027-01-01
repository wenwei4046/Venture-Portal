import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

// Every test runs inside workerd, Cloudflare's own runtime, over a real D1 made from migrations/ — and never reaches the
// internet: test/setup.ts puts a fetch in the way that refuses whatever a test did not expect.
export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          MIGRATIONS: await readD1Migrations('migrations'),
          // Made up for the tests; setup.ts makes the push keys afresh each run.
          SUPABASE_ANON_KEY: 'sb_publishable_test',
          ACCESS_TEAM_DOMAIN: 'https://team.example',
          ACCESS_AUD: 'the-status-page',
          OWNER_EMAIL: 'owner@example.com',
        },
      },
    })),
  ],
  test: { include: ['test/**/*.test.ts'], setupFiles: ['test/setup.ts'] },
})
