# B08-06c — G04: اجرای واقعی GitHub Actions و اصلاح fixture امنیت نشست

**۱ ژانویه ۲۰۲۷؛ مالک ادامه و اتصال GitHub را تأیید کرد.** دامنه این پیگیری G04/G05 و rehearsal کاملاً synthetic است؛ نه release، deployment، PSP، داده واقعی یا ورود به B09 runtime. هیچ D، dependency، migration یا endpoint تغییر نکرد.

## ۱. شواهد قبل از اصلاح

- مبنا: `cf27044ac6fad95d8150ae35231e6d1fb0baf06d` روی `origin/main`؛ push ده commit پیشین تأیید شده است.
- [Backend checks #53137886662](https://github.com/mehdinemat/arama_med/actions/runs/53137886662) / job `164548770627`: FAIL. نصب frozen، secret scan، advisory unit، source SBOM، APK review unit، API و IAM unit/typecheck، build دو وب و Expo مستقل کلینیک، typecheck بک‌اند همه PASS. PostgreSQL 17 container به Healthy رسید؛ اجرای `pnpm iam:browser` پیش از `pnpm backend:test` در `page.goto` دچار `net::ERR_HTTP_RESPONSE_CODE_FAILURE` برای `https://127.0.0.1:3100/fixture-fence-source` شد؛ بنابراین backend:test در آن run اجرا نشد، نه اینکه migration/DB FAIL کرده باشد. Cleanup PASS.
- علت: route fixture فقط `/` و `/v1` و asset های کلینیک را سرو می‌کرد؛ مسیر کمکی cross-tab پاسخ 404 خالی می‌گرفت. این پاسخ در مرورگر runner سند قابل navigation نبود.

## ۲. اصلاح محدود و اعتبارسنجی

- `21b389c2a183f3b6a8bc5e38167e56ebea637ede` (push fast-forward موفق): `packages/iam-session/tests/browser-smoke.mjs` تنها فایل کد تغییرکرده. فقط مسیر کمکی HTTPS دقیق، یک HTML خالی از اسکریپت با 200 برمی‌گرداند؛ assert وضعیت 200 و origin به آزمون اضافه شد. تست cross-tab storage change/remove، redaction و explicit logout برای P/T/R/M دست‌نخورده است؛ هیچ محدودیت یا assertion قبلی حذف نشد، هیچ production route اضافه نشد.
- Local Node 24 syntax PASS، ۶۳/۶۳ IAM unit، zero fail/skip. اجرای مرورگر محلی دوباره در این session ممکن نشد: wrapper Chromium موجود ولی executable سیستم حذف شده بود؛ pnpm پیش‌فرض 11 نیز درخواست نصب مجدد داشت (از تغییر lock و purge خودداری شد). شواهد full browser این تغییر باید از runner واقعی بیاید.

## ۳. اجرای remote مستقل

| Run / commit | وضعیت مشاهده‌شده | معنی |
|---|---|---|
| [Backend checks #53149993744](https://github.com/mehdinemat/arama_med/actions/runs/53149993744) / `21b389c` | **PASS**، job `164586781799` | ۴/۴ Chromium smoke P/T/R/M، ۸۲/۸۲ backend PostgreSQL، ۷/۷ API client، ۶۳/۶۳ IAM، ۱۷/۱۷ clinic، صفر fail/skip، build سه web و cleanup PASS |
| [Backend synthetic staging #53149819607](https://github.com/mehdinemat/arama_med/actions/runs/53149819607) / `cf27044`، 120 rounds | **FAIL** هر دو job | Android JS bundleها و buildها PASS؛ `iam:browser` همان خطای 404؛ recovery و HTTPS fixture اجرا نشدند |
| [Backend synthetic staging #53150026787](https://github.com/mehdinemat/arama_med/actions/runs/53150026787) / `21b389c`، 120 rounds | **rehearsal PASS** (`164587126869`)؛ **history-review FAIL** (`164587127241`)؛ overall FAIL | تمام مراحل rehearsal از جمله ۳ web، ۳ Android JS، ۴/۴ Chromium، PG/load/recovery/PITR و HTTPS fixture پاس؛ guard history عمداً باقی ماند |

history-review job `164586254311` روی `cf27044`: full reachable history 76 commits، 899 paths، 1521 unique blobs (1289 text، 232 binary content not scanned)، 2 findings، 0 incomplete entries؛ هر دو `private-key-backup-or-release-file in a historical path` در `d2a4efe8c7a3`. این همان دو مسیر APK تاریخی است که در [static evidence](evidence/G05-historical-apk-review.json) ثبت شده؛ guard به درستی fail ماند. در job جدید `164587127241` روی `21b389c` نیز همان دو finding تکرار شد: 77 commits، 899 paths، 1522 blobs (1290 text، 232 binary content not scanned)، zero incomplete. هیچ history rewrite، حذف artifact تاریخی، waiver یا ادعای بازرسی کامل محتوای binary انجام نشد. بازبین مستقل باید provenance/signing و تصمیم نگهداری/رفع را مستند کند.

### ۳.۱. نتیجه کامل rehearsal روی runner واقعی `21b389c`

- ۸۲/۸۲ backend با PG17، ۷/۷ API client، ۶۳/۶۳ IAM، ۱۷/۱۷ clinic، صفر fail/skip؛ `api:check` ۱۷۷ operation. سه web و سه Android JS bundle موفق (نه APK یا امضا، نه دستگاه فیزیکی).
- ۱۲۰ round / ۳۴۸۰ درخواست synthetic در هفت نقش؛ ۳٫۵s wall، pace صفر، ۹۹۳٫۹ req/s wall، p95=34.7ms، max=67.8ms، صفر server error/abort/shed. این اجرای burst روی runner disposable است، نه benchmark تولید، SLA یا long soak. RSS نمونه‌گیری شده 235.2/333.6/356.7 MiB ابتدا/انتها/اوج، بدون ادعای نبود نشت.
- cold restore PASS: ۳۳ migration، ۹۱ table، ۲۰۶۱ row fingerprint، ACL/RLS و migration no-op؛ ۱٫۶۹s recovery محلی runner (نه RTO). immediate shutdown/WAL PASS: commit حفظ، transaction ناتمام rollback؛ ۰٫۴۲s (نه RTO).
- encrypted base+WAL PITR PASS: pg_verifybackup قبل/بعد، tampered AEAD رد، named restore point promoted، pre-target باقی و post-target غایب، fingerprint/ACL/no-op؛ ۰٫۷۱s decrypt/restore/promotion روی runner (نه RTO). Operational KMS/offsite/monitoring/RPO/RTO هنوز باز.
- روی DB disposable جدا: پنج HTTPS+PG fixture (operator، therapist، private patient، clinic patient، clinic) و یک native loopback HTTP login با دو context درمانگر PASS؛ native transport fixture **نه device**.
- evidence فقط نتیجه log و job status؛ DB/backup/key/token یا release artifact آپلود نشد. کل staging workflow به دلیل history-review FAIL قرمز است، نه به دلیل rehearsal. از این run برای ادعای closure امنیتی یا release استفاده نشود.

## ۴. گیت و کار بعد

G04: دسترسی و push و dispatch واقعی انجام شد؛ **OPEN** تا تعیین تکلیف history و بازبینی مستقل؛ regression و rehearsal اصلاح‌شده PASS، اما overall staging FAIL. G05 همچنان OPEN (اسکن npm و source SBOM سابق pass، history واقعی fail، review/native SBOM باز). G02/G03/G06/G07 هنوز باز؛ PSP/export مستقل. شواهد محلی پیشین [PITR](B08-06c-PITR-B09-FIXTURE-EVIDENCE.md) و [جدول گیت‌ها](B08-06c-LOCAL-FINAL-GATES.md) معتبر در محدوده commit و محیط ثبت‌شده خود هستند. هیچ B09-01B actual artifact/runtime یا B09-02 آغاز نشد. نتایج هر دو workflow ثبت شد. قدم بعد با تایید مالک: review مستقل، تعیین تکلیف provenance/history بدون rewrite، DEV evidence و سیاست‌های لازم؛ سپس re-run روی revision مورد تأیید، و ادامه B09-01B فقط پس از closure مرتبط.

**پیگیری بعدی:** [G03/G05 evidence](B08-06c-G02-G03-G05-REVIEW-EVIDENCE.md)؛ دو APK final با release digest/size تطبیق، بدون waiver؛ اصلاح privacy native و regression جدید.
