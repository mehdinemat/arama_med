import { chromium } from 'playwright'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
const app = process.env.ARAMA_TEST_URL || new URL('../dist/index.html', import.meta.url).href
const browser = await chromium.launch(
  process.env.PW_EXECUTABLE_PATH
    ? { executablePath: process.env.PW_EXECUTABLE_PATH, headless: true }
    : { channel: 'chrome', headless: true },
)
async function test(width, height) {
  const page = await browser.newPage({
    viewport: { width, height },
    reducedMotion: 'reduce',
    locale: 'fa-IR',
    isMobile: true,
    hasTouch: true,
  })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(4000)
  const active = page.locator('.screen:not([hidden])')
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const check = async (stage, screenshot = true) => {
    const overflow = await active.evaluate((s) => s.scrollWidth - s.clientWidth)
    assert.ok(overflow <= 1, stage + ' horizontal overflow ' + overflow + 'px @' + width)
    const compact = await page.evaluate(() =>
      Array.from(document.querySelectorAll('button,input,select,textarea,summary'))
        .filter(
          (el) =>
            el.offsetWidth &&
            el.offsetHeight &&
            !el.closest('[inert]') &&
            (el.offsetWidth < 44 || el.offsetHeight < 44),
        )
        .map((el) => el.parentElement.className + ' ' + el.offsetWidth + 'x' + el.offsetHeight),
    )
    assert.deepEqual(compact, [], stage + ' @' + width + ' ' + compact.join(', '))
    assert.deepEqual(errors, [])
    if (width !== 390 || !screenshot) return
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(120)
    await page.screenshot({
      style: '.toast{visibility:hidden}',
      path: fileURLToPath(new URL('../screenshots/' + stage + '.png', import.meta.url)),
    })
  }
  try {
    await page.goto(app)
    await click('مراجعان')
    await click('افزودن مراجع')
    await click('ادامه')
    await active.getByText('نام مراجع را وارد کنید.').waitFor()
    await active.getByPlaceholder('مثلاً سارا بهرامی').fill('مهسا زمانی')
    await active.getByPlaceholder('مثلاً ۸').fill('۹')
    await click('زن')
    await check('patient-form')
    await click('ادامه')
    await active.getByPlaceholder('مثلاً مهسا بهرامی، مادر').fill('سحر زمانی، مادر')
    await check('patient-contact')
    await click('ادامه')
    await active.getByRole('combobox').selectOption({ label: 'مهارت‌های حرکتی ظریف' })
    await active.getByPlaceholder('مثلاً پوشیدن مستقل لباس').fill('چیدن مهره‌ها با الگوی دو رنگ')
    await check('patient-assessment')
    await click('ثبت مراجع')
    await active.getByText('مهسا زمانی', { exact: true }).waitFor()
    await click('ساخت برنامه درمانی')
    await active.getByLabel('عنوان برنامه').fill('هماهنگی چشم و دست')
    await click('استفاده از هدف ثبت‌شده در پرونده')
    assert.equal(await active.getByLabel('هدف درمانی').inputValue(), 'چیدن مهره‌ها با الگوی دو رنگ')
    await active.getByLabel('هدف درمانی').fill('چیدن مستقل مهره‌ها و پیدا کردن شکل‌های همسان')
    await page.locator('.toast').waitFor({ state: 'hidden' })
    await check('plan-1-info')
    await click('انتخاب تمرین‌ها')
    await click('انتخاب الگوی مهره‌ها')
    await click('انتخاب پیدا کردن ستاره')
    await check('plan-2-select')
    await click('زمان‌بندی تمرین‌ها')
    const weekday = await page.evaluate(() => (new Date().getDay() + 1) % 7)
    const today = active.locator('.pl-week button').nth(weekday)
    if ((await today.getAttribute('aria-pressed')) !== 'true') await today.click()
    const selectedDays = () => active.locator('.pl-week button[aria-pressed=true]').allTextContents()
    const week = await selectedDays()
    await click('هر روز')
    await click('هفتگی')
    assert.deepEqual(await selectedDays(), week)
    await check('plan-3-schedule')
    await click('پیش‌نمایش برنامه')
    await check('plan-4-preview')
    await click('اختصاص برنامه')
    await click('تأیید')
    await click('روند پیشرفت')
    await active.getByText('پایبندی به تمرین‌ها').waitFor()
    await check('progress-before')
    await active.getByText('ثبت نتیجه', { exact: true }).first().click()
    await click('با کمک انجام داد')
    await click('ذخیرهٔ نتیجه')
    await active.getByText('۱ انجام کامل از ۱ گزارش').waitFor()
    await page.reload()
    await click('مراجعان')
    await active.getByRole('textbox').fill('مهسا زمانی')
    await active.getByText('مهسا زمانی', { exact: true }).click()
    await active.getByText('هماهنگی چشم و دست', { exact: true }).waitFor()
    await click('روند پیشرفت')
    await active.getByText('۱ انجام کامل از ۱ گزارش').waitFor()
    await check('progress-restored')
    console.log(
      'PASS ' +
        width +
        '×' +
        height +
        ' register, assign weekly plan, log outcome, reload and verify progress',
    )
  } catch (e) {
    console.error(errors, await page.locator('body').innerText())
    throw e
  } finally {
    await page.close()
  }
}
try {
  for (const size of [
    [390, 844],
    [320, 640],
    [430, 932],
  ])
    await test(...size)
} finally {
  await browser.close()
}
