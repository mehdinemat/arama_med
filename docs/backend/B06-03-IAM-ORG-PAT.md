# B06-03 — هسته اجرایی هویت، سازمان، بیمار و مطب مستقل

**وضعیت ۲۸ دسامبر ۲۰۲۶: پیاده‌سازی هسته محلی و گردش دعوت محدود (synthetic). گیت‌های onboarding/reviewer و چند عملیات سازمانی باقی است؛ این سند ادعای تکمیل کل IAM یا آماده بودن تولید ندارد.** مبنا: `5fb0756` (B06-02). کاربر ادامه B06-03 را تایید کرد؛ در مورد ورود با موبایل و تفاوت سه مسیر سوال کرد و توضیح مبتنی بر تصمیم‌های قبلی را پذیرفت.

> این گزارش تاریخی B06-03a است. وضعیت جدید: [B06-03b](B06-03b-ONBOARDING-REVIEW-CATALOG.md)، گردش‌های synthetic و گیت‌های باقی‌مانده.

## ۱. ثبت‌نام و ورود پیشنهادی مطابق B02/D02/D03

| شخصیت | ورود | راه‌اندازی/فعال‌سازی | پیاده‌سازی فعلی |
|---|---|---|---|
| کلینیک | شماره موبایل حساب مدیر/مالک + OTP | راه‌اندازی کنترل‌شده مرکز و مدیر، تایید صلاحیت، سپس ایجاد شعبه و تفویض مجاز | fixture مرکز و مدیر preverified؛ تنظیم نام مرکز/شعب و تفویض محدود فعال؛ ثبت‌نام عمومی/تایید مرکز ندارد |
| کاردرمانگر | شماره موبایل همان حساب + OTP | راه‌اندازی و تایید پروفایل حرفه‌ای؛ عضویت مرکز از فرآیند مجاز؛ ایجاد مطب مستقل با همان حساب | fixture حساب/حرفه تاییدشده؛ ساخت مطب شخصی، context مستقل، خواندن/ثبت بیمار و case فعال |
| بیمار | شماره موبایل و OTP، پس از دعوت/اثبات هویت | ایجاد پرونده provisional توسط درمانگر/پذیرش؛ دعوت recipient-bound؛ تایید رابطه قبل از grant | دعوت و قبول یک‌بار مصرف برای حساب synthetic preverified و review pending؛ هیچ ساخت خودکار حساب/grant/merge |
| سرپرست/همراه | حساب خود + OTP | یک حساب می‌تواند برای چند subject/record مجوزهای جدا داشته باشد؛ شماره مشترک اثبات رابطه نیست | دسترسی read فقط با grant از قبل تاییدشده fixture، revoke فوری همان grant؛ تایید واقعی D03 هنوز بسته |

- ثبت‌نام عمومی در P0 مصوب نیست. فرم onboarding/مرجع تایید صلاحیت و مرکز و فرایند اثبات سرپرستی باید جدا با مالک محصول تصمیم‌گیری شود. OTP فقط اثبات کنترل کانال است، نه اثبات صلاحیت یا رضایت.
- در این محیط شماره واقعی پذیرفته نمی‌شود: فقط recipient با الگوی `fixture-...`، credential digest حساب fixture تاییدشده و تماس تاییدشده/لغونشده. OTP شش رقمی تصادفی در adapter in-process test قابل دریافت است؛ پاسخ API یا لاگ شامل OTP/token دعوت نیست. Default delivery کد را دور می‌اندازد، پس سرور standalone بدون adapter آزمایشی قابل ورود نیست. هیچ پیامک/Provider واقعی یا حساب واقعی ساخته نشده است.
- ریزمقادیر اجرایی تستی (قابل بازبینی): ۵ دقیقه اعتبار OTP، ۵ تلاش، فاصله ارسال مجدد ۳۰ ثانیه، ۵ challenge در ۱۰ دقیقه برای گیرنده، ۱۰۰ challenge در ۱۰ دقیقه global. access ۱۵ دقیقه، refresh تا ۳۰ روز ثابت بدون تمدید عمر family. HMAC-SHA256 دامنه‌دار با pepper ۳۲ بایتی جدا، token تصادفی ۲۵۶ بیتی، refresh rotation اتمیک؛ replay قدیمی همان family را لغو می‌کند. در production rate/device abuse، SMS delivery، recovery و key rotation نیازمند کار جداست.

## ۲. معماری و اجرای محلی

- M011: [011_iam_org_pat.sql](../../services/backend/migrations/011_iam_org_pat.sql)، immutable پس از commit. جدول جدید `invitation_intent` برای scope درخواست + context صادرکننده + acceptor/زمان (در B05 اتصال durable این اطلاعات وجود نداشت). ۸۰ جدول دامنه با FORCE RLS، ۱۱ migration. جدول جدید فقط intent است، **grant نیست**. M001–010 بدون تغییر؛ regression B06-02 در snapshot M010 اجرا و بعد upgrade به M011.
- [bootstrap-iam.sql](../../infra/postgres/bootstrap-iam.sql) admin-only local یک‌باره، NOLOGIN owner جدا و دو runtime login اختیاری. هیچ role runtime حق login پیش‌فرض ندارد مگر opt-in؛ هر دو password جدا از probe/migrator/admin. existing B06-02 volume باید bootstrap یک‌باره را با ادمین مجاز انجام دهد، نه reset.
- [IAM service/controller](../../services/backend/src/modules/iam) با Nest/Fastify، parameterized pg queries و سه RPC محدود `b603_auth`, `b603_identity`, `b603_tenant` با SQL SECURITY DEFINER؛ owner NOLOGIN، fixed search_path، function execute عمومی revoke، helperها فقط owner. SELECT مستقیم workspace/site مبتنی بر GUC در M009 revoke شد؛ حتی GUC جعلی یا فرض role owner اطلاعات نمی‌دهد. App فقط دو pool login مجزا با URL لوپ‌بک و env تست/توسعه. SQL routines برای هر درخواست digest نشست معتبر و actor_context متعلق به همان حساب، workspace و scope واقعی را تطبیق می‌دهند. عضویت/scope/action/revoke/time، profile verified T، patient_site_access و case assignment برای محل لازم است. role و actor در payload پذیرفته نمی‌شوند.
- عملیات نوشتن مرتبط، scope و target و If-Match را در idempotency digest ثبت می‌کند؛ عملیات با همان کلید و payload در همان context پس از reauth، اگر revision حاصل هنوز جاری باشد نتیجه مجاز را برمی‌گرداند، تغییر payload 409، stale update 412. بعد از revision/لغو جدید نتیجه تاریخی را افشا نمی‌کند؛ replay lost-response lookup عمومی B06-06. دعوت مصرف‌شده و grant revoke تکرار شده برای reauth fail-closed هستند. audit success/replay metadata بدون متن، رمز یا token؛ audit کامل deny events و retention آینده.
- M011 marker readiness فقط schema readiness است، نه موفقیت هر business pool یا production readiness. API routes تنها وقتی هر سه config IAM تنظیم شده‌اند register می‌شوند؛ وگرنه health-only، همان B06-02.
- ساخت پرونده همیشه provisional Person + Subject مستقل، record در workspace و site access اتمیک؛ هیچ جستجوی شماره بین workspace یا merge. clinician clinic search صرفاً record ساخته‌شده خودش یا assignment معتبر؛ مدیر/پذیرش scope site، F و P/G ممنوع از لیست کارکنان. دریافت پرونده P/G فقط grant دقیق همان record، هیچ global subject/owner/clinical داده‌ای. P/G workspace projection و سایر عملیات clinical/schedule هنوز بسته.

## ۳. مسیرهای فعال (۲۷ عملیات از قرارداد B05؛ در حد synthetic)

| عملیات | وضعیت |
|---|---|
| POST auth/challenges, verify, refresh | OTP fixture؛ preverified account، rotate/replay |
| GET/PATCH me, GET me/contexts، GET me/sessions، POST revoke session | self-only، pagination و revision |
| POST private-practice، GET/PATCH workspace، GET/POST sites، PATCH site | T verified owner/M مجاز؛ global config requires global grant/scope؛ patch site نام فقط، timezone/location نیاز impact B06-04 |
| GET memberships، POST membership permissions | خواندن خود یا M scope؛ تفویض/revoke محدود روی عضویت فعال R/T موجود، site صریح، هم مجوز اعطا و هم مجوز خود action، منع self و clinical/admin/finance؛ بدون ساخت نقش/عضویت یا revoke global scope |
| GET/POST site records، GET/PATCH record، POST record sites | scope check، نام/سن/تاریخ تولد synthetic، revision و انتقال مجاز بین شعب؛ contact به دلیل key-management policy، 422 (بدون ذخیره plaintext) |
| POST record cases، GET case | مطب مالک eligible: active case و assignment پایه همان T؛ مرکز: pending case، بدون assignment خودکار؛ خواندن clinical فقط T با رابطه |
| POST access-invitations، POST invitations accept، POST access-grants، POST revoke access-grant | ایجاد/مصرف token دعوت فقط برای درخواست patient.identity.read، recipient-bound، issuer دوباره بررسی و review pending؛ verify-grant غیرفعال 422 برای reviewer مجاز و 404 دیگران؛ G خروج از grant خودش |

نام دقیق routeها و payload‌ها در controller است. ۲۷ route register شده لزوماً ۲۷ قابلیت کامل نیستند؛ verify-grant policy gate است. Schema DTOهای response حداقلی به صورت explicit ساخته می‌شوند؛ validation اولیه دستی stricter از OpenAPI است (مثلاً سقف ۲۰۰ کاراکتر نام، انتخاب locale محدود fa/en، عمر گزارش‌شده حداکثر ۲۴۰۰ ماه synthetic، cursor UUID keyset). client generation و انطباق کامل OpenAPI B06-07.

## ۴. شواهد اجرای واقعی

- Node 24.24.0، pnpm 10.32.1، PostgreSQL 17.9 واقعی در process موقت، باینری همان embedded-postgres تست قبلی (dependency production نیست). PG موقت با رمز تصادفی؛ داده مصنوعی فقط؛ SQL bootstrap مشترک و test fixture، shutdown پس از آزمون.
- `pnpm backend:typecheck` PASS و `pnpm backend:test` PASS **۴۴/۴۴، ۰ skipped**، شامل ۳۴ آزمون regression B06-02 و ۱۰ مورد B06-03 (subtestها نیز در شمارش Node). مسیرهای Nest/Fastify با inject روی HTTP handler واقعی و دیتابیس واقعی؛ قبلی loopback TCP واقعی.
- شواهد [zz-iam.test.mjs](../../services/backend/tests/zz-iam.test.mjs): M011 upgrade و checksum/no-op، ۸۰ FORCE RLS، OTP fixture/عدم وجود حساب/انقضا/max attempts/reuse/refresh replay concurrent، account/self sessions، نقش‌های جدا، private workspace چند context، site permissions و transfer، deny foreign record، lack of assignment، optimistic revision/idempotency، invitation recipient-bound/one-time/review pending، revoke محدود مدیر/منع self escalation، grant caregiver و revoke، raw SQL denial و GUC spoof.
- اجرای مستقل M001–M011 از صفر با CLI واقعی در کلستر تازه PASS؛ اجرای مجدد no-op و probe/API/worker جدا ۱/۱ PASS. اعتبارسنجی ایستای B05 نیز PASS.
- فقط کلستر موقت و mock delivery؛ اجرای GitHub Actions/Docker واقعی، load، pen-test، کامل ATها، provider حقیقی، frontend/client، browser cookie+CSRF و بازیابی اجرا نشده‌اند. B05 mapها همچنان planned/partial؛ موارد زیر trace دقیق این مرحله‌اند.
- Claim fingerprint و authorization روی retry با تغییر revision/لغو محافظه‌کارانه است؛ lookup عملیات مرکزی و exact original response semantics در B06-06. Race test محدود refresh؛ همه raceهای membership/scope و archive/therapy بررسی نشده‌اند.

| معیار B02 | شواهد جزئی B06-03 | باقی |
|---|---|---|
| AT-01 | انقضا، تلاش، مصرف، عدم نشست جدید، refresh race | آزمون abuse واقعی و audit deny |
| AT-02 | context مطب/کلینیک جدا، لغو permission و membership، منع context خارجی | sync/cache و سناریوی جامع چند شعبه |
| AT-03 | دعوت recipient-bound و one-time، pending review، بدون grant | تایید واقعی هویت و فعال‌سازی grant |
| AT-04 | دسترسی caregiver به record واحد و deny record دیگر، revoke فوری | دو فرزند/همراه و گزارش occurrence در B06-05 |
| AT-05 | search site scope و deny پرونده خارجی | نرمال‌سازی ی/ک فارسی، pagination/aggregation tests کامل |
| AT-06 | دسترسی مستقیم role به clinical_note و case خارجی منع | clinical/attachment actions و response projection B06-05 |
| AT-08 | هنوز archive اجرا نشده | تعهدهای باز و restore/impact |

### ۵. باقی‌مانده B06-03b قبل از خروج کامل B06-03

1. جریان provisioning/activation کلینیک و پزشک/درمانگر جدید به‌صورت کنترل‌شده، تایید مرکز/مدارک حرفه‌ای و مسئول approve (B02 ثبت‌نام عمومی P1). دعوت عضویت همکار، role envelope و قبول/revoke lifecycle: B05 body دعوت عضویت role مشخص ندارد؛ قبل از فعال کردن role باید قرارداد روشن شود؛ هیچ نقش از action IDs حدس زده نشود.
2. اثبات هویت/consent/guardianship D03 و reviewer authorization؛ ساخت grant از review واقعی با کنترل issuer/recipient و scope، مرور/رد و revoke توسط authority مجاز؛ محتوا و روش proof نیاز تصمیم مالک. عدم استفاده از پذیرش دعوت به عنوان اثبات سرپرستی. بازیابی/step-up، web cookie security.
3. profile edit/read و خدمات/صلاحیت provider/site با سیاست دقیق؛ تخصیص/لغو تیم بالینی در کلینیک با eligibility/consent وعدم self grant؛ case private initial تنها assignment فعلی. archive/restore نیاز بررسی تعهدهای نوبت/مالی مرحله بعد.
4. encryption/contact field، session lifecycle کامل و revoke مدیریت شده، تست‌های integration و allow/deny کامل. هیچ real provider یا real data قبل گیت انتشار.
5. سپس B06-04 تقویم، خدمات provider eligibility و commandهای نوبت با race tests. از B06-03b باقی‌مانده پرش نکنید مگر بعد از ثبت تصمیم و explicit approval.

**تصمیم اجرایی ثبت‌شده:** به دلیل D02/D03 باز، هیچ signup عمومی یا اعطای role/grant از شماره، OTP یا دعوت را فعال نکردیم. مدل پیش‌فرض مطابق توضیح پذیرفته‌شده، ورود موبایل برای همه، onboarding متمایز است. M011 intent table و محدودسازی RPC افزوده شده بدون تغییر B05 reference تاریخی؛ مراحل بعد باید schema-map/contract parity را تکمیل کنند.
