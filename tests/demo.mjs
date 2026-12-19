import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch(
  process.env.PW_EXECUTABLE_PATH
    ? { executablePath: process.env.PW_EXECUTABLE_PATH, headless: true }
    : process.env.PW_CHROMIUM
      ? { headless: true }
      : { channel: 'chrome', headless: true },
)
const url = process.env.ARAMA_TEST_URL || pathToFileURL(process.cwd() + '/dist/index.html').href
const errors = []
async function check(width) {
  const page = await browser.newPage({
    viewport: { width, height: width === 320 ? 650 : 844 },
    isMobile: true,
    hasTouch: true,
    locale: 'fa-IR',
    reducedMotion: 'reduce',
  })
  page.on('pageerror', (err) => errors.push(err.message))
  page.setDefaultTimeout(2800)
  const screen = page.locator('.screen:not([hidden])')
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first()
  const click = async (name) => button(name).click()
  const text = async (t) => screen.getByText(t, { exact: true }).first().click()
  const back = () => click('بازگشت')
  const snap = async (name, route) => {
    await page.waitForTimeout(95)
    if (route) assert.equal(await screen.getAttribute('data-route'), route, name)
    const small = await page.evaluate(() => [
      ...new Set(
        Array.from(document.querySelectorAll('button,input,select,textarea,summary'))
          .filter(
            (el) =>
              el.offsetWidth &&
              el.offsetHeight &&
              !el.closest('[inert]') &&
              (el.offsetWidth < 44 || el.offsetHeight < 44),
          )
          .map(
            (el) =>
              el.className +
              ' ' +
              el.parentElement.className +
              ' ' +
              el.offsetWidth +
              'x' +
              el.offsetHeight,
          ),
      ),
    ])
    if (small.length) errors.push(width + ' ' + name + ' compact controls ' + small.join(' / '))
    const result = await screen.evaluate((el) => [el.clientWidth, el.scrollWidth])
    if (result[1] > result[0] + 2) errors.push(name + ' overflow ' + result)
    if (
      width === 390 ||
      (['home', 'calendar', 'patients', 'library', 'settings', 'profile', 'new-visit'].includes(name) &&
        width === 320)
    ) {
      await page.screenshot({
        style: '.toast{visibility:hidden}',
        path: 'screenshots/' + name + (width === 390 ? '' : '-' + width) + '.png',
      })
    }
    console.log(width, name, result.join('/'))
  }
  const db = () => page.evaluate(() => JSON.parse(localStorage.getItem('arama-v1')))
  const load = async () => {
    await page.goto(url)
    await screen.waitFor()
    await page.evaluate(() => document.fonts.ready)
  }
  try {
    await load()
    if (width === 390) writeFileSync('docs/sample-data.json', JSON.stringify(await db(), null, 2))
    await snap('home', 'home')
    await click('پنهان کردن نام مراجعان')
    assert.equal(await screen.locator('.visit-tools').count(), 0)
    await click('نمایش نام مراجعان')
    await click(/بازخورد و پیام جدید/)
    await snap('pending', 'followups')
    assert.equal(await screen.locator('.fu-item').count(), 2)
    await back()
    await click('ثبت یادداشت')
    const noteVisit = await screen.locator('select').last().inputValue()
    assert(noteVisit)
    const linked = (await db()).appointments.find((a) => a.id === noteVisit)
    assert.equal(linked.patientId, await screen.locator('select').first().inputValue())
    await snap('visit-note', 'noteForm')
    await screen.locator('textarea').fill('یادداشت آزمایشی')
    await back()
    await click('انصراف')
    assert.equal(await screen.locator('textarea').inputValue(), 'یادداشت آزمایشی')
    await screen.locator('textarea').fill('')
    await back()
    await click('گزارش‌ها')
    await snap('summary', 'reports')
    await screen.locator('.item-row').first().click()
    await snap('summary-detail', 'progress')
    await back()
    await back()
    await screen.evaluate((s) => s.scrollTo({ top: 0 }))
    await click(/مشاهده جلسه/)
    await snap('visit', 'appointment')
    await click('درخواست تغییر از پذیرش')
    await snap('series-options')
    assert(await screen.evaluate((el) => el.inert))
    await click('فقط این جلسه')
    await page.getByRole('dialog').locator('textarea').fill('تغییر به سه‌شنبه')
    await page.getByRole('dialog').locator('.btn-primary').click()
    assert((await db()).appointments.some((a) => a.request))
    await back()
    await click('افزودن سریع')
    await snap('quick-actions')
    await click('ثبت جلسه')
    await text('انتخاب مراجع')
    await click(/علی حسینی/)
    await snap('new-visit', 'appointmentForm')
    const slots = screen.locator('.slot-strip button')
    await slots.last().click()
    assert.equal(await slots.last().getAttribute('aria-pressed'), 'true')
    await slots.first().click()
    const count = (await db()).appointments.length
    await click('ثبت جلسه')
    assert.equal((await db()).appointments.length, count + 1)
    await back()
    await click('جلسات')
    await snap('calendar', 'calendar')
    await click('بستن بازهٔ زمانی')
    await snap('block', 'blockForm')
    await back()
    await click('زمان‌های آزاد')
    await snap('slots')
    await click('بستن')
    await click('هفتگی')
    await snap('calendar-week')
    await click('ماهانه')
    await snap('calendar-month')
    await click('ماه بعد')
    await click('ماه قبل')
    await click('فیلتر مرکز')
    await snap('calendar-filter')
    await click('جلسات شخصی')
    await screen.locator('.cal-day[aria-pressed=true]').click()
    assert.equal(await button('روزانه').getAttribute('aria-pressed'), 'true')
    await click('مراجعان')
    await snap('patients', 'patients')
    await click('فیلتر مراجعان')
    await snap('patient-filter')
    await click('بستن')
    await screen.locator('input').first().fill('آراد')
    assert.equal(await screen.locator('.pt-person').count(), 1)
    await click('جلسات')
    assert.match(await screen.locator('.cal-chip').innerText(), /جلسات شخصی/)
    await click('مراجعان')
    assert.equal(await screen.locator('input').first().inputValue(), 'آراد')
    await screen.locator('.pt-person').first().click()
    await click('همهٔ بخش‌های پرونده')
    await snap('sections')
    await page.keyboard.press('Escape')
    assert.equal(await page.getByRole('dialog').count(), 0)
    assert(await screen.locator('.pt-tabs .icon-btn').evaluate((b) => b === document.activeElement))
    await screen.locator('.pt-id h2').click()
    await snap('profile', 'patient')
    await click('یادداشت')
    await snap('new-note', 'noteForm')
    await back()
    for (const [tab, name] of [
      ['برنامهٔ درمانی', 'care'],
      ['جلسات', 'sessions'],
      ['روند پیشرفت', 'progress'],
      ['تمرین‌ها', 'exercises'],
      ['یادداشت‌ها', 'notes'],
      ['فایل‌ها', 'files'],
    ]) {
      await screen.locator('.pt-tabs').getByText(tab, { exact: true }).click()
      await snap('patient-' + name)
    }
    await back()
    await click('بیشتر')
    await snap('more', 'more')
    await text('مشاهده و ویرایش پروفایل')
    await snap('therapist', 'profile')
    await back()
    await text('برنامه‌های درمانی')
    await snap('plans', 'plans')
    await text('هماهنگی دست و چشم')
    await snap('plan', 'plan')
    await back()
    await back()
    await text('کتابخانه تمرین‌ها')
    await snap('library', 'library')
    await screen.locator('.pl-tile').first().click()
    await snap('exercise', 'exercise')
    const before = (await db()).exercises[0].favorite
    await page.locator('.screen:not([hidden]) .pl-heart').first().click()
    assert.notEqual((await db()).exercises[0].favorite, before)
    await back()
    await click('افزودن تمرین')
    await snap('new-exercise', 'exerciseForm')
    await back()
    await back()
    await text('گزارش پیشرفت')
    await snap('reports', 'reports')
    await click('ماهانه')
    await snap('report-month')
    const monthBar = screen.locator('.pt-bar:enabled').first()
    await monthBar.click()
    assert.equal(await monthBar.getAttribute('aria-pressed'), 'true')
    await click('همهٔ روزها')
    await click('دریافت گزارش')
    const get = page.waitForEvent('download')
    await click('تأیید')
    const csv = readFileSync(await (await get).path(), 'utf8')
    assert(csv.length > 100 && !csv.includes('محمدی'))
    await back()
    await text('مراکز همکاری من')
    await snap('clinics', 'clinics')
    await text('کلینیک توان‌بخشی مهر')
    await snap('clinic', 'clinic')
    await screen.locator('.cal-shift-row .control').last().click()
    await snap('shift-picker')
    const deepSheet = await page.getByRole('dialog').boundingBox()
    assert(
      deepSheet.y >= 0 && deepSheet.y + deepSheet.height <= page.viewportSize().height + 1,
      'Shift sheet reachable after scroll ' + JSON.stringify(deepSheet),
    )
    await click('تأیید ساعت')
    await back()
    await text('دعوت به همکاری')
    await snap('invitation', 'invite')
    await back()
    await back()
    await text('تنظیمات')
    await snap('settings', 'settings')
    await text('حریم خصوصی')
    await snap('privacy')
    await page.getByRole('switch', { name: /پنهان کردن/ }).click()
    await page.getByRole('dialog').locator('.icon-btn').click()
    await back()
    await click('خانه')
    assert(!(await screen.innerText()).includes('محمدی'))
    await snap('masked')
    await click('بیشتر')
    await text('تنظیمات')
    await text('حریم خصوصی')
    await page.getByRole('switch', { name: /پنهان کردن/ }).click()
    await page.getByRole('dialog').locator('.icon-btn').click()
    await page.getByRole('switch', { name: /آفلاین/ }).click()
    await snap('offline')
    await page.getByRole('switch', { name: /آفلاین/ }).click()
    await back()
    await click(/تجربهٔ ورود/)
    await snap('splash', 'splash')
    await screen.locator('.ac-splash').click()
    await snap('welcome', 'welcome')
    await click('شروع با شمارهٔ همراه')
    await snap('phone', 'phone')
    await click('دریافت کد تأیید')
    await screen.getByRole('alert').waitFor()
    await click(/استفاده از شماره/)
    await click('دریافت کد تأیید')
    await snap('otp', 'otp')
    await screen.locator('input').fill('1234')
    await click('تأیید و ادامه')
    for (const name of ['setup', 'specialties', 'hours']) {
      await snap(name, name)
      await click('ادامه')
    }
    await snap('practice', 'practice')
    await click('ورود به آراما')
    await page.reload()
    await screen.waitFor()
    assert.equal((await db()).appointments.length, count + 1)
    if ((await db()).feedback.length > 0) {
      await click('اعلان‌ها')
      await snap('notifications', 'notifications')
      await back()
      await text('مشاهده همه')
      await snap('followups', 'followups')
      await screen.locator('.fu-item').first().click()
      await snap('feedback', 'feedback')
      await click('تصویر تمرین دکمه‌ها')
      await snap('feedback-photo')
      await click('بستن')
      await click('بررسی شد')
      assert((await db()).feedback.find((f) => f.id === 'f2').read)
      await screen.locator('.fu-item').first().click()
      await click('ویدئوی بازی با کارت‌ها')
      await click('پخش')
      await page.waitForTimeout(500)
      await click('مکث')
      await click('بستن')
      await click('پاسخ به پدر مراجع')
      await page.getByRole('dialog').locator('textarea').fill('متشکرم، در جلسهٔ بعد بررسی می‌کنیم.')
      await click('ثبت پاسخ')
      assert((await db()).feedback.find((f) => f.id === 'f3').reply)
      await back()
      await back()
      await click('افزودن سریع')
      await click('ایجاد یادآوری')
      await snap('reminder', 'reminder')
      await screen.locator('input').first().fill('مرور پرونده')
      await screen.locator('button.control').first().click()
      await snap('date-picker')
      await page.getByRole('dialog').locator('.icon-btn').first().click()
      await click('ثبت یادآوری')
      assert((await db()).feedback.some((f) => f.title === 'مرور پرونده'))
    }
    await page.reload()
    await click(/مشاهده جلسه/)
    await click('شروع جلسه')
    assert.equal((await db()).appointments.find((a) => a.id === noteVisit).status, 'در حال برگزاری')
    await click('پایان جلسه')
    assert.equal((await db()).appointments.find((a) => a.id === noteVisit).status, 'انجام شده')
  } catch (err) {
    console.log((await page.locator('body').innerText()).slice(-900))
    console.log(errors)
    throw err
  } finally {
    await page.close()
  }
}
try {
  for (const width of (process.env.WIDTHS || '390,320,430').split(',').map(Number)) await check(width)
  assert.deepEqual(errors, [])
  console.log('Passed')
} finally {
  await browser.close()
}
