# B06-03b — فعال‌سازی کنترل‌شده، رابطه مجاز و کاتالوگ خدمت

**وضعیت ۲۸ دسامبر ۲۰۲۶: گردش‌های synthetic این زیرمرحله اجرایی‌اند؛ IAM کامل یا آماده تولید نیست.** مبنا: B06-03a در `9430227` و تایید مالک برای ادامه. این سند وضعیت فعلی را بر گزارش تاریخی B06-03a مقدم می‌کند. تمام داده‌ها و approvalهای نمونه ساختگی‌اند؛ سیاست واقعی D03، ثبت‌نام عمومی، پیاده‌سازی تماس رمزنگاری‌شده و web cookie/CSRF هنوز فعال نیستند.

> گزارش تاریخی B06-03b؛ ادامه و وضعیت فعلی در [B06-03c](B06-03c-IAM-SECURITY-LIFECYCLE.md).

## ۱. مسیر هر شخصیت

| شخصیت | جریان عملیاتی در محیط آزمایش | شرط فعال‌شدن |
|---|---|---|
| مالک/مدیر کلینیک | OTP حساب fixture از قبل provisioned → درخواست فعال‌سازی کلینیک → عمل مستقل O → workspace+شعبه اولیه+عضویت و context مدیر | approval fixture دقیق برای درخواست، حساب و reviewer؛ OTP یا درخواست به تنهایی هیچ عضویتی نمی‌سازد |
| کاردرمانگر | OTP fixture → درخواست صلاحیت → approval مستقل O → پروفایل occupational_therapy verified → ساخت مطب شخصی یا پذیرش دعوت کلینیک | context مطب و کلینیک کاملاً مستقل؛ تایید صلاحیت به تنهایی هیچ پرونده کلینیکی نمی‌دهد |
| پذیرش | OTP حساب fixture → دعوت M دارای اختیار در سایت‌های مشخص → قبول recipient-bound | فقط نقش R و allowlist اداری؛ بدون ارتقا به M/F یا clinical |
| بیمار/همراه | ایجاد record جدا در سایت → دعوت → OTP حساب fixture و قبول → review pending → تصمیم reviewer مستقل → grant جدا | approval fixture خاص review/recipient/reviewer، scope دقیق record و فقط patient.identity.read؛ لغو بلافاصله موثر در بررسی مجدد |

O حساب/selector مستقل pre-provisioned است، در اپ‌های عمومی نشان داده نمی‌شود؛ API هیچ راهی برای تولید O، credential، synthetic approval یا سند واقعی ندارد. در تست، مالک DB ساختگی درخواست و review ID را از query fixture می‌یابد. هنوز inbox/صف واقعی برای O/reviewer یا ابزار عملیاتی provisioning خارج از test وجود ندارد. این گردش، ثبت‌نام آزاد کاربران جدید با شماره واقعی نیست.

## ۲. تغییرات دیتابیس

- [M012](../../services/backend/migrations/012_iam_review_team.sql): `onboarding_request`, `synthetic_approval`؛ evidence فقط توسط نقش migration fixture نوشته می‌شود. `invitation_intent` role/site binding، `identity_link_review.grant_id`، `care_team_assignment.synthetic_approval_id` به schema افزوده شده. reviewer و evidence و نتیجه در DB باقی می‌مانند. روی approval fixture share lock و زمان اعتبار بررسی می‌شود؛ استفاده دوباره از evidence تیم پس از revoke با 409 رد می‌شود.
- [M013](../../services/backend/migrations/013_catalog.sql): `site_service` با FKهای ترکیبی workspace/site/service؛ اتصال service provider به عضویت و profile verified در همان شعبه؛ backfill capability پایه کاتالوگ فقط برای صاحب مطب مستقل موجود. **۸۳ جدول دامنه FORCE RLS، ۱۳ migration**. M001–M011 digestها بدون تغییر.
- RPCهای تفکیک‌شده `b603b_identity`, `b603b_tenant`, `b603c_identity`, `b603c_catalog` با SECURITY DEFINER، owner NOLOGIN، search_path ثابت و revoke عمومی؛ runtime فقط execute مسیر نقش خودش، نه select/insert approval یا جدول خام. readiness IAM به marker M013 وابسته است. Role های فعلی immutable و recheck در هر درخواست؛ هیچ caller به صرف داشتن context id دارای authority نیست.
- mutation با key، digest و lock؛ optimistic revision در profile/service/team/revoke؛ replay برای همان claim تا وضعیت مجاز جاری، دعوت مصرف شده مجدداً 404 می‌دهد. audit موفقیت با actor/workspace/resource/correlation و verb تصمیم، نه داده اثبات/توکن/متن دلیل. `reason` در request digest مؤثر است ولی متن دلیل ثبت نمی‌شود؛ reason taxonomy و provenance کامل (به ویژه deny، بازبینی و تغییرات) هنوز کار امنیت/عملیات است.
- Safety gate: M فقط مدیریت اداری team را دارد؛ دسترسی case نیاز T active+verified، action و assignment دقیق case است. اتصال service provider هیچ care assignment ایجاد نمی‌کند. revoke team اجازه دسترسی record/case مرتبط را از رابطه لغو شده می‌گیرد؛ state case فعال را خودکار pending/closed نمی‌کند (تعهدات نوبت هنوز پیاده نشده).

## ۳. قرارداد اجرایی افزوده و حدود آن

تمام mutationها `Idempotency-Key` UUID دارند؛ scoped routes `X-Context-Id` server-issued، همه bearer session معتبر؛ `If-Match: "1"` برای revisioned mutation. پاسخ‌ها DTO محدودند. ۱۲ route جدید نسبت به ۲۷ route B06-03a (۳ مسیر داخلی onboarding خارج B05 و ۹ از B05) ثبت شده‌اند؛ ۳ مسیر قبلی قبول دعوت/verify/revoke توسعه یافته‌اند.

| Method /v1 | ورودی اصلی | نتیجه/گیت |
|---|---|---|
| POST /onboarding/requests | kind clinic/therapist, name, timezone | pending برای حساب verified fixture |
| GET /onboarding/requests/:id | مالک درخواست | id, kind, state, resultId اگر approved |
| POST /onboarding/requests/:id/decide | decision approve/reject, evidenceRef UUID, reason | O مستقل + fixture approval exact؛ اتمیک |
| POST /workspaces/:id/invitations | recipient fixture, role T/R, siteIds, actionIds | دعوت یک‌روزه؛ M scoped؛ delegation زیرمجموعه permission، T clinical capability محدود + profile self؛ نه مدیر |
| POST /invitations/:id/accept | token | recipient credential match، issuer و site/action دوباره بررسی؛ T نیاز verified؛ عضویت چندسایتی به contextهای محدود تبدیل |
| POST /identity-reviews/:id/decide | decision, evidenceRef UUID, reason | review دقیق؛ reviewer نه issuer و نه acceptor؛ دو permission در یک site؛ Ack |
| POST /records/:id/access-grants | invitationId, reviewId, actionIds | همان reviewer و approval معتبر؛ grant record-specific؛ self تنها subject verified با person موجود یکسان، نه merge |
| POST /access-grants/:id/revoke | reason + revision | reviewer سازنده grant با revoke action و فقط scope همان record یا G خودش؛ revoke فوری |
| POST /cases/:id/team | membershipId, practitionerId, actions, enabled, reason + revision | M در record site مشترک، T verified active، synthetic approval دقیق؛ فقط clinical.read؛ Ack |
| GET /practitioners/:id | context | DTO حرفه‌ای مرتبط با workspace/site مشترک، بدون contact |
| PATCH /practitioners/:id | profession ثابت, specialties + revision | T verified پروفایل خود؛ تغییر حرفه 422 |
| GET /sites/:id/services | cursor/limit | لیست service فعال همان site |
| POST /sites/:id/services | name, category, modality, durationsMinutes | M یا T صاحب مطب؛ ظرفیت ۱، فقط 30/45/60/90؛ site FK |
| PATCH /services/:id | name + revision | تغییر نام؛ تغییر واقعی duration/active 422 تا impact checks در B06-04 |
| POST /services/:id/providers | siteId, membershipId, practitionerId, startsAt | verified T same site/workspace؛ duplicate 409؛ Ack |

**تغییر قرارداد B05:** schema دعوت عضویت در [openapi.json](contracts/openapi.json) اکنون role صریح اجباری T یا R دارد؛ نقش از actionIds استنباط نمی‌شود. این یک تصمیم اجراییِ محافظه‌کارانه برای synthetic P0 است (نه ممنوعیت تجاری سایر نقش‌ها). ۳ route onboarding بالا internal extension هستند، نه ادعای parity قرارداد ۱۳۵ عملیات B05. تعریف کامل OpenAPI/client و نگاشت جداول افزوده در B06-07.

### تصمیم‌های اجرایی محدود، نیازمند بررسی مالک برای تولید

- فقط یک clinic اولیه در مسیر self-request fixture برای هر applicant؛ این محدودیت شبیه‌سازی، سقف تعداد مراکز تجاری/عضویت واقعی نیست.
- در این مرحله M کلینیک دعوت همکار R/T دارد؛ invitation مطب مستقل به همکار، M/F invite، onboarding مدارک واقعی و تعلیق/لغو کامل membership از API، بازیابی، step-up و inbox reviewer هنوز بسته‌اند.
- fixture approval مدت اعتبار دارد؛ grant/assignment ساخته‌شده با آن expiry منقضی می‌شود. بعد از لغو، reassign نیاز مجوز تازه دارد؛ فعلاً هر tuple تک approval قابل مصرف و ثبت approval جایگزین از API ممنوع است. هیچ‌یک تفسیر قانونی سرپرستی یا رضایت نیست.
- approval مصنوعی رابطه caregiver صرفاً امکان آزمون مثبت را می‌دهد؛ مدارک واقعی، روش احراز رضایت، چند سرپرست و تعارض، سن اهلیت، reviewer role policy و رضایت نشر clinical در D03 همچنان باز و fail-closed. برای self نیز شماره یا OTP به تنهایی کافی نیست و subject verified از قبل همسان لازم است.
- فقط profile self edit محدود/خدمت سایت‌دار و نام قابل ویرایش؛ تغییر مدت/فعال‌بودن خدمت و لغو provider و اثر روی نوبت‌ها در B06-04. read پروفایل/خدمت برای P/G وابسته به published appointment در مرحله نوبت، نه فهرست عمومی.
- contact در create/patch record همچنان 422 بدون plaintext؛ web cookie+CSRF هنوز اجرا نشده و native bearer فقط. انتخاب provider/key management واقعی، نگهداری proof و سیاست تولید باز.

## ۴. شواهد تست

- PostgreSQL واقعی 17.9 در کلستر disposable، Node 24.24 + pnpm pin شده. تست‌های [zz-iam](../../services/backend/tests/zz-iam.test.mjs) شامل regression 44 قبلی + 6 subtest جدید (مجموع **50 پاس، 0 skip**): provisioning/approval، منع evidence جعلی و نقش self، role+site+recipient invitation، no auto clinical access، team assign/revoke/consumed proof، stale revision، independent patient review/verify/revoke، profile/service/provider scope و RLS raw denial. تست منفی cross-role، wrong workspace/site/record و clinician lacking assignment.
- `pnpm backend:typecheck` PASS؛ `pnpm backend:test` روی PG واقعی PASS 50/50 و 0 skipped. M001–M010 و fixtureهای قبلی، سپس M011 commit با private-owner موجود و M012–M013 upgrade، 83 RLS و idempotent no-op PASS. اجرای جداگانه CLI از صفر M001–M013 و اجرای مجدد no-op و probe/API/worker واقعی 1/1 PASS. `python docs/backend/contracts/validate_b05.py` PASS ایستا (79 جدول مرجع، 135 عملیات، 172 schema، 9 نمونه DTO)؛ نه parity/lint کامل.
- تست‌ها integration با Nest/Fastify inject و DB واقعی‌اند؛ real SMS/provider، browser cookie/CSRF، production load/pen-test، کل GitHub CI/Docker، end-to-end UI یا همه ATها اجرا نشده‌اند.

| trace | شواهد در این زیرمرحله | باقی |
|---|---|---|
| AT-02 / D01 | onboarding و role-scoped membership؛ context چندگانه independent/clinic | lifecycle suspend/revoke membership و private invitation |
| AT-03/04 / D02–D03 | pending, independent evidence, scoped grant, revoke؛ deny issuer/foreign recipient | proof واقعی و سن/رضایت، خود بیمار subject verified و چند وابسته |
| AT-06 / D07 | حق clinical فقط تیم دارای approval، عدم دسترسی M و revoke فوری | notes/projections و رضایت نشر |
| D06 / SCH prerequisite | خدمت محدود duration و provider verified same site | تقویم/impact/revoke/race در B06-04 |
| AT-01 / IAM | regression OTP/rotation و raw denial | browser cookie+CSRF، recovery/step-up، contact encryption |

## ۵. تحویل بعدی — B06-03c

قبل از ورود به B06-04، با تایید مالک بخش امنیت/چرخه باقی IAM را انجام دهید: local-only encryption contact با کلید جدا و versioned envelope، AAD/rotation/tamper و deny plaintext؛ cookie session mode مجزا با origin/CSRF/rotation/logout و آزمون browser، lifecycle کامل membership/reviewer-administration (عدم فعال‌سازی real proof) و بررسی deny/expiry/concurrency. اگر policy لازم (خصوصاً D03 واقعی، recovery، deployment/key management) مصوب نیست، آن را explicit gate نگه دارید. سپس B06-04 نوبت‌دهی و تقویم مشترک با isolation مطب، provider eligibility و impact بررسی مدت/activation/revoke. تاریخچه front بدون تغییر.
