# B06-07 — قرارداد اجرایی و کلاینت مشترک (۲۹ دسامبر ۲۰۲۶)

**وضعیت:** مالک بعد از B06-06b دستور «انجام بده» داد. مرحله با داده مصنوعی تکمیل شد؛ B07 هنوز شروع نشده است. مبنا: main@d3baf7d (پس از Push دو commit FIN/OPS). بدون migration جدید، بدون تغییر UI یا دسترسی تولید.

## ۱. مرجع جاری قرارداد

| مسیر | کاربرد |
|---|---|
| [contracts/openapi.synthetic.json](contracts/openapi.synthetic.json) | OpenAPI 3.1، همه ۱۵۰ operation دامنه واقعاً ثبت‌شده در IamController زیر /v1؛ health/live و health/ready probe زیرساخت و خارج از /v1 هستند. |
| [contracts/runtime-parity.json](contracts/runtime-parity.json) | نگاشت method/path و operationId به B05؛ ۱۲۲ متناظر، ۲۸ عملیات جدید، ۱۳ مسیر B05 بدون تطابق مستقیم (۲ جایگزین و ۱۱ غیرفعال). |
| [contracts/openapi.json](contracts/openapi.json) | طرح تاریخی B05، بدون تغییر؛ مرجع اهداف محصول، **نه** مبنای ایجاد client برای route غیرفعال. |
| [packages/api-contracts](../../packages/api-contracts/) | generator ثابت، schema allowlist صریح response، TS types تولید OpenAPI، metadata تولیدشده و validator قابل استفاده در RN/Web بدون eval یا dependency Node. |
| [packages/api-client](../../packages/api-client/) | AramaClient، درخواست/پاسخ typed برای همه ۱۵۰ operation، native bearer یا cookie same-origin web، تست runtime و compile-time منفی. |

Generator با TypeScript AST، decoratorهای controller، فراخوانی body/recordBody و mutation، نوع‌های Field و headerهای الزامی را reconcile می‌کند؛ queryهای اختصاصی explicit map و responseها schema دقیق review شده از projectionهای SQL و HTTP fixture هستند. تغییر route ناشناخته یا schema بدون mapping build/generate را fail می‌کند. قرارداد و metadata deterministic و TypeScript با openapi-typescript 7.10.1 تولید می‌شوند؛ Redocly CLI 2.99.0 (نسخه pin، structural/reference/operation/path/security lint). اجرای CI دارای drift check است. این تصمیم جایگزین روش پیشنهادی ساخت خودکار Swagger از decorator DTO در T05/T12 است؛ نه تغییر REST یا مجوز.

### اختلاف‌های مهم B05/اجرا

- /appointments در پاسخ batch `items` دارد؛ agenda بیمار فاقد patientDisplayName است، کارکنان مجاز آن را می‌بینند. Arrival جدا؛ سری revision مستقل؛ preview فقط advisory.
- همه revisionها رشته decimal مثبت هستند؛ If-Match در transport نقل‌قول می‌گیرد؛ مبلغ minor string است، نه number و نه تومان فرضی. cursor فعلی UUID است.
- OTP فقط fixture و ۶ رقم، native token pair؛ web verification/refresh فقط expiry و csrfToken، نه refresh/access token؛ /auth/web/csrf و logout مسیرهای اضافی.
- NoteClinical با kind=clinical و body/revisionId و NoteShared با kind=shared و فقط excerpt/version جدا هستند. Record و portal case مطابق مجوز فعلی، هیچ note یا تماس رمزنگاری‌شدهٔ خام در DTO نیست.
- Attachment content binary bounded 8192 bytes در هر دو جهت (فقط fixture)، download path از شناسه link، نه URL خارجی یا raw attachment ID. Reminder می‌تواند مستقل یا دارای حداکثر یک منبع جاری باشد.
- /operations/by-key علاوه بر key به commandKind داخلی نیاز دارد؛ metadata `x-command-kind` برای mapping؛ **این endpoint هنوز فقط allowlist M021 را می‌پذیرد**. حتی key درست، در context لغوشده یا result غیرمجاز 404 است. /sync full bounded re-fetch است نه CDC.
- مسیرهای جایگزین: POST /shifts/{id}/impact (به‌جای site shift-preview)، PATCH /me/private-blocks/{id} (به‌جای /private-blocks/{id}).
- هنوز routeهای archive/preview، arrival-correction، no-show، terminal status-correction، export/download، audit read، support-cases و step-up (۱۱ عملیات) expose نشده‌اند. برای آنها UI یا تابع client fake ایجاد نشده؛ policy/payload/gate باید جدا تصویب و اجرا شود. template/copy، approval exercise عمومی، واقعی‌سازی provider/scan/storage و recovery تمام commandها بازند.

## ۲. استفاده و رفتار

از ریشه با Node 24 و pnpm pin شده:

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm api:generate    # فقط بعد از تغییر قرارداد/controller
corepack pnpm api:check       # generation diff + lint + build + compile-time negative cases
corepack pnpm api:test        # build + client unit tests
corepack pnpm backend:test    # build packages + backend; URLs دیتابیس disposable طبق README backend
```

```ts
import { AramaClient } from '@arama/api-client'
const api = new AramaClient({
  kind: 'native',
  origin: 'http://127.0.0.1:3100',
  allowInsecureLocal: true,
  getAccessToken: () => currentSyntheticAccessToken,
})
const session = await api.call('me', {})
const contexts = await api.call('contexts', {})
const result = await api.call('records', {
  id: siteId, contextId, query: { limit: 30, q: 'مراجع ساختگی' },
})
```

نمونه بالا صرفاً پس از OTP fixture و انتخاب context از سرور. روی موبایل emulator Android می‌تواند فقط در توسعه synthetic با 10.0.2.2 کار کند؛ TLS در محیط واقعی لازم است؛ سرور فعلاً bind loopback دارد. Web transport `new AramaClient({kind:'web',getCsrfToken:()=>csrfInMemory})` با URL نسبی /v1 و credentials=same-origin، بدون bearer یا خواندن cookie. Origin و fetch metadata واقعی از مرورگر؛ bootstrap توسط webCsrf و verification/refresh مطابق B06-03c. UI باید token storage امن native، revocation، logout و context switch/purge را B07 پیاده کند؛ client هیچ token یا health cache را persist نمی‌کند.

هر command دارای key/revision لازم را صریحاً از caller می‌گیرد؛ بدون retry خودکار، rotation خودکار، redirect یا تولید key جدید. در خطای transport/5xx/invalid response پس از mutation، outcomeUnknown را true می‌دهد؛ caller نباید رزرو/رسید دوباره بسازد. همان key و intent، scope/current authorization و recovery allowlist بررسی شود؛ برای موارد unsupported read/refetch مجاز و روند review، نه replay با key تازه. ApiError فقط code allowlist/status/correlation/retry-after و outcomeUnknown، بدون متن خام پاسخ. Context ID صریح؛ نقش از payload تعیین نمی‌شود. Query/body/path و response schema strict در runtime کلاینت؛ server همچنان validatorهای controller، SQL guard/RLS و projectionهای خود را اجرا می‌کند. روی سرور global response filter post-commit اضافه نشده (تا خطای تشخیص shape بعد از commit به شکل شکست قطعی command جا نیفتد). تست HTTP schema درخواست/پاسخ را روی هر ۱۵۰ operation با نمونه موفق، و error envelope در سناریوهای موجود بررسی می‌کند. این پوشش ۱۵۰ operation به معنای اثبات همه ترکیب‌های داده/نقش نیست.

## ۳. اتصال B07 — بعد از تایید مالک

| اپ | اولویت adapter و API |
|---|---|
| بیمار/همراه موبایل و وب | OTP synthetic + context P/G مجاز؛ agenda و bookingRequest؛ planPublished/occurrences/progress/outcome report/amend، message/notification/attachment. بیمار فقط درخواست، نه مستقیم reservation. |
| کاردرمانگر موبایل و وب | OTP/clinic membership یا privatePractice؛ انتخاب context جدا و پرونده مستقل، catalog/shift/agenda، goal/exercise/plan draft/publish، note/share، outcome/progress/followup/message. |
| کلینیک Expo | OTP و onboarding fixture گردش جدا؛ context R/M مجاز، site/record، appointment/request/arrival، tariff/quote/charge/receipt/refund/correction/cash close. **هیچ clinical note یا داده مطب مستقل.** |

B07-01: shared session/context و secure storage adapter/feature flag، fixture/demo صریح جدا از runtime، contract mock-independent. حفظ طراحی و regression، ابتدا vertical slice IAM هر نقش. سپس B07-02 تقویم/بیمار/درمان، B07-03 COM/FIN/OPS و آزمون سناریوی هر سه اپ. Expo npm مستقل بماند؛ هنگام B07 بسته‌ها را با سازوکار محلی قابل‌بیلد/Metro بررسی کنید، نه صرفاً workspace:* در package.json کلینیک. هیچ داده قدیمی واقعی از localStorage/SharedPreferences به بک‌اند منتقل نشود. Browser E2E cookie gate محلی بسته شد؛ دستگاه واقعی و Metro/web integration گیت B07 است.

## ۴. شواهد واقعی

- Node 24.24.0، pnpm 10.32.1، PostgreSQL 17.12 disposable local؛ migrationهای 001–021 fresh/upgrade و ۸۸ FORCE RLS طبق suite. ۷۰ تست **۷۰ پاس، ۰ fail، ۰ skip** با Chromium 158.0.8127.0 (باینری موقت از بسته npm @sparticuz/chromium 158.0.1؛ دانلود مستقیم Playwright CDN در محیط محدود بود؛ این dependency به ریپو اضافه نشد). Browser E2E HTTPS: cookie HttpOnly/Secure/SameSite و reload/CSRF. HTTPS integration همچنین rotation/replay/logout.
- تمام ۱۵۰ مسیر ثبت‌شده با حداقل یک request/response موفق strict schema آزمون شدند؛ route registration check، error envelope، race/replay/rollback/cross-scope tests قبلی برقرار. افزوده: typed transport درمانگر مستقل/OTP روی real loopback HTTP، patient/clinic agenda projections، read onboarding/shift، goal state، attachment state، reminder revision. توکن/داده فقط fixture، DB دورریختنی.
- ۷ unit test کلاینت: ۷ پاس، ۰ fail؛ compile-time negative cases (context/key/revision/money/unknown operation/clinical note) TypeScript پاس؛ `api:check` (drift، Redocly structural، generated types، typecheck) پاس. تاریخی B05 Redocly lint پاس با دو warning unused components؛ `validate_b05.py` PASS 79/72/117/135/172/83/55/581 و 9 example. تست قدیمی static به تنهایی runtime را اثبات نمی‌کند.
- CI جدید هنگام تغییر contract/client/back-end، frozen lockfile، codegen drift، lint، types/client tests و PG+browser suite اجرا می‌کند. اجرای CI روی GitHub باید پس از push بررسی شود؛ local evidence جای محیط release نیست.
- frontendها و lockfile npm کلینیک بدون تغییر؛ no real provider/data/deploy. گیت‌های D03/D04/D07/D08–D15، بار/restore، سیاست retention و امنیت مستقل، real SMS/push، مالی تولید و audit/support باز. B06-07 تحویل synthetic است نه اعلان آمادگی تولید.

