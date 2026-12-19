import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
const base = process.env.ARAMA_BASE_URL || 'http://localhost:3000/'
const dir = process.env.ARAMA_SCREENSHOTS
const browser = await chromium.launch({
  executablePath: process.env.PW_EXECUTABLE_PATH,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
})
async function test(width) {
  const ctx = await browser.newContext({
    viewport: { width, height: width === 320 ? 640 : 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'fa-IR',
    reducedMotion: 'reduce',
  })
  ctx.setDefaultTimeout(6000)
  const p = await ctx.newPage(),
    errors = []
  const listen = (q) => q.on('pageerror', (e) => errors.push(e.message))
  listen(p)
  const click = (name, page = p) =>
    page
      .getByRole('button', { name, exact: typeof name === 'string' })
      .first()
      .click()
  const check = async (label) => {
    await p.bringToFront()
    await p.evaluate(() => document.fonts.ready)
    assert.ok(
      await p.locator('main').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      label + ' overflow @' + width,
    )
    assert.deepEqual(errors, [])
    if (width === 390 && dir) {
      await mkdir(dir, { recursive: true })
      await p.screenshot({ path: dir + '/' + label + '.png' })
    }
  }
  const get = () => p.evaluate(() => JSON.parse(localStorage['arama-v1']))
  await p.goto(new URL('patient/', base).href)
  await p.waitForFunction(() => navigator.serviceWorker.controller)
  await check('today')
  await click('شنیدن راهنما')
  await p.locator('.playing').waitFor()
  await click('توقف پخش')
  const therapist = await ctx.newPage()
  listen(therapist)
  await therapist.goto(new URL('arama/', base).href)
  await click(/بازخورد و پیام جدید/, therapist)
  await p.bringToFront()
  await click('شروع تمرین')
  await check('exercise')
  await click('شنیدن روش تمرین')
  await click('توقف پخش')
  await click('شروع تمرین')
  await click('مکث')
  await click('یک بار بیشتر')
  await check('timer')
  await click('ادامه')
  await click('پایان و ثبت نتیجه')
  await click('با کمک انجام دادم')
  await p.locator('textarea').fill('نمونهٔ ثبت بازخورد')
  await check('result')
  await click('ثبت نتیجه')
  await therapist.bringToFront()
  await therapist.locator('.fu-item').filter({ hasText: 'نمونهٔ ثبت بازخورد' }).click()
  await click('پاسخ به مراجع', therapist)
  await therapist.getByRole('dialog').locator('textarea').fill('پاسخ آزمایشی درمانگر')
  await click('ثبت پاسخ', therapist)
  await p.bringToFront()
  await click('اصلاح نتیجه')
  await click('مستقل انجام دادم')
  await click('ثبت نتیجه')
  await click('بازگشت به امروز')
  const reports = (await get()).reports
  assert.equal(new Set(reports.map((r) => r.id)).size, reports.length)
  assert.equal(reports.at(-1).outcome, 0)
  await click(/دیدن باغ من/)
  await click('آب دادن به گیاه')
  await click('شبدر')
  await check('garden')
  assert.equal(
    await p.evaluate(() => JSON.parse(localStorage['arama-patient-v2']).gardens.p2.credited.length),
    1,
  )
  await click('پیام‌ها')
  await p.getByText('پاسخ آزمایشی درمانگر').waitFor()
  assert.ok(!(await p.locator('body').innerText()).includes('فهرست خرید را با دو بار'))
  await check('messages')
  if (width === 390) {
    await click('ضبط صدا')
    await p.getByText(/در حال ضبط/).waitFor()
    await p.waitForTimeout(500)
    await click('توقف ضبط')
    await p.getByText('پیام صوتی').waitFor()
    await click('ثبت پیام')
    await p.locator('audio').first().waitFor()
    await therapist.bringToFront()
    await click('بازگشت', therapist)
    await therapist.locator('.fu-item').filter({ hasText: 'پیام صوتی' }).first().click()
    await therapist.waitForFunction(() => document.querySelector('audio')?.readyState >= 1)
  }
  await p.bringToFront()
  await click('برنامه')
  await click('ماه')
  await check('month')
  await click('بعدی')
  await p.locator('.legend').getByRole('button', { name: 'امروز', exact: true }).click()
  await click('گزارش')
  await check('progress')
  await click('جلسه‌ها')
  await check('sessions')
  const before = (await get()).appointments
  await p.locator('.task').first().click()
  await click('درخواست تغییر زمان')
  await p.locator('textarea').fill('روز بعد عصر مناسب است.')
  await click('ثبت درخواست')
  assert.ok((await get()).feedback[0].body.includes('روز بعد عصر'))
  assert.deepEqual((await get()).appointments, before)
  await click('حساب من')
  await check('account')
  await click('ساده')
  await check('simple')
  await click('برنامه')
  await p.locator('.task').filter({ hasText: 'لوله کردن حوله' }).click()
  await click('شروع تمرین')
  await click('ثبت یک نوبت و استراحت')
  await p.getByText(/۱ نوبت را شمرده‌ای/).waitFor()
  await click('بازگشت')
  await p.locator('nav').getByRole('button', { name: 'امروز', exact: true }).click()
  await click('انتخاب پرونده')
  await click(/آراد محمدی/)
  await click('شروع تمرین')
  await click('ثبت نتیجه بدون زمان‌سنج')
  await click('بخشی را انجام داد')
  await click('ثبت نتیجه')
  await click('بازگشت به امروز')
  await click('حساب من')
  await click('کودک')
  assert.equal(await p.locator('nav').count(), 0)
  await check('child')
  await click('خروج از حالت کودک')
  const digits = (await p.locator('h1').innerText())
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .match(/\d+/g)
    .map(Number)
  await p.getByLabel('پاسخ').fill(String(digits[0] + digits[1]))
  await click('خروج از حالت کودک')
  await p.locator('nav').getByRole('button', { name: 'امروز', exact: true }).click()
  await ctx.setOffline(true)
  const r = await p.reload()
  assert.equal(r.fromServiceWorker(), true)
  assert.equal((await get()).reports.at(-1).outcome, 2)
  await click('شروع تمرین')
  await check('offline')
  await ctx.close()
  console.log('Passed mobile flow and offline reload at', width)
}
try {
  for (const width of [390, 320, 430]) await test(width)
} finally {
  await browser.close()
}
