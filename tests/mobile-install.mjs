import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const url = process.env.ARAMA_TEST_URL || 'http://localhost:4173/'
const executablePath = process.env.PW_EXECUTABLE_PATH
const browser = await chromium.launch(executablePath ? { executablePath } : { channel: 'chrome' })

try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  const page = await context.newPage()
  await page.goto(url)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  const client = await context.newCDPSession(page)
  const manifest = await client.send('Page.getAppManifest')
  assert.equal(manifest.parsed?.scope, new URL(url).href)
  assert.equal(JSON.parse(manifest.data).display, 'standalone')
  await page.getByRole('button', { name: 'جلسات', exact: true }).click()
  await page.locator('.screen:not([hidden])[data-route="calendar"]').waitFor()
  await context.setOffline(true)
  const cached = await page.reload()
  assert.equal(cached?.fromServiceWorker(), true)
  await page.getByRole('button', { name: 'مراجعان', exact: true }).click()
  await page.locator('.screen:not([hidden])[data-route="patients"]').waitFor()
  console.log('Verified the manifest and an offline reload with usable navigation')
} finally {
  await browser.close()
}
