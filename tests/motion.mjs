import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const base = process.env.MOTION_URL || 'http://localhost:3000/patient/'
const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE_PATH })
try {
  for (const width of [390, 320, 430]) {
    const ctx = await browser.newContext({
      isMobile: true,
      hasTouch: true,
      viewport: { width, height: width === 320 ? 640 : 844 },
      reducedMotion: 'reduce',
    })
    const p = await ctx.newPage()
    const errors = []
    p.on('pageerror', (err) => errors.push(err))
    p.setDefaultTimeout(7000)
    const click = (name) => p.getByRole('button', { name, exact: true }).first().click()
    const state = () =>
      p
        .locator('.motion audio')
        .evaluate((a) => [a.paused, a.currentTime, a.muted, a.loop, a.playbackRate])
    const overflow = () => p.locator('main').evaluate((e) => e.scrollWidth - e.clientWidth)
    await p.goto(base + '#motion/buttons')
    await p.waitForFunction(() => navigator.serviceWorker.controller)
    await p.waitForFunction(() => document.querySelector('.motion audio')?.readyState >= 2)
    assert.equal(await overflow(), 0)
    assert.equal((await state())[0], true)
    await click('پخش انیمیشن')
    await p.waitForFunction(() => document.querySelector('.motion audio').currentTime > 0.25)
    await click('مکث انیمیشن')
    const paused = await state()
    await p.waitForTimeout(165)
    assert.equal(paused[0], true)
    assert.equal(paused[1], (await state())[1])
    await click('پخش آهسته')
    await click('قطع صدا')
    await click('تکرار')
    assert.deepEqual((await state()).slice(2), [true, true, 0.65])
    await click('مرحلهٔ بعد')
    await click('مرحلهٔ قبل')
    await click('مرحلهٔ ۴')
    assert.equal((await state())[1], 14.5)
    await click('پخش انیمیشن')
    await p.waitForFunction(() => document.querySelector('.motion audio').currentTime > 14.64)
    await click('چیدن میز')
    await p.waitForFunction(
      () =>
        document.querySelector('.motion audio')?.readyState >= 2 &&
        document.querySelectorAll('.timeline button').length === 4,
    )
    assert.equal((await state())[0], true)
    assert.equal(await overflow(), 0)
    await click('پخش انیمیشن')
    await p.locator('.motion audio').evaluate((a) => {
      a.currentTime = a.duration - 0.15
    })
    await click('پخش دوباره')
    await p.waitForFunction(() => document.querySelector('.motion audio').currentTime < 1)
    await click('مکث انیمیشن')
    await ctx.setOffline(true)
    assert((await p.reload()).fromServiceWorker())
    await click('پخش انیمیشن')
    await p.waitForFunction(() => document.querySelector('.motion audio').currentTime > 0.1)
    await p.locator('a.secondary').click()
    await click('شروع تمرین')
    await click('پخش انیمیشن')
    await p.waitForFunction(() => document.querySelector('.motion audio').currentTime > 0.1)
    await click('شنیدن روش تمرین')
    assert.equal((await state())[0], true)
    await click('شروع تمرین')
    await click('مکث و دیدن انیمیشن')
    await p.locator('.motion').waitFor()
    assert.equal(await overflow(), 0)
    assert.deepEqual(errors, [])
    await ctx.close()
    console.log(
      'Playback, pause, repeat, speed, mute, step seek, switching, replay, offline and training OK',
      width,
    )
  }
} finally {
  await browser.close()
}
