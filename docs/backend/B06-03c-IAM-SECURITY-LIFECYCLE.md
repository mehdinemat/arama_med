# B06-03c — امنیت تماس، نشست وب و لغو رابطه کاری

**وضعیت ۲۸ دسامبر ۲۰۲۶: بخش اجرایی سمت سرور، محلی و فقط synthetic، تکمیل و آزمون شده؛ انتشار واقعی و browser E2E هنوز گیت دارند.** مبنا B06-03b در commit `03f4b19`؛ مالک ادامه این مرحله را تایید کرد. تصمیم محصول B02/D03 تغییری نکرده است؛ شماره واقعی، مدرک واقعی، داده شخصی و provider تولید همچنان ممنوع. فرانت سه اپ و دو وب تغییر نکرده است.

## ۱. رمزنگاری تماس پرونده

- [contact.ts](../../services/backend/src/modules/iam/contact.ts): AES-256-GCM، nonce تصادفی ۱۲ بایت، authentication tag ۱۶ بایت، envelope باینری `ARCT|1|kidLength|kid|nonce|tag|ciphertext`. AAD شامل نسخه و UUID یکتای record و key ID است؛ انتقال ciphertext به پرونده دیگر یا تغییر بایت رد می‌شود. کلید مستقل از pepper احراز هویت در اپ؛ نه SQL، نه Git، نه audit و نه client.
- `ARAMA_CONTACT_KEYS` keyring JSON از ۱ تا ۸ کلید ۳۲ بایتی hex، `ARAMA_CONTACT_ACTIVE_KEY` نسخه فعال نوشتن؛ keyring قدیم برای خواندن باید باقی بماند. در نبود تنظیم کامل، write تماس 422؛ key ناموجود/خراب یا tag نامعتبر در detail با 503 عمومی رد می‌شود؛ سرور بدون keyring contact را از projection حذف می‌کند. کلیدهای تکراری یا برابر pepper پذیرفته نمی‌شوند.
- ورودی `contact` در create/patch فعلاً فقط شناسه ساختگی `fixture-...` است. شماره واقعی، شماره موبایل login و فرایند verified contact/تغییر credential هنوز غیرفعال‌اند. داده تماس اداری را به حساب/هویت یا lookup سراسری تبدیل نمی‌کنیم؛ `contact_point` login پیشین همچنان fixture است.
- در create/patch همراه contact، app envelope می‌سازد و RPC آن را اتمیک با record/claim ثبت می‌کند؛ UUID تولیدی HMAC جدا از auth، retry همان idempotency key ثابت؛ fingerprint دامنه‌دار محرمانه در digest claim (نه plaintext/ciphertext تصادفی) باعث replay بدون نوشتن دوباره و تغییر payload → 409 می‌شود. UUID record و revision در پاسخ محدود هستند.
- detail و پاسخ mutation صریح contact فقط T/R/M دارای `patient.identity.read` روی همان record/site؛ P/G، directory/list، جستجو و payload حساس audit تماس را دریافت نمی‌کنند. DTO عمومی هیچ ciphertext ندارد. ویرایش اداری بدون contact، پاک کردن contact نیست. تغییر کلید با read قدیم/write جدید آزمون شد؛ bulk re-encryption، حذف/retention، recovery کلید، KMS و verify تماس واقعی هنوز گیت تولیدند.
- M014 constraint envelope v1 را بر داده موجود نیز validate می‌کند؛ legacy ناشناخته‌ای که شکل envelope را ندارد migration را متوقف می‌کند، نه اینکه بدون اجازه تبدیل/حذف شود. constraint شکل است، نه اثبات صحت رمز؛ tag فقط نزد app بررسی می‌شود.

## ۲. ورود امن وب (همان هویت و نشست، transport مستقل)

| مسیر /v1 | توضیح |
|---|---|
| POST /auth/challenges | درخواست OTP مشترکِ fixture، بدون افشای کد |
| POST /auth/web/challenges/:id/verify | TLS + Origin دقیق + نبود credential مخلوط؛ HttpOnly cookies و JSON فقط expiresAt/csrfToken |
| POST /auth/web/refresh | بدون body/token JSON، refresh cookie + CSRF + Origin؛ rotation اتمیک، reuse → revoke family |
| GET /auth/web/csrf | بازیابی CSRF پس از reload حتی بدون access معتبر؛ same-origin Fetch Metadata و X-Arama-CSRF-Request:1؛ بدون CORS و auth secret در JSON |
| POST /auth/web/logout | Origin + CSRF + refresh cookie؛ revoke نشست سمت DB و حذف دو cookie |

- Opt-in با `ARAMA_WEB_ORIGIN` یک origin دقیق HTTPS loopback، `ARAMA_WEB_TLS_KEY_FILE` و `ARAMA_WEB_TLS_CERT_FILE` فایل محلی خارج Git. Fastify واقعاً TLS دارد؛ trust proxy خاموش، headerهای forwarded برای اعتماد استفاده نمی‌شوند. Host دقیق با origin تنظیمی + protocol HTTPS ضروری. در محیط عادی web features fail-closed؛ بدون broad CORS.
- `__Host-arama-access` و `__Host-arama-refresh`: HttpOnly، Secure، SameSite=Strict، Path=/ و بدون Domain. عمر access حداکثر ۱۵ دقیقه، refresh مطابق deadline ثابت ۳۰ روزه خانواده در DB؛ refresh عمر خانواده را تمدید نمی‌کند. web digest domain جدا از native؛ توکن web در bearer/native refresh کار نمی‌کند. duplicate cookie و ارسال همزمان bearer/cookie رد می‌شوند. Protected cookie mutation نیاز Origin دقیق و CSRF constant-time وابسته به refresh همان نشست؛ pair DB access/refresh را تطبیق می‌دهد.
- CSRF token تنها داده کنترلی قابل دسترس JS است؛ access/refresh در JSON web نمی‌آیند. Initial verify از Origin و نداشتن cookie قدیم استفاده می‌کند. Native verify/refresh با Origin یا cookie web رد می‌شوند (native app بدون Origin، مطابق B05). On stale refresh، bootstrap CSRF با 401 و حذف cookie امکان ورود جدید را فراهم می‌کند.
- API B05 برای web verify و refresh حفظ شد؛ csrf/logout extensions اجرایی (نه ثبت‌نام/SSO عمومی). هم‌مبدأ بودن frontend/backend در B07 نیاز طراحی/آزمون است؛ reverse-proxy TLS termination و production host عمداً فعال نشده‌اند.
- تست با **HTTPS واقعی و CA گواهی موقت همان آزمون** انجام شده است؛ اثبات رفتار مرورگر واقعی از آن نتیجه نمی‌شود. آزمون اختیاری Chromium آماده است ولی در این محیط executable قابل اجرا موجود نبود، skip؛ قبل از اتصال وب در B07 اجرا شود. MFA step-up، account recovery، انتشار SSL/KMS واقعی، assessment abuse و pen-test باز هستند.

## ۳. چرخه دسترسی

| مسیر افزوده /v1 | گیت |
|---|---|
| GET /onboarding/requests | O پیش‌ساخته، context معتبر، pending queue با id/kind/name/state و pagination؛ بدون contact/credential |
| GET /records/:id/identity-reviews | reviewer مستقل با هر دو action در یک site مجاز؛ id/invitationId/state/time؛ بدون account/evidence/token |
| POST /memberships/:id/revoke | فقط M کلینیک با context و scope/action global فعال؛ T/R همان کلینیک، نه خود/مالک/مدیر/مالی؛ key+If-Match |
| POST /invitations/:id/revoke | دعوت pending، صادرکننده همان context با اختیار جاری scope؛ key؛ تاریخچه محفوظ |

- M014 [migration](../../services/backend/migrations/014_iam_security.sql) entrypoint tenant را به `b603d_tenant` منتقل و EXECUTE مستقیم M011–M013 tenant RPC را revoke می‌کند؛ helperهای قدیم فقط برای NOLOGIN owner داخلی. `b603d_web` فقط identity runtime؛ session hash و authz دوباره در DB. **۸۳ جدول FORCE RLS (بدون جدول تازه)، ۱۴ migration**؛ M001–M013 بدون تغییر، marker B06-03c برای readiness IAM.
- لغو کل membership در یک transaction: state/revision، context، scope، permission، care team، revision پرونده‌های درمانی متأثر، service provider eligibility و دعوت pending صادره همان عضویت revoke؛ session حساب کلی دست‌نخورده می‌ماند. مطب شخصی و سایر workspaceها باقی می‌مانند. بازگشت R/T با دعوت تازه و membership/context تازه؛ assignment قبلی هرگز زنده نمی‌شود. Scope manager شعبه برای لغو کل عضویت کافی نیست. Concurrent replay با همان key یک نتیجه؛ stale revision 412؛ self escalation denied.
- reason codeهای ثابت local: membership `relationship_ended|access_withdrawn|security_concern|other` و invitation `issuer_cancelled|recipient_error|duplicate|other`. audit actor, context, workspace, resource, safe_reason_code، correlation با همان transaction. علت آزاد و sensitive proof ثبت نمی‌شود. این taxonomy اجرایی local است و برای تولید نیاز تصویب دارد.
- Review/verify اکنون علاوه بر D03 fixture مستقل، صلاحیت جاری issuer و reviewer را recheck می‌کند. لغو عضویت issuer قبل از review/grant، درخواست تازه را fail-closed می‌کند؛ grant بیمار که **قبلاً مستقل تایید شده** صرفاً به‌خاطر خروج یک کارمند لغو نمی‌شود؛ لغو آن فرآیند مستقل صاحب رابطه/authority است. evidence واقعی، اختلاف سرپرستی، سیاست minors و اثبات consent همچنان باز/blocked.
- B03 اجازه T/R آغاز دعوت بیمار را می‌دهد؛ در M014 `patient.access.invite` به allowlist تفویض صریح سایت اضافه شده، فقط اگر M خودش همان اختیار را دارد. نه verify یا grant authority، نه خودتاییدی. مسیرهای manager/F invite، suspend/recover کامل حساب، collaborator مطب و P1 هنوز بسته‌اند. revoke membership وقت موجود را خودکار حذف/جابجا نمی‌کند؛ impact روی نوبت آینده/انتقال staff و تاریخچه در B06-04.
- هشت route جدید (دو از B05، شش extension مستند؛ مجموع ۴۷ route ثبت‌شده، نه ۴۷ قابلیت آزاد/تولیدی). OpenAPI کامل/typed client و schema mapping به B06-07؛ extensionهای داخلی بالا قبل از integration قرارداد نهایی می‌گیرند.

## ۴. شواهد واقعی آزمون

- Node.js 24.24 و pnpm pin شده؛ PostgreSQL 17.9 واقعی disposable، Node HTTPS با CA گواهی موقت (بدون اعتماد به remote/TLS production)، fixture ساختگی و OTP در adapter تست. `pnpm backend:typecheck` PASS؛ `pnpm backend:test` با URLهای آزمایش: **۵۵ پاس، صفر fail، یک skip (Chromium اختیاری)** از ۵۶ آزمون و subtest. ۵۰ regression B06-03b حفظ شدند؛ queue/rejection و negative scope به تست‌های قبلی اضافه شده‌اند.
- M001–M010 و M011→M013 با fixture مالک مطب قبلی، M013→M014 upgrade و constraint validated و no-op؛ ۸۳ RLS؛ CLI M001–M014 از صفر + no-op و probe/worker 1/1. `validate_b05.py` PASS ایستا (۱۳۵ عملیات قرارداد مرجع، ۹ مثال DTO)، نه parity کامل.
- [zz-iam.test.mjs](../../services/backend/tests/zz-iam.test.mjs) آزمون‌های real DB: keyring invalid/reuse، encryption/no plaintext، HMAC idempotency، nonce/tag tamper و AAD رکورد دیگر، key rotation/read-old-write-new، missing key fail-closed، no contact in P/G/list/cross-workspace، raw RPC deny؛ cancel invite، negative same-workspace branch M/owner/self، reason-code audit، parallel revoke replay، scope/provider/team propagation، private independence و re-invite و stale issuer; reviewer queue/approve/reject و عدم اعطای grant بعد از reject.
- HTTPS: cookie flags، عدم token JSON، native/web domain separation، duplicate/mixed cookies، Origin و CSRF مثبت/منفی، expired access + CSRF bootstrap/refresh، refresh replay family revoke، logout clearing و native session unaffected. Browser optional `ARAMA_TEST_BROWSER_BINARY=/path/to/chromium` را در محیط دارای executable واقعی با همان harness اجرا کنید؛ test browser self-signed فقط context آزمایشی، نه گواهی production. در محیط تحویل، wrapper `chromium` بدون binary واقعی بود؛ آزمون browser skip شد.
- CI Docker/GitHub Actions، actual browser UI E2E، real provider، load/pen-test، MFA/recovery، همه معیارهای AT و disaster recovery اجرا نشده‌اند.

| trace | شواهد این مرحله | باقی |
|---|---|---|
| AT-01 | secure web TLS/cookie، origin/CSRF، expiration/rotation/logout | browser E2E، abuse، recovery، policy step-up |
| AT-02 | membership revoke all scopes، atomic/retry، workspace isolation، new context | سایر lifecycle مدیریت M/F/تعلیق و اثر schedule |
| AT-03/04 | queue, reject, issuer revoke, no auto proof/merge, independent grant | D03 واقعی و proof/consent policy |
| AT-05/06 | AES-GCM scope/AAD/rotation/tamper، محدودیت contact/records | نگهداری/حذف و KMS واقعی |
| D06/SCH | provider eligibility revoke + case revision | scheduling impact/locks/race با appointment و occupancy |

## ۵. کار بعدی — B06-04 (پس از تایید مالک)

این تحویل server-side local IAM را برای شروع scheduling در محیط 100% synthetic آماده می‌کند. آزمون مرورگر در B07 پیش از اتصال/انتشار وب، سیاست‌های حقیقی D03 و امنیت production در گیت‌های مستقل باید بسته شوند. به B06-04 بروید: ظرفیت درمانگر در تمام workspaceها (masked busy)، guard/occupancy، service eligibility و shift/exception/travel، reserve/cancel/change-request/series، attendance/encounter، race دو اتصال و atomic rollback. آثار revoke membership/provider، service duration/activation و نوبت‌های باز را در همین مرحله بررسی کنید. قبل از تغییر کلاینت یا انتشار، گیت‌های اعلام‌شده همچنان پابرجا.
