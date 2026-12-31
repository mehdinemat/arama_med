# B08-05g — انتساب درمانگر، تغییر سری، پیوست اتمیک پیام و inventory P0

وضعیت: اجرای محلی synthetic با تایید مالک. این مرحله نه انتشار، نه پرداخت بانکی، نه فعال‌سازی export است. ارتقای migration/API/client همزمان لازم است.

## تحویل و قراردادهای اجرایی

| گردش | نقش / مرز | اجرای سرور و کلاینت |
|---|---|---|
| انتساب یک درمانگر به خدمت | M مجاز شعبه یا T مالک مطب مستقل؛ بدون اعطای دسترسی بالینی | GET /services/{id}/provider-candidates، list صفحه‌بندی‌شده از فقط عضویت‌های T فعال و حرفه تاییدشده، مطابق workspace/site/grant فعلی و بدون انتساب معتبر موجود. projection فقط id عضویت، practitionerId، label؛ هیچ شناسه دلخواه تایپ نمی‌شود. مرور خدمت/شعبه/نام/زمان، سپس POST /services/{id}/providers؛ شروع انتساب زمان مرور (نه تنظیم تاریخ دلخواه)، ثبت و تعارض بر اساس server. |
| تغییر سری نوبت | T برای نوبت خودش یا R/M دارای هر دو مجوز reschedule و agenda در شعبه؛ نه P/G (درخواست مستقل) | POST /appointments/{id}/series-reschedule-impact، body revision/seriesRevision/slot/scope، فهرست حداکثر ۱۲ عضو آینده مجاز، زمان قبل/بعد در timezone شعبه و canApply. بدون اطلاعات نوبت متعارض، بدون رزرو ظرفیت. ثبت با scheduleReschedule و reviewedIds؛ تطابق مجموعه دقیق، revision، حضور، eligibility و occupancy در تراکنش کنترل می‌شوند؛ تعارض کل سری رد. کلاینت پاسخ را با همان مجموعه، زمان، seriesRevision و context مقایسه می‌کند. |
| پیام تازه همراه یک پیوست نمونه | T/P/G عضو گفتگو و دارای اقدام ارسال/آپلود (بررسی سمت سرور) | attachment intent برای conversation دقیق، PUT بایت ثابت متنی، فقط accepted سپس مرور متن اختیاری/فایل. POST /conversations/{id}/messages با assetIds، ایجاد message، link، receipt/outbox و commit در یک تراکنش؛ هیچ درخواست link مستقیم برای conversation. در نبود attachment.read، فیلد attachmentLinkIds ممکن است حذف شود؛ قرارداد DTO اصلاح شد. دریافت پیوند واقعی از تاریخچه مجاز. |

M029: b615_discovery به عنوان SECURITY DEFINER با search_path=pg_catalog و grant فقط tenant API، بدون جداول/مجوز جدید. قفل مشترک تقویم هماهنگ با M017، guard و بررسی entitlement جاری. b605_change بسط اختیاری reviewedIds برای سازگاری با API موجود؛ کلاینت جدید در تغییر series پس از مرور آن را ارسال می‌کند؛ کلاینت قدیمی/تصمیم درخواست بدون reviewedIds همچنان همان قواعد موجود را دارد. b613 recovery شامل assignProvider با actor/context اولیه، service.manage و تطبیق انتساب و عضویت جاری؛ عملیات series از schReschedule و پیام از comMessageSend بازیابی می‌شود. هیچ متن، بایت فایل، شناسه پرونده/خدمت یا payload در journal ذخیره نمی‌شود. بازیابی status به معنی بازپخش payload یا ادامه خودکار upload نیست.

### محدودیت‌های عمدی
- پیش‌نمایش زمان آزاد اولیه ممکن است زمان هم‌پوشان با خود نوبت نشان ندهد؛ این مرحله سیاست ظرفیت را عوض نمی‌کند. ردیف‌های خارج بازه تقویم هم اگر در سری واجد شرایط آینده باشند مرور می‌شوند؛ گذشته و دارای حضور خارج‌اند.
- انتساب فقط زمان شروع مرور، نه انتخاب بازه اعتبار یا تجدید خودکار. لغو انتساب سابق B08-05f باقی است. در کلینیک T غیرمالک حق مدیریت کاتالوگ ندارد؛ server 404.
- تنها محتوای ثابت synthetic در اپ، بدون picker یا فایل پزشکی واقعی. orphan accepted پس از انصراف/قطع ارتباط خودکار به پیام دیگری وصل یا دوباره ارسال نمی‌شود؛ retention/cleanup تولید همچنان گیت باز. پوشش پیام media در بک‌اند از M019؛ هیچ آپلود واقعی یا پیامک/Push فعال نیست.
- نه parity بصری کامل با mockهای طراحی اولیه، نه آزمون device واقعی یا release. وضعیت اتصال P0 به معنی پوشش تمام AT یا مجوز استفاده واقعی نیست.

## inventory P0 در برابر B02 (canonical scope)
«متصل» یعنی slice synthetic عملیاتی، نه تایید تمام جزئیات محصول. «ناقص» یعنی قابلیت/نمای باقی‌مانده باید پیش از پایلوت طبق گیت مستقل بسته شود؛ «گیت» یعنی زیرساخت/تصمیم تولید هنوز باز. جمع‌آوری بر مبنای B02-REQUIREMENTS و B08-05…g، بدون تغییر B02.

| ID | وضعیت محلی | شواهد و شکاف مشخص برای کار بعدی |
|---|---|---|
| ID-01 | متصل/گیت | ورود fixture OTP، rotation، revoke و logout؛ OTP/هویت/دستگاه واقعی گیت D03 |
| ID-02 | متصل | context و عضو/لغو M، مطب مستقل؛ مدیریت workspace/site/account کامل UI نشده |
| ID-03, ID-04 | ناقص | onboarding/دعوت عضو و accept محدود؛ دعوت بیمار/همراه، review مستقل، grant/revoke دقیق رابطه هنوز به همه صفحه‌ها وصل نیست |
| ID-05 | متصل/ناقص | profile تخصص و شیفت/اعلان؛ ویرایش حساب و تنظیمات کامل جزئیات |
| PT-01 | ناقص | CRUD scoped، backend age/date/contact؛ فرم کامل تماس/سن و رابطه در طراحی اصلی و جریان SSR/device |
| PT-02 | ناقص | جستجو و صفحه‌بندی؛ UX فیلتر و تشخیص تکراری (بدون merge) و بازبینی نرمال‌سازی |
| PT-03 | متصل | تفکیک scope اداری، clinical/care notes و گزیده؛ تست مستقل دستگاه و projection لازم |
| PT-04 | باز | archive/restore همراه تعهدها و اثر رزرو/تجویز؛ بررسی مدل/contract اجرایی پیش از ساخت UI، D02 policy حفظ شود |
| PT-05 | ناقص | هدف، نسخه یادداشت/گزیده و revoke متصل؛ ارزیابی هدف و ارتباط نوبت/assessment UI کامل نیست |
| ORG-01, ORG-02 | متصل/ناقص | catalog، assignment و revoke، membership و permissions، مطب جدا؛ ساخت/ویرایش شعبه و workspace و تیم درمان نیاز parity UI |
| SC-01 | ناقص | agenda scoped/range، dashboard؛ grid روز/هفته/ماه و صف دیرکرد/فیلترهای UX |
| SC-02 | متصل/ناقص | server ظرفیت/تداخل masked و shift/exception/block؛ مدیریت/مرور travel policy در UI باقی |
| SC-03, SC-04 | متصل | رزرو review و series book/cancel/reschedule، guard، race و no stale؛ آزمون مرور مستقل |
| SC-05 | متصل/ناقص | تغییر/لغو و reason سری، تاریخچه و state؛ UI دلیل تک‌نوبت و مسیر عدم حضور باید بررسی/تکمیل شود |
| SC-06 | متصل | preview اثر شیفت و تغییر محدود exception/block؛ حل تعارض در UI پیشرفته و بازبینی policy |
| SC-07, SC-08 | متصل | P/G درخواست و انصراف، R/T/M صف و تصمیم، ظرفیت مجدد؛ expiry/route tests |
| SC-09 | متصل | arrival مجزا از clinical start/complete؛ device/review حالت خطا |
| SC-10 | ناقص | timezone و local wall-clock، DST و گام ۱۵ دقیقه سمت سرور؛ تقویم شمسی/شنبه‌محور و parity طراحی باقی |
| CL-01 | ناقص | exercise list/create، پیوست نسخه؛ version/favorite/filter/رسانه پیشرفته UI، review محتوا و فایل واقعی باز |
| CL-02, CL-03 | متصل/ناقص | draft/create/edit/publish/renew/end/discard، نسخه تاریخی؛ کپی/ویرایش پیشرفته و parity طراحی باز (کپی بیمار جدید P1) |
| CL-04, CL-05, CL-06 | متصل | occurrence و گزارش/اصلاح/پیشرفت از server؛ playback/device و نمای chart/آفلاین کامل نیست |
| CL-07 | ناقص | هدف/notes/progress/followup جدا؛ goal assessment و نماهای clinical review کامل نیست |
| CM-01, CM-02 | متصل | گفتگو، پیام نمونه با پیوست، read و followup؛ دستگاه/queue layout و خطاهای peer مستقل |
| CM-03 | متصل/گیت | اعلان درون‌اپ، preference، reminder و worker synthetic؛ delivery واقعی D12 بسته |
| CM-04 | متصل/گیت | intent/bytes/check/attach/download/revoke (پیام، پرونده و درمان، fixture-only)، storage/quarantine/scanner/retention واقعی باز |
| FN-01, FN-02, FN-03, FN-04, FN-05 | متصل/گیت | تعرفه/terms، charge، receipt و نقد/کارت‌خوان، correction/refund/cap؛ D08–D11 و policy لغو/غیبت واقعی باز |
| FN-06, FN-07, FN-08 | متصل/گیت | گزارش/رسید روز و cash close، recovery؛ policy تسویه و RPO عملیاتی بررسی شود |
| FN-10 | متصل/گیت | checkout P self برای clinic/private practice، جدا و synthetic؛ B07-03P PSP/policy unpaid معوق |
| SYS-01, SYS-02, SYS-03 | متصل/ناقص | scope server، idempotency/revision و journal محدود، data hide offline؛ queue/outcome offline D14 فعال نیست، recovery همه commandها نه فقط گردش‌های متصل |
| SYS-04, SYS-05 | ناقص | پیام خطا fail-closed، server sync و zone؛ field-level UX و parity فارسی/شمسی/فارسی‌سازی کامل |
| SYS-06 | متصل/گیت | audit/trace محلی و محدود، گیت دسترسی audit/read/support و independent security |
| SYS-07 | گیت | امنیت و کمینه‌سازی محلی؛ رضایت، retention، threat model و انتشار واقعی |
| SYS-08, SYS-09 | متصل/گیت | bounded load و restore محلی؛ الگوی workload پایلوت، remote CI/staging/soak، RPO/RTO، lost device و monitor واقعی باز |

P1 جدا: PT-06/export طبق گیت B08-05f غیرفعال، SC-11 group/public booking، CL-08 template/copy، CM-05 کانال/رسانه پیشرفته، FN-09 گزارش/تسویه گسترده. تصمیم جدید بدون تایید مالک وارد نشده است.

## شواهد اجرای محلی
- ۶۹/۶۹ unit نشست/کلاینت/کلینیک؛ ۳ سناریو تازه: انتخاب candidate و journal، تضاد/مجموعه series exact، پیام+فایل و masked DTO، نبود link جدا.
- PostgreSQL 17.12/HTTP/HTTPS واقعی: ۷۹/۷۹ backend، ۱۷۰/۱۷۰ success DTO، ۰ skip. پوشش candidate مجاز/نامربوط/بعد assignment، recovery commit/seal، series conflict/old revision/tenant deny/changed reviewedIds و replay؛ COM اتمیک و fixture پیشین. Cold restore: ۲۹ migration، ۹۱ جدول، ۱۹۵۹ ردیف synthetic fingerprint، RLS و role separation، no-op، ۵٫۸۶ ثانیه محلی (نه RTO).
- OpenAPI regeneration check، openapi-typescript check و Redocly lint پاس. TypeScript API/client/session و native؛ سه web build (Vite بیمار/درمانگر و Expo کلینیک)، دو Metro Android bundle؛ ۴/۴ browser smoke واقعی Chromium با API mock (P/T/R/M)، شامل پیام+پیوست T، review/ثبت سری R، discovery/انتساب M و regression P/checkout. آزمون واقعی HTTP/PG جداست؛ device و pipeline remote انجام نشده.

## مرحله پیشنهادی پس از تایید مالک — B08-06
ابتدا B08-06a: triage و بستن شکاف‌های P0 فوق با اولویت identity invitation/review & controlled patient lifecycle/permissions؛ همزمان acceptance mapping AT و تست deny، بدون تغییر قواعد تاییدشده. سپس B08-06b: independent security، threat model، Android/iOS و Expo device real، CI/staging pipeline و تست soak با fixture. انتشار/داده واقعی فقط پس از رفع گیت‌های D و تصمیم مالک؛ PSP B07-03P و export P1 مسیر مستقل.

**پیگیری:** [B08-06a1](B08-06a1-PATIENT-ACCESS-WORKFLOW.md) بخش دعوت/بررسی مستقل و رابطه را تکمیل کرد؛ archive/restore و سایر موارد P0 این inventory در B08-06a2 و مراحل بعدی باقی‌اند.

**پیگیری:** [B08-06a2](B08-06a2-RECORD-LIFECYCLE.md) archive/restore و بخش فرم PT-01 و اختیار مجزا را پوشش داد. باقی inventory هنوز گیت است؛ B08-06a3 برای operator onboarding، authority و history/تعهدها پیشنهاد می‌شود.
