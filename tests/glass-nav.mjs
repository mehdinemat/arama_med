// Run after both web builds and the standalone clinic preview.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE_PATH })
const close = (value, target) => assert(Math.abs(value - target) < 0.2, value + ' != ' + target)
try {
  for (const [app, name, n] of [
    ['patient', 'Arama-Patient', 5],
    ['therapist', 'Arama', 5],
    ['clinic', 'Arama-Preview', 4],
  ]) {
    const page = await browser.newPage({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      locale: 'fa-IR',
    })
    page.setDefaultTimeout(16000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const url = new URL('../apps/' + app + '/dist/' + name + '.html', import.meta.url).href
    await page.goto(url)
    const dock = page.locator('.arama-dock'),
      lens = dock.locator('.arama-lens')
    const buttons = dock.locator('button'),
      current = dock.locator('[aria-current=page]')
    await dock.waitFor()
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await buttons.count(), n)
    let handle = await lens.elementHandle()
    assert.equal(await lens.evaluate((el) => el.classList.contains('flash')), false)
    for (const [width, height] of [
      [320, 640],
      [365, 750],
      [430, 932],
      [812, 390],
      [1280, 960],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(180)
      const box = await dock.boundingBox()
      const size = await lens.boundingBox()
      close(box.height, height <= 500 ? 61.8125 : 69.8125)
      close(box.x + box.width / 2, width / 2)
      if (width <= 430) close(box.width, width - (width <= 365 ? 20 : 30))
      close(size.width, (box.width - 14) / n)
      for (let i = 0; i < n; i++) {
        const b = await buttons.nth(i).boundingBox()
        close(b.x + b.width / 2, box.x + 7 + ((n - i - 0.5) * (box.width - 14)) / n)
        assert(b.width >= 44 && b.height >= 44)
      }
    }
    const box = await dock.boundingBox(),
      y = box.y + 35
    const selected = () =>
      buttons.evaluateAll((bs) => bs.findIndex((el) => el.hasAttribute('aria-current')))
    const expectTab = async (i) => {
      await page.waitForFunction(
        (i) => document.querySelectorAll('.arama-dock button')[i].hasAttribute('aria-current'),
        i,
      )
      assert.equal(await current.count(), 1)
      assert(await handle.evaluate((el) => el === document.querySelector('.arama-lens')))
    }
    await expectTab(0)
    await page.evaluate(() => {
      window.changes = 0
      new MutationObserver((entries) => {
        for (const e of entries) if (e.target.hasAttribute('aria-current')) window.changes++
      }).observe(document.querySelector('.arama-dock'), {
        subtree: true,
        attributes: true,
        attributeFilter: ['aria-current'],
      })
    })
    await page.mouse.move(333, y)
    await page.mouse.down()
    await page.mouse.move(330, y)
    assert.equal(await dock.locator('.near').count(), 0)
    for (const x of [294, 217, 113, 0, 389, 135, 178]) {
      await page.mouse.move(x, y, { steps: 2 })
      assert.equal(await selected(), 0)
      const clamped = Math.min(n - 1, Math.max(0, ((x - 22) * n) / 346 - 0.5))
      const b = await lens.boundingBox()
      close(b.x + b.width / 2, 22 + ((clamped + 0.5) * 346) / n)
    }
    assert.equal(await page.evaluate(() => window.changes), 0)
    await page.mouse.move(0, y)
    await page.mouse.up()
    await expectTab(n - 1)
    assert.equal(await page.evaluate(() => window.changes), 1)
    await page.mouse.move(58, y)
    await page.mouse.down()
    await page.mouse.move(316, y)
    await dock.evaluate((el) =>
      el.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 1 })),
    )
    await page.mouse.up()
    await expectTab(n - 1)
    await buttons.nth(0).tap()
    await expectTab(0)
    await buttons.last().tap()
    await expectTab(n - 1)
    await buttons.nth(1).press('Enter')
    await expectTab(1)
    await buttons.first().press('Space')
    await expectTab(0)
    const changes = await page.evaluate(() => window.changes)
    await buttons.first().click()
    assert.equal(await page.evaluate(() => window.changes), changes)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await buttons.last().click()
    await expectTab(n - 1)
    assert.deepEqual(
      await lens.evaluate((el) => [
        getComputedStyle(el).transitionDuration,
        getComputedStyle(el, '::after').animationName,
      ]),
      ['0s', 'none'],
    )
    {
      await page.goBack()
      await expectTab(0)
      await page.goForward()
      await expectTab(n - 1)
      const tab = app === 'patient' ? 'visits' : app === 'clinic' ? 'people' : 'patients'
      await page.goto(url + '#tab/' + tab)
      await page.reload()
      handle = await lens.elementHandle()
      await expectTab(app === 'therapist' ? 3 : 2)
    }
    if (app === 'patient') {
      await buttons.first().click()
      const gap = await page.locator('main').evaluate((el) => {
        el.scrollTop = el.scrollHeight
        return el.getBoundingClientRect().bottom - el.lastElementChild.getBoundingClientRect().bottom
      })
      assert(gap >= 134)
      await page.evaluate(() => {
        const data = JSON.parse(localStorage['arama-v1'])
        data.feedback.find((m) => m.patientId === 'p2' && m.kind === 'message').reply = 'پاسخ نمونه'
        localStorage['arama-v1'] = JSON.stringify(data)
        window.dispatchEvent(new StorageEvent('storage', { key: 'arama-v1' }))
      })
      await dock.locator('.arama-unread').waitFor()
      await page.mouse.move(330, y)
      await page.mouse.down()
      await page.mouse.move(125, y)
      assert.equal(await dock.locator('.arama-unread').count(), 1)
      await page.mouse.up()
      await expectTab(3)
      assert.equal(await dock.locator('.arama-unread').count(), 0)
    } else if (app === 'therapist') {
      await buttons.last().click()
      await buttons.nth(2).click()
      await page.getByRole('dialog').waitFor()
      assert.equal(await selected(), 4)
      await page.keyboard.press('Escape')
      await expectTab(4)
    } else {
      await page.getByTestId('root:home').click()
      await page.getByTestId('new').first().click()
      await dock.waitFor({ state: 'detached' })
      await page.getByTestId('back').first().click()
      await dock.waitFor()
    }
    assert.deepEqual(errors, [])
    console.log(
      'PASS',
      app,
      n,
      'tabs, six viewports, drag, cancellation, tap, keyboard, reduced motion, route checks',
    )
    await page.close()
  }
} finally {
  await browser.close()
}
