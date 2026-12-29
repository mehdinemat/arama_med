# B06-04b — گردش درخواست، نوبت و جلسه درمان

**۲۹ دسامبر ۲۰۲۶ · پیاده‌سازی محلی synthetic.** مالک پس از B06-04a (`104ca9a`) ادامه داد. قواعد B02 D03–D06، B03 و معماری B04/B05 تغییر نکردند. برای تحویل قابل آزمون، چرخه نوبت و جلسه (این سند) از گردش مدیریتی تغییر تقویم/کاتالوگ (B06-04c) جدا شده است. کل SCH هنوز تکمیل نشده و B06-05 پیش از تحویل 04c آغاز نمی‌شود.

## ۱. مسیرهای API و نقش‌ها

تمام مسیرها زیر `/v1` و در context فعال؛ UUID در `Idempotency-Key` تمام mutationها، و `If-Match` در update/decision. قرارداد طراحی B05 مرجع است؛ parity و typed client در B06-07.

| مسیر | رفتار و اختیار |
|---|---|
| GET /agenda | علاوه بر R/M/T طبق B06-04a، P/G فقط پرونده و سایت فعال دارای grant صریح؛ نام بیمار در نمای P/G حذف می‌شود. |
| POST /availability/preview | P/G با grant مخصوص، سایت مرتبط و خدمت/درمانگر مجاز برای درخواست جدید یا نوبت موجود؛ خروجی فقط پنجره آزاد و advisory. |
| POST /booking-requests | P/G با grant صریح؛ T/R با اختیار تفویض و scope، T برای پرونده مجاز؛ new فقط در سایت دارای opt-in synthetic، reschedule/cancel روی نوبت موجود با baseRevision. پنجره و علت کدشده. |
| GET /booking-requests و GET /booking-requests/:id | P/G فقط درخواست‌های خود؛ T/R/M صف scoped با اختیار read؛ cursor و limit، فیلتر siteId/state. |
| POST /booking-requests/:id/decide | مسئول نوبت/کارمند دارای اختیار صریح T/R/M در scope؛ approve با اختیار واقعی ثبت/لغو/تغییر نیز؛ reject با دلیل. ثبت/تغییر واقعی و تصمیم در یک تراکنش. |
| POST /booking-requests/:id/withdraw | فقط درخواست‌کننده مجاز؛ بدون تغییر نوبت. |
| POST /appointments/:id/reschedule | T فقط نوبت خود و R/M با اختیار صریح؛ same service/record/provider/site/duration، slot معتبر؛ scope one/later/all. |
| POST /appointments/:id/cancel | one/later/all، کنترل revision نوبت و seriesRevision برای later/all، فقط رخداد آینده‌ی scheduled/confirmed بدون حضور؛ لغو یک یا چند با ledger/history؛ نوبت‌های گذشته/نهایی باقی می‌مانند. |
| POST /appointments/:id/arrival | R/M با اختیار؛ فقط نوبت حضوری کلینیک در بازه خود نوبت؛ رویداد append-only، نه آغاز بالینی. |
| POST /appointments/:id/clinical-start | T درمانگر همان نوبت، care case فعال همان پرونده، care team فعال و grant مستقل؛ برای حضوری کلینیک ورود لازم است؛ مطب/آنلاین استثنا. |
| POST /appointments/:id/clinical-complete | T همان درمانگر و care team فعال؛ پایان encounter + نوبت و آزادسازی ظرفیت در یک تراکنش. |
| POST /records/:id/access-invitations و /access-grants | پشتیبانی از مجموعه صریح scheduling action در گردش دعوت/شواهد مستقل D03؛ grant قبلی identity-only ارتقا نمی‌یابد. |

مالک کلینیک/مطب فقط اختیارهای متناسب با نقش می‌گیرد؛ مالک کلینیک خودش clinical-start/complete نمی‌گیرد. دعوت R/T می‌تواند مجوزهای مجاز صریح SCH را مشخص کند. برای کارمند قدیمی تفویض granular یا revoke action دلخواه هنوز در 04c است. P/G هیچ direct booking نمی‌گیرد. درخواست provider ثابت در reschedule یک فرض محدودکننده synthetic است؛ تغییر خدمت/درمانگر مستلزم گردش مجزا است.

## ۲. سازگاری، ظرفیت و حریم خصوصی

- [M016](../../services/backend/migrations/016_schedule_lifecycle.sql) افزایشی و forward-only، ۱۶ migration؛ ۸۵ جدول FORCE RLS، دو جدول جدید `site_booking_request_policy` و `schedule_operation_item`. RPC جدید `b605_schedule` و `b605_grant`؛ direct M015 scheduling RPC برای tenant runtime revoke شده، helperها داخلی و NOLOGIN/NOBYPASSRLS owner. Raw table access برای هر دو runtime رد می‌شود.
- pending درخواست هیچ occupancy ایجاد نمی‌کند. new پیش‌فرض بسته است، fixture policy مستقیم در DB disposable فعال می‌شود، نه API عمومی. یک pending برای appointment و یک new pending برای ترکیب workspace/site/record/service؛ تصمیم همزمان فقط یک برنده. تایید new همان رزرو M015 را به‌کار می‌گیرد. تایید reschedule/cancel تغییر M016 را در همان تراکنش انجام می‌دهد. رد و withdraw نوبت را تغییر نمی‌دهند.
- درخواست تغییر/لغو به revision نوبت متصل است، expiry در زمان شروع نوبت؛ new تا پایان آخرین پنجره. اقدام مستقل confirm/reschedule/cancel/arrival/start/complete درخواست pending قدیمی را با تاریخچه expire می‌کند. در decide/withdraw با زمان گذشته یا رابطه initiator نامعتبر (در approve) expiry ثبت می‌شود. job دوره‌ای برای سررسید خودکار هنوز اجرا نشده؛ pending بدون اقدام تا رسیدگی دستی در صف می‌ماند. 04c باید تکلیف expiration queue پیش از CARE را روشن کند.
- تغییر گروهی، guard practitioner + subject، lock ردیف سری و کنترل revision، revalidate provider/service/shift/travel/occupancy همه رخدادهای مشمول، سپس تغییر همه یا rollback. جابه‌جایی ساعت محلی نسبت به anchor، gap/ambiguity DST رد، طول ثابت؛ وضعیت بعد از reschedule scheduled است و تایید قبلی لازم است تکرار شود. event before/after و ledger دقیق رخدادها برای replay. در صورت تغییر مجدد revision پس از commit replay با 409 رد می‌شود، نه ساخت نتیجه متفاوت.
- arrival در بازه `[startsAt, endsAt)` و نه آینده؛ early grace، شروع حضوری بدون arrival با مجوز/دلیل، no-show و correction هنوز مجاز نیستند. آغاز و پایان بالینی جدا از پذیرش؛ یک encounter فعال برای practitioner و subject از طریق guard + قید practitioner. completion ظرفیت را آزاد می‌کند؛ طول درمان جدید، یادداشت، پرداخت یا charge واقعی ایجاد نمی‌شود. هیچ caseId/encounterId در نمای agenda بازگردانده نمی‌شود.
- تمام تصمیم‌ها، رویداد نوبت/حضور و audit در DB؛ هیچ تماس، پرونده یا ارائه‌دهنده واقعی یا تغییر frontend وجود ندارد. سیاست زمانی/علت‌های کدشده synthetic و قابل بازنگری در گیت محصول D04/D05 است.

## ۳. شواهد آزمون اجرایی

محیط: Node.js 24، کامپایل TypeScript، PostgreSQL 17.12 واقعی روی loopback و DB خالی disposable `arama_test`؛ harness `tests/zz-iam.test.mjs` با HTTP inject و دو runtime محدود واقعی. اجرای کل مجموعه `node --test --test-concurrency=1 tests/*.test.mjs` پس از compile، مهاجرت M011 به M013 و M014–M016، اجرای مجدد migration بدون تغییر، ۸۵ FORCE RLS.

| آزمون | نتیجه |
|---|---|
| ایجاد سری M015 و تغییر همه به slot متداخل، rollback، parent revision stale، همه موفق، replay، لغو later و آزادسازی ظرفیت | پاس |
| دعوت سرپرست و review مستقل، منع تغییر action set، opt-in new، ممنوعیت رزرو مستقیم، preview/agenda خود، درخواست بدون occupancy، دو تصمیم موازی، approve/replay، تغییر زمان، expiry با تایید مستقل، رد/withdraw/لغو، revoke دسترسی، deny raw access | پاس |
| شروع و پایان واقعی encounter مطب با درمانگر تخصیص‌یافته، deny مدیر و case خارجی، ظرفیت در start/complete | پاس |
| حضوری کلینیک: منع شروع پیش از ورود، منع ورود درمانگر، arrival/replay توسط مدیر مجاز، منع شروع مدیر، start/complete درمانگر | پاس |
| رگرسیون B06-01–04a شامل race بین مطب/کلینیک، session/OTP/HTTPS و RLS | پاس |
| Browser cookie isolation/reload با Chromium | skip (باینری نصب نبود) |

**مجموع:** ۶۰ پاس، صفر fail، یک skip مرورگر (۶۱ کل). این نتیجه جای full role matrix، تست تمام وضعیت‌های گیت، P خود با proof واقعی، E2E واقعی فرانت، تست production و OpenAPI parity نیست. آزمون end-to-end این مرحله روی G (caregiver) بررسی شد؛ role P branch دارای proof canonical است ولی سناریوی جداگانه P همچنان لازم است. Docker و GitHub CI در محیط اجرا نشده‌اند.

## ۴. کار بعدی B06-04c (قبل از CARE/COM)

- Preview اثر تغییر شیفت با ID/نمای فقط در scope مجاز؛ اصلاح/revoke exception و private block با revision و guard، travel policy impact بدون افشای محل/مراجع خصوصی.
- تغییر duration/activation خدمت و provider eligibility با ردیابی تعهدهای آینده تحت lock، مدیریت تفویض/revoke action SCH عضویت موجود؛ حفظ snapshot.
- مدیریت انقضای زمانی درخواست‌ها (بدون رزرو/تغییر خودکار)، تست race و کنترل مجوزهای P/G و R/T/M روی اصلاحات باقیمانده؛ policyهای D04 (no-show grace، correction و استثنای arrival) و D03 واقعی تا تایید صریح بسته بمانند.
- تنها پس از تکمیل تحویل 04c، B06-05 CARE/COM: نسخه برنامه درمان، occurrence، outcome، یادداشت و اشتراک، پیام/یادآوری. هیچ integration فرانت قبل B07.
