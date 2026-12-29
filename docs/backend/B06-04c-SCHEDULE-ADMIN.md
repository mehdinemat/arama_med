# B06-04c — مدیریت تقویم، کاتالوگ و تکمیل چرخه نوبت

**۲۹ دسامبر ۲۰۲۶ · synthetic محلی.** مالک پس از تحویل B06-04b در main@`81d3e26` ادامه را تایید کرد. M017 فقط افزایشی است؛ migrations 001–016 تغییر نکرده‌اند. B02 D03–D06، B03 domain/authorization و معماری B04/B05 حفظ شدند. هسته SCH برای ورود به CARE/COM در B06-05 آماده است؛ گیت‌های واقعی و تکمیل worker/قرارداد هنوز بازند.

## ۱. API و حدود اختیار

همه مسیرها زیر `/v1` و نیازمند login و context معتبرند. mutation ها `Idempotency-Key` UUID و update/revoke `If-Match` revision می‌خواهند. Impact ها POST read-only هستند و revision (برای شیفت/خدمت/تخصیص) داخل body می‌گیرند؛ هیچ ledger یا reservation ایجاد نمی‌کنند.

| مسیر | مجوز و رفتار |
|---|---|
| POST /shifts/:id/impact | نقش T (خود)/R/M دارای schedule.shift.change و رابطه درمانگر؛ proposed rule کامل، canApply و affectedCount، حداکثر ۱۰۰ ID فقط با agenda.read همان سایت؛ advisory، revision. |
| PATCH /shifts/:id | همان M015؛ revalidate همه تعهدهای جاری/آینده زیر guard و rollback در تعارض، حتی اگر preview قبلاً موفق بوده است. |
| GET /sites/:id/availability-exceptions | shift.read در محل، T فقط خود؛ صفحه‌بندی و تاریخچه revoked. |
| POST /sites/:id/availability-exceptions، PATCH /availability-exceptions/:id، POST /availability-exceptions/:id/revoke | shift.change در محل، T خود؛ break/leave/override آینده؛ تغییر یا حذف override متعارض با نوبت قطعی rollback. Start/end و kind قابل اصلاح، therapist/site ثابت؛ revokedAt و revision. نوبت خودکار لغو نمی‌شود. |
| GET /me/private-blocks، PATCH /me/private-blocks/:id، POST /me/private-blocks/:id/revoke | فقط T مالک مطب مستقل با private_block.manage؛ سراسر ظرفیت درمانگر، بدون علت خصوصی در پاسخ؛ زمان آینده. جایگزینی/حذف occupancy همان تراکنش، rollback در conflict. ایجاد با M015. |
| GET /sites/:id/travel-policy، POST /sites/:id/travel-policy/impact | مدیر M یا T مالک مطب با shift.change محل فیزیکی؛ buffer فعلی و پیش‌نمایش تعارض فقط ID نوبت **محل خود** با agenda.read؛ هیچ نام/ID/زمان محل دیگر در خروجی نیست. |
| POST /sites/:id/travel-policy، PATCH /travel-policies/:id | همان اختیار؛ buffer صریح ۰–۱۴۴۰ دقیقه طبق schema، سیاست نسخه‌دار از اکنون؛ بستن نسخه قبل و ایجاد نسخه جدید با تاریخچه یا rollback. پیش‌فرض synthetic بدون policy برابر صفر؛ سیاست همپوشان/آتی قدیمی نیازمند reconciliation دستی (رد change). |
| GET /sites/:id/services/admin | M یا T مالک مطب با service.manage؛ فهرست خدمت فعال/غیرفعال مجاز؛ فهرست عادی تنها active. |
| POST /services/:id/impact، PATCH /services/:id | service.manage؛ تغییر نام/active/durationsMinutes از مجموعه D06 (۳۰/۴۵/۶۰/۹۰)؛ رد غیرفعال‌سازی یا حذف زمان دارای تعهد حال/آینده، و رد غیرفعال‌سازی با درخواست new زنده. خدمت غیرفعال در فهرست admin برای فعال‌سازی مجدد می‌ماند. Snapshot نوبت و گذشته دست نخورده. |
| GET /services/:id/providers، POST /service-providers/:id/revoke-impact، POST /service-providers/:id/revoke | service.manage؛ service/provider/site/member/revision و تعهدهای همان ترکیب؛ رد revoke تا تعیین تکلیف نوبت‌ها؛ تخصیص مجدد جدید با POST /services/:id/providers؛ revision assignment و revoke تاریخچه. لغو کل عضویت همچنان مستقل و فوری است و نوبت موجود را خودکار لغو نمی‌کند (M014). |
| POST /memberships/:id/permissions | گسترش delegation محدود M011 به actionهای SCH در سایت صریح و نقش T/R موجود؛ فقط M با membership.grant_revoke و اختیار متناظر؛ start/complete و request.create/withdraw با authority تفویض همانند M016 invitation؛ منع بالینی برای R و arrival برای T، بدون self/manager/foreign scope escalation؛ revoke فوری، no implicit grant. |
| POST /booking-requests/:id/expire | initiator P/G با grant read یا staff مجاز decide، فقط pending بعد از expiresAt و revision معتبر؛ تاریخچه decision + audit، هیچ تغییر/رزرو نوبت. |
| POST /sites/:id/booking-requests/expire | R/M دارای decide در سایت یا T مالک مطب؛ batch محدود ۱–۱۰۰ (پیش‌فرض ۳۰)، تنها deadline گذشته، خروجی تعداد بدون پرونده، SKIP LOCKED؛ replay همان count با همان key. |
| GET /booking-requests و POST /booking-requests | expiresAt/isDue در DTO؛ در ایجاد درخواست مجاز جدید، pending منقضی همان unique scope به شکل اتمیک تعیین تکلیف می‌شود؛ approve بعد از deadline حتی بدون slot پیشنهادی → expired. |

## ۲. تصمیم فنی و امنیت

- [M017](../../services/backend/migrations/017_schedule_admin.sql) یک migration forward-only، ۱۷ migration و همان ۸۵ جدول FORCE RLS؛ revocation metadata برای exception و revision برای provider assignment. لاگ audit و decision قبلی حفظ می‌شوند؛ هیچ جدول جدیدی لازم نشد.
- یک advisory lock تراکنشی **shared/exclusive** در `b606_dispatch`: همه عملیات تقویم/درخواست/ثبت نوبت و تخصیص provider در سمت shared، تغییر travel/catalog/provider revoke و permission/membership revoke سمت exclusive. این lock قبل از resource guard و ردیف‌های حوزه‌ای گرفته می‌شود. در نتیجه mutation policy نمی‌تواند بین validate و commit رزرو وارد شود. قفل‌های practitioner/subject و exclusion constraint M015 همچنان ملزوم‌اند؛ عملیات مستقل نوبت همزمان می‌ماند. تصمیم محافظه‌کارانه محلی: قفل admin در کل DB، نه per-site (travel و practitioner میان workspaceها مشترک‌اند). برای بار تولید، اندازه‌گیری contention و بهینه‌سازی پس از آزمون load/lock-order لازم است.
- در preview، نتیجه advisory بوده و IDهای local فقط در صورت agenda.read همان context emitted؛ تعارض foreign generic. mutation دوباره وضعیت واقعی را می‌سنجد و در صورت تعارض 409 عمومی، نه تغییر خودکار.
- Travel تاریخچه با valid_from/valid_until و نسخه جدید حفظ می‌شود. از لحظه تغییر، نوبت‌های آینده به بیشینه buffer محل‌های فیزیکی خود پایبندند؛ online مستثنی. policy با آینده از پیش زمان‌بندی‌شده یا چند active غیرقابل سازگاری رد می‌شود، UI نیاز به reconciliation در B07.
- Catalog تغییر duration/activation را اگر تعهد آینده ناسازگار وجود داشته باشد رد می‌کند؛ pending new زنده مانع خاموش کردن خدمت است تا توسط مسئول resolve یا expire شود. زمان‌بندی assignment جدید (valid_from) از M013؛ revoke + تخصیص مجدد (نه edit هویت و تاریخ درجا). whole membership revoke فوری باقی می‌ماند و assignment revision هم افزایش می‌یابد.
- Expire رویداد append-only و audit دارد؛ هیچ occupancy از درخواست pending ساخته/آزاد نمی‌شود. روابط P/G واقعی بدون D03 proof تایید نمی‌شوند. P canonical با fixture مستقل در تست اثبات شد. در expiry batch، شمارش idempotent دقیق committed با همان key؛ رکوردهای locked را رد می‌کند، با key تازه می‌توان دسته بعد را sweep کرد. **Worker background هنوز probe-only است**؛ سررسید درخواست از طریق sweep مجاز، expire تک، decide/withdraw و lazy replacement رسیدگی می‌شود؛ اجرای خودکار دوره‌ای در B06-06 با least-privilege worker بررسی خواهد شد. هنوز صف pending بدون مراجعه/sweep می‌تواند مورد isDue داشته باشد؛ برخلاف لغو نوبت، هیچ auto-booking رخ نمی‌دهد.
- `b606_dispatch` تنها RPC جدید tenant برای IAM/SCH/ORG/PAT، direct `b605_schedule` و `b603d_tenant` برای runtime revoke؛ `b605_grant` مستقل و فقط به invite/verify محدود. Helper های جدید internal، IAM owner NOLOGIN/NOBYPASSRLS؛ raw table و helper از runtime قابل فراخوانی نیست. هیچ ارتقای ضمنی staff قدیمی یا داده واقعی نیست.

## ۳. شواهد تست

Node.js 24.24.0، TypeScript build و typecheck، PostgreSQL 17.12 واقعی loopback و DB disposable `arama_test`. تست‌های HTTP inject و runtime roles واقعی با harness موجود؛ upgrade M011→M013→M017 و migrate مجدد no-op، ۸۵ FORCE RLS. کل suite `node --test --test-concurrency=1 tests/*.test.mjs`.

| پوشش | نتیجه |
|---|---|
| shift impact scoped (موفق/متعارض/stale)، PATCH امن، deny کلینیک خارجی | پاس |
| ایجاد/اصلاح/لغو exception با replay، stale، override دارای تعهد rollback و لغو پس از رفع نوبت | پاس |
| private block edit conflict rollback occupancy، edit/replay/revoke، deny کلینیک | پاس |
| travel impact خارجی masked، تغییر متعارض رد، version جدید/replay، ایجاد policy محل جدید و جلوگیری از duplicate | پاس |
| catalog فعال/غیرفعال و admin list، duration impact و حفظ ۴۵ دقیقه تعهد، provider revoke متعارض و موفق/replay/reassign؛ whole membership revoke revision | پاس |
| race دو HTTP connection در booking vs service deactivate، تنها نتیجه سازگار؛ تغییر duration و منع رزرو duration حذف‌شده | پاس |
| staff schedule grant/revoke فوری و منع privilege بالینی به R؛ raw table/internal RPC deny | پاس |
| G: due flag، single expiry + replay، deny sweep به بیمار، دو sweep همزمان فقط یک expiry، lazy expiry هنگام replacement؛ P verified self: proof لازم، foreign preview/direct booking ممنوع، decide پس از deadline expired، revoke | پاس |
| رگرسیون B06-01–04b، از جمله cross-workspace capacity، سری و حضور/encounter، web HTTPS/CSRF | پاس |
| Browser cookie isolation/reload | skip (Chromium نصب نبود) |

**کل اجرا:** ۶۲ پاس، صفر fail، ۱ skip (۶۳ کل). اعتبارسنجی ایستای B05 مستقل از اجرا: ۷۹ جدول مرجع، ۱۳۵ عملیات، ۹ DTO example؛ نه OpenAPI parity. Docker Compose/GitHub CI و تست load، browser حقیقی، ماتریس کامل نقش‌ها و policy واقعی هنوز اجرا نشده‌اند.

## ۴. گیت‌ها و ادامه B06-05

- SCH synthetic به سطح مورد نیاز برای ورود به CARE/COM رسید. D04 سیاست grace/no-show/terminal correction و استثنای شروع حضوری بدون arrival تا تایید صریح بسته‌اند؛ D03 واقعی، travel/expiry سیاست عملیاتی و load تأیید تولید نشده. اجرای زمان‌بندی خودکار انقضا و outbox در B06-06؛ parity رسمی OpenAPI و typed client در B06-07.
- B06-05 ابتدا CARE: برنامه درمان در care case فعال و care-team grant، draft/publish نسخه append-only، occurrence مادی‌شده به timezone و outcome event/revision؛ note و share با حداقل دسترسی. سپس COM: messaging/attachment/quarantine/reminder/outbox و tests provenance/immutability/revocation. منابع: B02، B03 lifecycle/domain/auth/projections، B04 consistency/security و B05 API/DDL؛ محدوده جدید همچنان synthetic. برای تحویل قابل آزمون می‌توان CARE و COM را به زیرمرحله جدا تقسیم کرد.
- فرانت در B07؛ هیچ تغییری در apps، billing/production، واقعی‌سازی OTP یا clinical data یا استقرار در این مرحله صورت نگرفت.
