// The rest of Product's trial: a Carres product of its own (ZZ TRY 27) made, a word in its story, read again, published, deleted; signed out.
import { open } from '../kit/pw.mjs'
const base = 'https://venture-portal-chi.vercel.app', out = 'prod/12/try', NAME = 'ZZ TRY 27'
let n = 20
const { browser, context, page, errors } = await open({ end: 300000, state: `${out}/state.json` })
const shot = async name => page.screenshot({ path: `${out}/${String(++n).padStart(2, '0')}-${name}.png` })
const item = re => page.locator('[role^="menuitem"], [role="option"]').filter({ hasText: re }).first()
const step = async (name, f) => { try { await f(); console.log(name, 'ok') } catch (e) { console.log(name, 'STOPPED:', e.message.split('\n')[0].slice(0, 220)); await shot('stopped-' + name.replace(/\W+/g, '-')).catch(() => {}); throw e } }
try {
  await page.goto(base + '/marketing/product?brand=carres', { waitUntil: 'domcontentloaded' })
  await page.getByText('B1201F').first().waitFor({ timeout: 30000 }); await page.waitForTimeout(1500)
  if (!(await page.getByText(NAME).count())) {
    await step('add', async () => {
      const add = page.locator('main button, [data-mv-room] button').filter({ hasText: /^\s*\+?\s*Product\s*$/ }).last()
      await add.scrollIntoViewIfNeeded({ timeout: 8000 }); await add.click({ timeout: 8000 }); await page.waitForTimeout(700)
      await page.getByRole('textbox', { name: 'Name' }).fill(NAME)
      await page.getByRole('radio', { name: 'Sofa' }).click(); await shot('new')
      await page.getByRole('button', { name: 'Add', exact: true }).click(); await page.waitForTimeout(3500); await shot('made')
    })
  }
  await step('open', async () => {
    if (!/model=/.test(page.url())) { await page.getByText(NAME).first().scrollIntoViewIfNeeded(); await page.getByText(NAME).first().click(); await page.waitForTimeout(2500) }
    console.log('  at', page.url().replace(base, '')); await shot('open')
  })
  await step('write', async () => {
    const story = page.locator('section[aria-label="What is written"]')
    await story.getByRole('button', { name: /^\s*About\s*$/ }).first().click({ timeout: 8000 })
    await page.waitForTimeout(700)
    await story.getByPlaceholder('One or two sentences').first().fill('A word typed to see that it stays.'); await page.waitForTimeout(4500); await shot('written')
  })
  await step('read again', async () => {
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(4500)
    const text = await page.locator('section[aria-label="What is written"] textarea').evaluateAll(x => x.map(e => e.value).join(' | '))
    console.log('  after a reload:', text.slice(0, 120) || 'NOTHING'); await shot('again')
  })
  await step('publish', async () => {
    await page.getByRole('button', { name: 'Publish', exact: true }).click({ timeout: 8000 }); await page.waitForTimeout(3500)
    console.log('  the button says:', await page.locator('button[aria-label="Published"], button[aria-label="Publish"]').first().getAttribute('aria-label')); await shot('published')
  })
  await step('delete', async () => {
    await page.locator('section[aria-label="What is written"]').getByRole('button', { name: 'More' }).first().click(); await page.waitForTimeout(600)
    await item(/Delete product/).click(); await page.waitForTimeout(4000); await shot('deleted')
    await page.waitForTimeout(6500)
    await page.goto(base + '/marketing/product?brand=carres', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(4000)
    console.log('  still on the list:', await page.getByText(NAME).count())
  })
} catch { /* said above */ }
console.log('errors:', errors.filter(e => !/favicon|WebGL|nordvpn|Failed to load/i.test(e)).slice(0, 4).join(' | ') || 'none')
if (process.argv[2] === 'out') {
  await page.click('aside [title="Principal"]'); await page.waitForTimeout(600); await page.click('text=Sign out'); await page.waitForTimeout(700)
  await page.click('[role="dialog"] button:has-text("Sign out"), [role="alertdialog"] button:has-text("Sign out")')
  for (let i = 0; i < 20; i++) { await page.waitForTimeout(1000); if (new URL(page.url()).pathname.startsWith('/login')) break }
  console.log('after sign out:', page.url().replace(base, ''))
} else await context.storageState({ path: `${out}/state.json` })
await browser.close()
