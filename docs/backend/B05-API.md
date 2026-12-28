# B05 — قرارداد REST مشترک سه اپ

**نسخه طراحی 0.1.0، نه API فعال.** فایل [OpenAPI 3.1 JSON](contracts/openapi.json) قرارداد ماشین‌خوان (۱۳۵ operation، ۱۱۷ مسیر)، [نگاشت actionId](contracts/api-action-map.tsv) و [DDL](contracts/schema.sql) مکمل هم هستند. همه ۸۳ action B03 نگاشت شده‌اند؛ finance.cash.reopen عمداً بدون endpoint، export P1 قراردادی ولی غیرفعال و policy-gated تا تصویب سیاست واقعی بسته است. endpointها فقط نام‌گذاری عملیات نیستند: DTO صریح، role gates، path/query/header، response و error دارند. هدف B06 تبدیل schema و invariants به DTO/guards، use case، migration و client generator است.

## ۱. پروتکل

- Base /v1، UTF-8 JSON، HTTPS، access/refresh opaque و server-side. Native mobile token در secure storage؛ وب cookie HttpOnly Secure SameSite با CSRF token و origin verification روی همه mutationها و refresh؛ هیچ token در JSON وب. مسیرهای /auth/web/… جدا، /auth/… برای native؛ endpoint step-up با عامل مستقل و session binding (تا تصویب policy غیرفعال). OTP login rate limit و challenge expiry و reuse detection؛ کد نمونه فرانت backend credential نیست.
- GET /me/contexts فهرست context های معتبر فعلی از role/site/workspace/grant؛ X-Context-Id selector server-issued فقط برای درخواست scoped. اگر عضویت/grant revoke شود context دیگر اعتبار ندارد. کاربر multi-role صریح context را عوض می‌کند؛ header به تنهایی اجازه نمی‌دهد؛ context record بیمار با grant exact و site staff با membership scope. Login و account self context-free؛ private workspace bootstrap تنها professional اثبات‌شده در scope هویت، بدون توان ارتقای نقش کلینیکی.
- هر request body و response projection whitelist و additionalProperties=false. Unknown keys rejected (نه silent assign). کلید server-only actor, role, owner, global subjectId, balance, storageKey, canEdit, raw array/SQL filter از کلاینت پذیرفته نشود. Validation ساختاری کافی نیست: state, permission, scope, conditional fields و FKها داخل use case؛ role gates در OpenAPI فقط trace، B03 قانون اصلی.
- همه IDs UUID opaque؛ date میلادی YYYY-MM-DD، time HH:mm، instant ISO 8601 با offset، zone IANA؛ server date/offset/timezone/slot/ledger date را validate می‌کند. UI شمسی/فارسی و شنبه‌آغاز؛ API weekdays ISO. مبلغ رشته ده‌دهی در واحد پایه + currency، bigint bounds و round policy server؛ revision decimal string، If-Match مقدار quoted مثل "7"، first report "0". Timestamp از دستگاه برای actual arrival/report فقط در حدود سیاست قابل قبول.
- Query window bounded ۹۳ روز، cursor opaque signed bound به account/context/filter/policy revision+sort key، limit پیش‌فرض ۳۰ max ۱۰۰؛ nextCursor absent در آخر، stable keyset (startsAt/id یا createdAt/id)، reauthorize each page. Cursor یا count عمومی بین tenantها نه؛ تغییر scope → fresh cursor.
- موفقیت 200 پس از commit یا read authorized. برای mutation Idempotency-Key UUID، client قبل ارسال ذخیره؛ body+target+If-Match canonical semantic hash. same key/same payload replay result پس از re-auth، متفاوت 409. GET /operations/by-key/{clientKey}?commandKind=operationId و GET /operations/{operationId} فقط context/actor/action original؛ lookup lost response، نتیجه حداقلی و permission دوباره. فرمان‌های create series/reschedule/cancel batch کامل تا ۱۲ مورد، نه pagination writes. هیچ «موفقیت» offline یا timeout.
- برای mutable source If-Match اجباری به‌جز commandهای append یا idempotent که contract مشخص می‌کند؛ در scope series revision سری نیز لازم. Replay موفق قبل stale check بررسی، ولی reauth اول. Server response revision جدید؛ در stale 412 تنها currentRevision مجاز، → refresh، کاربر آگاهانه key جدید. 409 conflict slot/idempotency/state. 422 policy_required یا business validation، 429 rate limit با Retry-After، 503 temporary با retry bounded same key. 404 foreign or unknown resource (هم‌ارز؛ no existence oracle)، 403 برای action ممنوع روی زمینه قابل مشاهده، 401 unauthenticated. خطای sanitized code/correlationId و پیام قابل ترجمه، بدون SQL, PII, foreign ID.
- برای context-free auth verify/refresh، challenge consume/rotation خود atomic؛ refresh reuse revoke family و login مجدد. Raw file upload byte stream وابسته ticket کوتاه‌عمر و intent/expected length؛ یک محتوای ثابت و retry کنترل‌شده، no arbitrary overwrite. فایل rejected/pending دانلود ندارد. Cache-Control: no-store برای پاسخ حساس و auth؛ X-Correlation-Id server generated. Webhookهای provider بیرونی P0 نیستند.

## ۲. فهرست مسیرها بر اساس کاربرد

| گروه | مسیرهای اصلی | کلاینت |
|---|---|---|
| هویت/انتخاب context | /auth/challenges, /auth/web/…, /me, /me/contexts, /me/sessions | همه |
| سازمان | /workspaces, /sites, /memberships, /invitations, /practitioners, /services | T/M/R مجاز؛ P/G projection نام و محل خود |
| پرونده و دسترسی | /sites/{siteId}/records, /records/{recordId}, /access-grants, /cases, /identity-reviews | T/R/M مجاز؛ P/G record خود، F محدود lookup |
| تقویم | /agenda, /availability/preview, /shifts, /private-blocks, /appointments, /booking-requests | همه حسب action؛ P/G request نه direct reserve |
| درمان | /cases/{caseId}/goals, /notes, /exercises, /plans, /occurrences, /progress | T و published projection P/G؛ R/M/F deny |
| ارتباط | /conversations, /messages, /followups, /reminders, /attachments, /notifications | P/G/T؛ اداری محدود R/M |
| مالی | /price-quotes, /charges, /receipts, /cash-days | R/F/M با permission؛ P/G/T منع |
| عملیات | /audit, /operations/health, /sync, /operations/by-key | audit/ops محدود، sync projection own |

برای هر route، actionId، allowed role gate (✓، D، G، S، —) و شرط B03 در OpenAPI و TSV ثبت شده. برای readها شرط action و projection متفاوت است: NotePrivate vs NoteShared، CaseProjection published vs clinical؛ finance فقط ChargeView/ReceiptView/CashDayView؛ RecordView contact optional فقط actor مجاز. Admin صرفاً با role M clinical نمی‌خواند. فیلد optional به معنی مجوز همیشه نیست؛ query output allowlist per context، در B06 schema discriminated variants و negative DTO tests دقیق‌تر شوند. هیچ endpoint کلی CRUD/dynamic entity ID برای bypass مسیرهای action مجاز نیست.

## ۳. قرارداد command و نمونه

نمونه ساختگی رزرو یک بیمار، slot ۹ صبح تهران (صرف نمونه offset؛ server validate):

```http
POST /v1/appointments
Authorization: Bearer <native-session>
X-Context-Id: 10000000-0000-4000-8000-000000000001
Idempotency-Key: 10000000-0000-4000-8000-000000000002
Content-Type: application/json
```

```json
{
  "siteId": "10000000-0000-4000-8000-000000000003",
  "recordId": "10000000-0000-4000-8000-000000000004",
  "practitionerId": "10000000-0000-4000-8000-000000000005",
  "serviceId": "10000000-0000-4000-8000-000000000006",
  "slot": {
    "localDate": "2027-01-03",
    "localTime": "09:00",
    "timezone": "Asia/Tehran",
    "startsAt": "2027-01-03T05:30:00Z",
    "durationMinutes": 45
  },
  "recurrence": { "kind": "weekly", "count": 4 }
}
```

سرور مالکیت record/site، professional eligibility، policy و shift/travel/block، چهار occurrence و ظرفیت سراسری را validate می‌کند. اگر سیاست قیمت هنوز approved نیست، charge needs_policy برای clinic; مبلغ جعلی یا دریافت واقعی ممنوع. quoteId اختیاری فقط quotation validated برای همان price context. خروجی AppointmentBatch یا whole rollback؛ 409 generic:

```json
{
  "code": "slot_unavailable",
  "correlationId": "10000000-0000-4000-8000-000000000007",
  "message": "Requested time is unavailable"
}
```

درمانگر با مطب مستقل همان عملیات را با context B (مالک مطب)، پذیرش A صرفاً context A؛ هیچ اطلاعات بیمار B در خطای overlap A.

نمونه نتیجه first report:

```http
POST /v1/occurrences/10000000-0000-4000-8000-000000000008/outcomes
If-Match: "0"
Idempotency-Key: 10000000-0000-4000-8000-000000000009
```
```json
{"result":"assisted"}
```

داوطلب بیمار یا همراه از نشست/رابطه معتبر تعیین می‌شود، نه body. missing با نبود outcome؛ activityDate از occurrence. correction از outcome-amendments با reason و If-Match current. Clock/timezone plan authoritative؛ future rejected. Progress denominator مطابق B03.

نمونه ثبت دریافت (فقط پس از تصویب سیاست مالی و در محیط آزمایشی):

```json
{
  "businessDate": "2027-01-03",
  "amount": {"amountMinor":"200000","currencyCode":"IRR"},
  "method":"cash"
}
```

POST /charges/{chargeId}/payments با If-Match revision و idempotency key. Server site/day/currency را از charge و timezone بررسی، cash day open canonical را ایجاد/resolve می‌کند؛ روز قدیم یا بسته reject، اگر روز بدون گردش است گزارش empty (بستن روز خالی منوط سیاست D10). Refund allocation مثبت به original movements همان charge/currency، aggregate cap، reason؛ ledger refund signed negative. no payment provider. Policy-gated endpoints در production قبل تصویب reject، نه automatic default. قیمت/سیاست جدید تعهد قبلی را تغییر نمی‌دهد.

## ۴. قیود شرطی و عملیات غیر CRUD

- Record create/update: birthDate یا reportedAgeMonths+ageAsOf، نه هر دو؛ تماس اداری نه credential؛ no auto-link.
- Membership invite/grant: scope IDs قابل grant توسط grantor، accept verified receiver و atomic؛ care access verify فقط reviewer و policy evidence approved، P0 invite link not merge. Provision اولیه بدون استفاده از role client.
- BookingRequest new requires site/record/service/windows اجازه مرکز، برای reschedule/cancel requires appointmentId+baseRevision matching، تصمیم approve slot/provider valid؛ reject reason mandatory؛ pending unique، approval atomic.
- Arrival correction/no-show/status correction policy D04؛ exact state transitions B03؛ never raw state PATCH. Site/shift travel policy تغییر نیاز impact و transaction؛ در صورت عدم قرارداد مجاز از مسیر policy review.
- Draft items 1–100 هنگام publish، ۱ تا ۷ weekday بدون تکرار، dose validated و age instructions، max finite period/occurrence؛ publish/renew requires current plan revision؛ هیچ انتقال تاریخ گذشته. PlanPublished snapshot، draft endpoint صرفاً T.
- Attachment init parent موجود و authorized، برای پیام جدید intent conversation؛ بعد scan accepted assetIds در send همان conversation، atomic message+link. note/exercise/item/record links parent scope و content version exact. GET state فقط uploader/current scope؛ download link مجاز به effective parent و grant. ردیف attachment intent و فایل secrets بیرون DTO.
- Conversation.send حداقل یکی از متن یا accepted assets، recipient از participant authorized، not user-supplied recipient. mark read receipt own و followup مستقل. Notification generic، deep link current auth.
- ClinicalNote share exact source version + excerpt، دقیقاً یک patientGrantId یا teamAssignmentId مجاز. P/G access فقط NoteShared نه body اصلی. Export P1 disabled; audit محدود.
- Scope all/later سری تنها eligible future occurrences؛ server locks parent revision، no partial. Travel policy mixed online فرض B03 و max two buffers؛ سیاست جزئی برای production تایید شود.
- /auth/refresh rotation و /auth/web/refresh CSRF: token refresh raw تنها native secure storage، web cookie HttpOnly و refresh without body، no exposure. Step-up مستقل یک سیاست release gate است.
- bounded opaque cursor و sync refresh not CDC. P0 refresh active screen ۱۰–۳۰ ثانیه پیشنهاد، foreground + jitter/backoff، no background polling. Cache و queued drafts scoped؛ revoked context حذف local cache و منع replay.

## ۵. انطباق با فرانت و برنامه B07

| کد بررسی‌شده | اختلاف و adapter آینده |
|---|---|
| packages/types/index.ts و packages/services/src/store.ts | مدل Patient شامل privateNote و clinicId، DB mock تک‌کلیاینت است؛ split RecordView/Care projection و Workspace/Site context؛ adapter types جدا از persistence؛ fixture mode حفظ تا B07 |
| packages/services/src/calendar.ts و apps/clinic/src/Booking.js, Calendar.js, Visits.js, clinic.js | local conflict + series و status فارسی/ set/in/done/cancel/absent؛ تبدیل set→scheduled/confirmed, in→arrival (نه clinical start)، done→completed، cancel→canceled؛ preview/command سرور و conflict UI به جای local truth؛ scope one/later/all and revision |
| apps/clinic/src/Cash.js, clinic.js, sample.json | مبلغ نمایشی و پرداخت local؛ contract bigint strings/currency, quote, charge, receipt, cash closure؛ no offline receipt؛ branch/day scoped server totals |
| apps/patient-mobile/src/{Home,Schedule,Training,Account}.tsx و apps/patient/src/{schedule,training,messages}.tsx | تمرین/timer local باقی؛ occurrence ID و immutable plan version و outcome event، report first/amend با actor reauth؛ درخواست نوبت فقط /booking-requests؛ پیام/پیوست و notification |
| apps/therapist-mobile/src/{App,Forms,Progress}.tsx و apps/therapist/src/screens | مطب مستقل context و site assignment، پرونده admin/clinical جدا؛ plan draft→publish; assessment مستقل؛ progress from server، task review جدا از message read |
| packages/services/src/{patients,plans,followups}.ts | normalize search and adapter legacy outcome 0..5 → enum با missing derived؛ weekday 0..6 UI → ISO; local file/base64 → private upload/scan/authorized stream؛ pagination و cache invalidate |
| apps/{patient-mobile,therapist-mobile}/android/.../LocalRecords.java | storage demo به جای real health cache؛ wrapper secure session storage, logout/account switch purge، queued draft محدود پس از تصویب D14؛ بدون انتقال اطلاعات موجود واقعی/fixture به server |

B06 ایجاد packages/api-contracts و packages/api-client از OpenAPI، generator نسخه pin شده و contract diff CI؛ B07 adapter تدریجی feature flags و regressions هر اپ. Expo clinic standalone npm باقی؛ web cookie adapter و native bearer adapter متفاوت ولی DTO مشترک. UI طراحی فعلی بدون تغییر در B05.

مرجع رسمی [OpenAPI Specification 3.1.0](https://spec.openapis.org/oas/v3.1.0.html). فایل machine-readable پیش‌نویس است، نه سند اجرای واقعی. full OpenAPI lint، generated TS و integration در B06؛ اعتبارسنجی محلی B05 در گزارش QA ثبت می‌شود.
