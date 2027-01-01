// Drives the built site in Chromium: every screen size, a real race on both sides, and offline.
// Run `pnpm build` first. Screenshots land in the folder given by E2E_SHOTS.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium, webkit, type ConsoleMessage, type Page } from 'playwright'

const shots = process.env['E2E_SHOTS'] ?? 'coverage/e2e'
const url = process.env['E2E_URL'] ?? 'http://localhost:4173/'
mkdirSync(shots, { recursive: true })

const sizes = {
  iphone14plus: { viewport: { width: 428, height: 926 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  small: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  narrow: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  landscape: { viewport: { width: 926, height: 428 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  tablet: { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  wide: { viewport: { width: 2560, height: 1080 }, deviceScaleFactor: 1 },
}

const server = process.env['E2E_URL']
  ? null
  : spawn('pnpm', ['exec', 'vite', 'preview', '--port', '4173', '--strictPort'], { stdio: 'ignore' })
const browser = await chromium.launch()
const problems: string[] = []

function check(condition: boolean, what: string): void {
  if (!condition) problems.push(what)
}

async function ready(page: Page): Promise<void> {
  await page.waitForSelector('button.button--primary:enabled', { timeout: 60_000 })
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.lane__status')].every(
        (node) => node.textContent === 'Ready' || node.textContent === 'Sorted',
      ),
    null,
    { timeout: 120_000 },
  )
}

/** Whether the memory image that makes the next start of Python fast has been kept. */
function hasImage(page: Page): Promise<boolean> {
  return page.evaluate(async () => Boolean(await caches.match(new URL('pyodide/image', document.baseURI).href)))
}

async function race(page: Page, button: string): Promise<string> {
  await page.getByRole('button', { name: button }).click()
  await page.waitForFunction(
    () => [...document.querySelectorAll('.lane__status')].every((node) => node.textContent === 'Sorted'),
    null,
    { timeout: 180_000 },
  )
  return (await page.locator('.verdict').innerText()).replaceAll('\n', ' | ')
}

try {
  await new Promise((resolve) => setTimeout(resolve, server ? 1500 : 0))
  for (const [name, options] of Object.entries(sizes)) {
    const context = await browser.newContext(options)
    const page = await context.newPage()
    const errors: string[] = []
    page.on('console', (message: ConsoleMessage) => message.type() === 'error' && errors.push(message.text()))
    page.on('pageerror', (error: Error) => errors.push(error.message))
    await page.goto(url)
    await page.getByRole('button', { name: 'Skip' }).waitFor({ timeout: 120_000 })
    await page.waitForTimeout(1500)
    await page.screenshot({ path: `${shots}/${name}-playback.png` })
    await ready(page)
    const verdict = await race(page, 'Watch again')
    console.log(name, 'quick 1024:', verdict)
    check(verdict.includes('same work'), `${name}: no matching work in "${verdict}"`)
    await page.screenshot({ path: `${shots}/${name}-done.png` })
    const overflow = await page.evaluate(() => [
      document.documentElement.scrollWidth - innerWidth,
      document.documentElement.scrollHeight - innerHeight,
    ])
    console.log(name, 'overflow x/y:', overflow.join('/'))
    check(overflow[0]! <= 0, `${name}: scrolls sideways by ${overflow[0]}px`)
    check(!errors.length, `${name}: console errors: ${errors.join('; ')}`)
    await context.close()
  }

  const context = await browser.newContext(sizes.iphone14plus)
  const page = await context.newPage()
  await page.goto(url)
  await ready(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  check(await hasImage(page), 'no memory image of Python after the first start')
  const second = await context.newPage()
  const fetched: string[] = []
  second.on('response', (response) => response.fromServiceWorker() || fetched.push(response.url()))
  await second.goto(url)
  await ready(second)
  check(!fetched.length, `second visit: downloaded ${fetched.join(', ')}`)
  await second.close()
  await context.setOffline(true)
  await page.reload()
  await ready(page)
  console.log('offline: loaded')

  await page.getByRole('radio', { name: 'Measure' }).check()
  await ready(page)
  console.log('offline measure:', await race(page, 'Start measuring'))

  await page.getByRole('radio', { name: 'Race' }).check()
  await page.selectOption('#algorithm', 'insertion')
  // The slider's last place: 10,000 values, long enough to be stopped.
  await page.locator('#length').press('End')
  await ready(page)
  await page.getByRole('button', { name: 'Start race' }).click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${shots}/iphone14plus-running.png` })
  await page.getByRole('button', { name: 'Stop' }).click()
  await ready(page)
  console.log('stop and restart: ready again')

  await page.getByRole('radio', { name: 'Step' }).check()
  await page.selectOption('#algorithm', 'merge')
  await page.waitForSelector('button.button--primary:enabled')
  await page.selectOption('.transport__speed select', '100')
  await page.getByRole('radio', { name: 'Bars' }).check()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Pause' }).click()
  await page.screenshot({ path: `${shots}/iphone14plus-step.png` })
  const steps = await page.locator('.work dd').allInnerTexts()
  console.log('steps, comparisons, writes:', steps.join(' / '))
  check(steps.length === 3 && !steps[0]!.startsWith('0 '), 'step mode: did not move')
  check(!steps.join().includes('Rust'), 'step mode: the sides count differently')
  const times = await page.locator('.lane__value').allInnerTexts()
  console.log('step times:', times.join(' / '))
  check(
    times.every((time) => time !== '–'),
    'step mode: no time',
  )
  await context.close()

  // Safari's engine: Python has to continue from the image there as well, and still count the same.
  const safari = await webkit.launch()
  try {
    const phone = await safari.newContext(sizes.iphone14plus)
    const tab = await phone.newPage()
    const warnings: string[] = []
    tab.on('console', (message) => ['error', 'warning'].includes(message.type()) && warnings.push(message.text()))
    tab.on('pageerror', (error) => warnings.push(error.message))
    for (const visit of ['first', 'second']) {
      const opened = Date.now()
      await tab.goto(url)
      await tab.waitForFunction(() => document.querySelectorAll('.lane__overlay').length === 0, null, {
        timeout: 120_000,
      })
      console.log(`webkit ${visit} visit: both sides up after ${Date.now() - opened} ms`)
      await ready(tab)
      const verdict = await race(tab, 'Watch again')
      check(verdict.includes('same work'), `webkit ${visit} visit: no matching work in "${verdict}"`)
      await tab.evaluate(() => navigator.serviceWorker.ready.then(() => undefined))
      check(await hasImage(tab), `webkit ${visit} visit: no memory image of Python`)
    }
    check(!warnings.length, `webkit: ${warnings.join('; ')}`)
  } finally {
    await safari.close()
  }
} finally {
  await browser.close()
  server?.kill()
}

if (problems.length) {
  console.error(problems.join('\n'))
  process.exitCode = 1
} else console.log('e2e passed')
