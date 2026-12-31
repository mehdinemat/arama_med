# B08-06a1 — دعوت بیمار/همراه، بررسی مستقل و لغو دسترسی

**وضعیت:** ۳۱ دسامبر ۲۰۲۶ · مالک ادامه مرحله را تایید کرد؛ این slice از B08-06a محلی و فقط با داده ساختگی تکمیل شده است. مبنا: `main@9db0574` (B08-05g). تصمیم اجرایی: به‌دلیل تفاوت خطر و پیچیدگی، triage مرحله B08-06a به a1 (رابطه و مجوز) و a2 (چرخه پرونده و شکاف‌های دیگر) تقسیم شد، نه اینکه تمام P0 بسته تلقی شود.

## گردش و حدود مجاز
- درمانگر یا عضو مجاز کلینیک، در context انتخاب‌شده و پرونده فعال تحت اختیار فعلی، نوع دعوت self/caregiver، گیرنده fixture و scope را مرور و با تایید جداگانه ثبت می‌کند. پیش‌فرض UI فقط هویت است؛ گزینه دیگر هویت + رزرو است، نه دسترسی بالینی. صادرکننده فقط دعوت‌های متعلق به همان حساب/context را می‌بیند و دعوت pending خود را می‌تواند لغو کند.
- بیمار/همراه از جریان سابق accept دعوت یک‌بارمصرف استفاده می‌کند؛ قبول دعوت به‌تنهایی دسترسی به پرونده ایجاد نمی‌کند. رابطه خود بیمار و همراه مستقل است و scope به پرونده و workspace مقید است؛ وجود شماره تلفن مشترک مجوز نیست.
- در حساب کاربر مجاز T/R/M، صف مستقل بررسی فقط کارهای قابل‌دسترسی را نشان می‌دهد. صادرکننده و گیرنده واجد شرایط بررسی همان دعوت نیستند. تصمیم تنها با evidence fixture قبلاً provision شده توسط operator و معتبر، در محدوده همان تصمیم/رابطه انجام می‌شود. UI مدرک هویتی نمی‌سازد و از کاربر مدرک واقعی درخواست نمی‌کند.
- پس از تایید، اعطای دسترسی اقدامی جداگانه است: سرور دوباره مجوزهای reviewer/issuer، وضعیت پرونده، اعتبار مدرک و رابطه، scope دقیق، عدم وجود grant تکراری و وضعیت حساب را بررسی می‌کند. reviewer مجاز می‌تواند دسترسی صادرشده توسط خودش را با revision، همان scope و علت صریح لغو کند؛ امکان لغو با اختیار فعلی باقی است حتی اگر اختیار بررسی/صدور از بین رفته باشد. هیچ تصمیم جدیدی درباره سیاست D03 یا اثبات واقعی هویت اتخاذ نشده است.
- journal همان actor/context و کلید عملیات را بدون payload نگه می‌دارد. recovery فقط با مجوز فعلی و مالکیت نتیجه انجام می‌شود؛ replay خودکار یا افشای دعوت/مدرک ممنوع. سرور مرجع نهایی مجوز است؛ UI و hintهای canGrant/canRevoke صرفاً راهنمایی‌اند.

## تغییرات فنی
- `services/backend/migrations/030_patient_access_workflow.sql` (M030): projection محدود، predicate بررسی مستقل، و recovery scoped عملیات invitation/review/grant/revoke؛ بدون جدول یا نقش جدید. readiness به M030 به‌روزرسانی شد.
- دو GET صفحه‌بندی‌شده جدید زیر prefix موجود API: `/records/:id/access-invitations` (فقط صادرکننده) و `/identity-reviews` (صف reviewer)؛ endpointهای mutation موجود دوباره استفاده می‌شوند. projectionها token/hash، اطلاعات تماس گیرنده و شواهد خام را برنمی‌گردانند. قراردادهای machine-readable و TypeScript به **۱۷۲ operation** ارتقا یافتند؛ سرور و کلاینت همزمان ارتقا یابند.
- `packages/iam-session` پنل مشترک در وب بیمار/درمانگر، native بیمار/درمانگر و Expo کلینیک؛ فرم/مرور دعوت در پرونده و صف بررسی/اعطا/لغو در حساب با role/context gating. demo موجود دست‌نخورده است؛ UI اصلی و operator onboarding مستقل هنوز parity کامل ندارند.
- اجرای مجاز/غیرمجاز با PostgreSQL واقعی، DTO محدود و mock-HTTP مرورگر؛ هیچ PSP، export، تنظیمات production یا انتشار APK اضافه نشده است.

## پیگیری P0 و پذیرش
| بند B02 | شواهد a1 | مانده |
|---|---|---|
| ID-03 / AT-03 | دعوت پرونده، لغو pending، actor/context، پذیرش قبلی یک‌بارمصرف، بررسی جدا و grant؛ پوشش منع دسترسی مجدد/مستقل در تست‌های موجود و افزوده | اثبات هویت و onboarding واقعی، مرور مستقل سیاست D03 |
| ID-04 / AT-04 | scope رابطه دقیق، عدم پیوند از شماره، اعطا/لغو و projection محدود؛ آزمون clinic/private و deny بین workspaceها | UI کامل scopeهای بالینی/پیام و آزمون device/سناریوهای سرپرستی واقعی |
| PT-01 | جریان دعوت به پرونده فعال مجاز متصل است | فرم کامل سن/تماس، مدیریت رابطه و UX اصلی |
| PT-04 / AT-08 | خارج از a1؛ وضعیت active در policy خواندن/اعمال دعوت لحاظ شده | archive/restore، preview تعهدهای باز، منع عملیات جدید و حفظ تاریخچه |
| ORG-01/02، SYS-01/02 | نقش و مجوز فعلی، revision و journal بدون payload، recovery تأیید سمت سرور | مدیریت کامل اختیار/شعبه، threat model و آزمون مستقل |

## شواهد آزمون محلی
- PostgreSQL 17.12 disposable و backend HTTP/TLS: **۷۹/۷۹** بدون skip، DTO موفق **۱۷۲/۱۷۲**؛ شامل scope خصوصی/کلینیک، تقابل issuer/reviewer، نقض workspace، evidence، grant/revoke و recovery. Chromium واقعی headless 158 برای cookie/session browser isolation.
- cold restore PASS: **۳۰ migration، ۹۱ جدول، ۱۹۶۶ ردیف ساختگی** با fingerprint، RLS/roles/no-op/restricted access؛ زمان محلی ۳٫۳۹ ثانیه (نه RTO تولید).
- ۵۰/۵۰ آزمون IAM session/domain، ۷/۷ typed client، ۱۴/۱۴ کلینیک؛ قرارداد generate check، OpenAPI TypeScript و lint؛ ساخت وب هر سه محصول و smoke مرورگر P/T/R/M پاس (از جمله گردش جدید M با mock HTTP).
- بررسی TypeScript native بیمار/درمانگر و Android Metro bundle هر دو، به‌همراه Expo Android export کلینیک پاس شدند (فقط bundle، نه APK یا انتشار).
- بررسی device واقعی، CI remote، staging و security review مستقل انجام نشده‌اند. اجرای مستقیم ابزارهای نصب‌شده به‌جای wrapper pnpm به‌دلیل ناسازگاری نسخه میزبان؛ pin پروژه تغییری نکرد.

## گیت بعدی پیشنهادی (نیازمند تایید مالک)
**B08-06a2:** ابتدا طراحی و تست archive/restore مطابق D02 و AT-08 (preview تعهد باز، حفظ تاریخچه، منع کار جدید/restore مجاز)، سپس triage مابقی P0 مربوط به سن/تماس، authority، رابط اصلی و operator onboarding. inventory کامل [B08-05g](B08-05g-PROVIDER-SERIES-COM.md) همچنان مرجع است. B08-06b برای security/device/CI/staging/soak پس از P0. B07-03P بانک واقعی و export P1 معوق و مستقل. هیچ تایید انتشار یا پایلوت بالینی در این سند وجود ندارد.

**پیگیری:** [B08-06a2 چرخه پرونده](B08-06a2-RECORD-LIFECYCLE.md) پیاده شد؛ B08-06a3 برای تکمیل operator onboarding / authority / history و شکاف‌های باقی‌مانده پیشنهاد می‌شود.
