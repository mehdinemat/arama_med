import { existsSync, writeFileSync, readdirSync } from 'node:fs'
const groups = [
  [
    'روز کاری',
    'home خانه|quick-actions افزودن سریع|visit جزئیات جلسه|visit-note یادداشت جلسه|notifications اعلان‌ها|more بیشتر',
  ],
  [
    'زمان‌بندی',
    'calendar تقویم روزانه|calendar-week تقویم هفتگی|calendar-month تقویم ماهانه|calendar-filter فیلتر مرکز|new-visit ثبت جلسه|slots زمان‌های آزاد|block مسدود کردن زمان|series-options ویرایش تکرار|date-picker انتخاب تاریخ',
  ],
  [
    'مراجعان',
    'patients فهرست مراجعان|patient-filter فیلتر مراجعان|patient-form مشخصات مراجع|patient-contact ارتباط با همراه|patient-assessment ارزیابی اولیه|profile پروندهٔ مراجع|sections بخش‌های پرونده|patient-care برنامهٔ درمانی|patient-sessions سوابق جلسات|patient-exercises تمرین‌ها|patient-notes یادداشت‌ها|new-note ثبت یادداشت|patient-files فایل‌ها',
  ],
  [
    'تمرین و برنامه',
    'library کتابخانهٔ تمرین‌ها|exercise جزئیات تمرین|new-exercise تمرین شخصی|plans فهرست برنامه‌ها|plan-1-info اطلاعات برنامه|plan-2-select انتخاب تمرین|plan-3-schedule زمان‌بندی|plan-4-preview پیش‌نمایش|plan برنامهٔ اختصاص‌یافته',
  ],
  [
    'پیشرفت و پیگیری',
    'summary مرور هفتگی|summary-detail گزارش فردی|reports گزارش هفتگی|report-month گزارش ماهانه|patient-progress پیشرفت در پرونده|progress-before پیش از ثبت نتیجه|progress-restored نتیجهٔ ذخیره‌شده|followups پیگیری‌ها|pending پیام‌ها و بازخوردهای تازه|feedback بازخورد مراجع|feedback-photo تصویر نمونه|reminder ایجاد یادآوری',
  ],
  [
    'مراکز و تنظیمات',
    'clinics مراکز همکاری من|clinic شیفت‌های مرکز|shift-picker تنظیم ساعت|invitation دعوت‌نامه|settings تنظیمات|therapist پروفایل کاردرمانگر|privacy حریم خصوصی|masked اطلاعات پنهان|offline آفلاین',
  ],
  [
    'ورود و راه‌اندازی',
    'splash نشان آراما|welcome خوشامدگویی|phone شمارهٔ همراه|otp کد تأیید|setup پروفایل|specialties تخصص‌ها|hours ساعت کاری|practice محل فعالیت',
  ],
  [
    'نمای ۳۲۰ پیکسلی',
    'home-320 خانه|calendar-320 تقویم|new-visit-320 ثبت جلسه|patients-320 مراجعان|profile-320 پرونده|library-320 کتابخانه|settings-320 تنظیمات',
  ],
]
const refs = new Set()
const html = groups
  .map(
    ([name, items], i) =>
      '<section id="g' +
      i +
      '"><h2>' +
      name +
      '</h2><div>' +
      items
        .split('|')
        .map((s) => {
          const [key, ...text] = s.split(' '),
            file = key + '.png',
            title = text.join(' ')
          if (!existsSync('screenshots/' + file)) throw Error(file)
          refs.add(file)
          return (
            '<a href="' +
            file +
            '"><img loading="lazy" src="' +
            file +
            '" alt="' +
            title +
            '"/>' +
            title +
            '</a>'
          )
        })
        .join('') +
      '</div></section>',
  )
  .join('')
if (readdirSync('screenshots').some((n) => n.endsWith('.png') && !refs.has(n)))
  throw Error('Missing image')
writeFileSync(
  'screenshots/index.html',
  `<!doctype html><html dir="rtl" lang="fa"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>آراما · راهنمای تصویری</title>
<style>@font-face{font-family:Vazir;src:url(../design/fonts/vazirmatn-arabic-wght-normal.woff2)}*{box-sizing:border-box}body{font-family:Vazir,sans-serif;color:#152f2c;background:#edf3f0;max-width:1180px;padding:20px;margin:auto}header{display:flex;align-items:center;justify-content:space-between}a{text-decoration:none;color:#096a5c;font-weight:600}nav{display:flex;flex-wrap:wrap;gap:8px}nav a,header a{padding:9px 16px;border-radius:20px;background:white}section{margin:40px 0}section div{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(224px,100%),1fr));gap:22px;align-items:start}section a{text-align:center}section img{display:block;width:100%;border-radius:20px;box-shadow:0 6px 16px #0e453511;margin-bottom:12px}a:hover{color:#193632;text-decoration:underline}h1{font-size:24px}h2{font-size:20px}</style>
<header><img width="112" src="../packages/theme/assets/brand.svg" alt="آراما"><a href="../apps/therapist/dist/index.html">اجرای برنامه</a></header><h1>راهنمای تصویری آراما</h1><nav>${groups.map(([name], i) => '<a href="#g' + i + '">' + name + '</a>').join('')}</nav>${html}</html>`,
)
console.log(refs.size + ' screenshots cataloged')
