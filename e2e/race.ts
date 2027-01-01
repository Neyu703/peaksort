// Drives the built site in Chromium: every screen size, a real race on both sides, and offline.
// Run `pnpm build` first. Screenshots land in the folder given by E2E_SHOTS.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium, type ConsoleMessage, type Page } from 'playwright'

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
    const below = await page.evaluate(() => {
      scrollTo(0, 0)
      return document.querySelector('.button--primary')!.getBoundingClientRect().bottom - innerHeight
    })
    check(below <= 0, `${name}: the start button is ${below}px below the first screen`)
    check(overflow[0]! <= 0, `${name}: scrolls sideways by ${overflow[0]}px`)
    check(!errors.length, `${name}: console errors: ${errors.join('; ')}`)
    await context.close()
  }

  const context = await browser.newContext(sizes.iphone14plus)
  const page = await context.newPage()
  await page.goto(url)
  await ready(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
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

  console.log('offline race:', await race(page, 'Run again'))

  await page.getByRole('button', { name: 'Settings' }).click()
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
  // Labs: Python sorts ten times for real, Rust as often as it can in that time.
  await page.getByRole('radio', { name: 'Labs' }).check()
  await page.getByRole('button', { name: /^(Start|Run again)$/ }).click()
  await page.getByText('as often in the same').waitFor({ timeout: 120_000 })
  const tally = await page.locator('.verdict__headline').innerText()
  console.log(`labs: ${tally}`)
  check(/^Rust [\d,]+ sorts, Python 10$/.test(tally), `labs: "${tally}"`)
  await context.close()
} finally {
  await browser.close()
  server?.kill()
}

if (problems.length) {
  console.error(problems.join('\n'))
  process.exitCode = 1
} else console.log('e2e passed')
