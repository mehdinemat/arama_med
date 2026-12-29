# B06-05a — CARE هسته برنامه درمان و گزارش، synthetic

**مبنا:** B06-04c (main@8c611b5)، تایید مالک برای مرحله بعد؛ تقسیم CARE و COM مطابق handoff مرحله قبل. B06-05a فقط محیط محلی با داده کاملاً مصنوعی است. B06-05b هنوز اجرا نشده. هیچ اپ یا provider واقعی تغییر نکرده است.

## ۱. مسیرهای اجرایی

۲۶ عملیات جدید به‌علاوه گسترش delegation و grant قبلی؛ همه زیر `/v1`، با session و context معتبر؛ mutation با Idempotency-Key UUID، revision در If-Match برای تغییر وضعیت، نسخه و گزارش. خواندن collection صفحه‌بندی با cursor/limit؛ تاریخ‌ها YYYY-MM-DD با zone نسخه. DTOهای explicit (نه row دیتابیس).

| مسیر | مجوز و رفتار |
|---|---|
| GET /exercises | T دارای exercise.catalog.read؛ تعریف شخصی همان حساب، عمومی/مرکز فقط تاییدشده (بدون route تایید عمومی)؛ جستجو، category و ageMonths؛ favorite در لیست مالک. |
| POST /exercises، POST /exercises/:id/versions | T با personal.write + catalog.read؛ تعریف شخصی، immutable version؛ revision تعریف برای افزودن نسخه. بدون اشتراک خودکار تعریف شخصی با کلینیک. |
| PUT /exercises/:id/favorite | T با catalog.read و favorite.manage؛ preference حساب، idempotent bool. |
| GET/POST /cases/:id/goals، PATCH /goals/:id، POST /goals/:id/assessments | T عضو تیم فعال پرونده با clinical.goal.manage؛ هدف مستقل و ارزیابی append-only؛ stage آخر با زمان ارزیابی؛ تغییر وضعیت با revision. |
| POST /cases/:id/plans، GET/PATCH /plans/:id/draft، POST /plans/:id/discard-draft | T دارای plan.draft.write + رابطه درمان؛ فقط صاحب برنامه draft را می‌بیند/تغییر می‌دهد؛ نسخه قبلی مستقل می‌ماند. |
| POST /plans/:id/publish، POST /plans/:id/renew، POST /plans/:id/end | صاحب برنامه، رابطه و plan.publish_renew_end؛ publish/renew با draft.write نیز. انتشار با date صریح و snapshot؛ renew به‌عنوان نسخه جایگزین، end فقط روی آینده و بدون draft باز. |
| GET /records/:id/plans، GET /plans/:id/published | T یا P/G دارای plan.published.read و رابطه جاری با پرونده، بدون draft؛ نسخه امروز یا اولین آینده یا آخرین تاریخچه موثر. |
| GET /plans/:id/occurrences?from=&to= | همان مجوز published.read؛ تاریخچه eligible/superseded با revision مورد نیاز گزارش؛ outcome فقط با occurrence.outcome.read. |
| POST /occurrences/:id/outcomes، POST /occurrences/:id/outcome-amendments | T/P/G دارای action دقیق report/amend و published.read؛ report نخست revision رخداد، amend revision نتیجه و دلیل، همان actor/reporterKind؛ تعارض 409 و stale 412؛ بدون ادغام خودکار. |
| GET /records/:id/progress?from=&to= | T/P/G با progress.read + published.read + outcome.read؛ due/reported/completed/missing/completionPercent. |
| GET/POST /cases/:id/notes، POST /notes/:id/revisions | نوشتن T با note.write و رابطه؛ یادداشت خصوصی و نسخه‌های append-only؛ revise فقط نویسنده با revision و دلیل. خواندن با note.read، محتوای کامل فقط نویسنده، سایرین فقط share. encounter اختیاری دقیق همان پرونده و درمانگر. |
| POST /notes/:id/shares، POST /shares/:id/revoke | نویسنده T با share.manage و note.read؛ نسخه صریح + متن excerpt انتخابی + دقیقاً یک patientGrantId یا teamAssignmentId، expiry اختیاری. revoke با دلیل؛ نه انتشار خودکار نسخه بعد. |
| POST /memberships/:id/permissions، گردش دعوت/بازبینی/اعطای P/G | M فقط به T موجود در سایت صریح و در حدود membership.grant_revoke؛ T علاوه بر action باید team معتبر داشته باشد. P/G تنها actionهای صریح مستقل پس از evidence synthetic و scope exact؛ هیچ grant گذشته خودکار گسترش نمی‌یابد. |

## ۲. سازگاری و حریم خصوصی

- M018 افزایشی؛ `plan_cutoff` append-only (تاریخ اثر و منشأ) و indexهای query؛ ۸۶ جدول FORCE RLS پس از M018. Runtime بدون حق خواندن/نوشتن raw؛ فقط `b607_dispatch`، RPC قدیمی بسته و بقیه تابع‌های داخلی غیرقابل فراخوانی از runtime. `arama_iam_owner` فقط ستون‌های mutation لازم و insert/select محدود به جداول use case. نسخه تمرین و محتوای نسخه منتشر شده با guardهای موجود محافظت می‌شوند؛ snapshot رخداد immutable، فقط eligible→superseded با افزایش revision؛ cutoff و outcome/note/assessment تاریخچه حفظ می‌شوند.
- مالک verified مطب مستقل actionهای baseline CARE را برای کیس خود دارد؛ کلینیک به محض عضویت هیچ محتوای بالینی به M/R و هیچ CARE جدیدی به T قبلی نمی‌دهد. T فقط care team assignment فعال، profile تایید و action/site سازگار؛ revoke رابطه جلوی replay را می‌گیرد. P/G فقط record دقیق و grant فعال، self هویت canonical. دسته تمرین شخصی به حساب نویسنده تعلق دارد و در contextهای مجاز همان حساب قابل استفاده است؛ **پرونده و نسخه تجویز همچنان workspace-bound**.
- قفل روی treatment_plan عملیات تغییر نسخه/اولین گزارش/اصلاح را سریال می‌کند؛ يکتایی occurrence (version, item, date) و outcome (occurrence)؛ precondition/revalidation + operation record و audit همان تراکنش. انتشار موارد نامعتبر rollback، تمدید فقط رخدادهای اثر آینده قبلی را supersede می‌کند (row تاریخی حذف نمی‌شود). Query published نسخه operative را بر مبنای تاریخ محلی برمی‌گرداند حتی در فاصله تا تمدید مؤثر. تغییر draft counter در DTO بیمار پنهان است.
- روزهای due (eligible و date ≤ today) شمارش می‌شوند؛ completed=independent+assisted؛ درصد = ۱۰۰ × completed/reported یا null اگر صفر؛ future و superseded excluded. missing=due−reported. Goal stage مستقل؛ هیچ توصیه یا تصمیم بالینی خودکار.
- D07 حل نشده: فقط گزارش و اصلاح **روز جاری همان zone**، اصلاح تنها خود همان actor/role؛ اولین publish امروز یا آینده، جایگزینی و end از فردای محلی. هیچ backdate یا cross-reporter overwrite، یا اصلاح همان‌روز نسخه منتشرشده. این حد محافظه‌کارانه آزمون synthetic است نه تصویب سیاست واقعی. P/G فقط نمای کمینه result مربوط به subject مجاز، بدون actor ID/feedback خصوصی؛ مشاهده یادداشت فقط excerpt و shareId؛ revoke/expiry grant یا team در read/replay دوباره بررسی می‌شود.
- محدودیت اجرایی synthetic: ۱۰۰ item، بازه inclusive حداکثر ۳۶۶ روز، حداکثر ۱۰٬۰۰۰ رخداد در publish، timezone معتبر، dose با فیلدهای عددی محدود. این اعداد guard فنی‌اند نه پیشنهاد درمان. رسانه و attachment به COM موکول.

## ۳. شواهد و حدود

آزمون جدید در `services/backend/tests/zz-iam.test.mjs`: HTTP واقعی handler و PostgreSQL disposable؛ نه mock DB. بررسی allow/deny دامنه، grant مسئول مستقل و caregiver/self canonical، favorite، goal و plan شخصی مستقل، draft discard بدون اثر بر published و immutable exercise version، assessment، draft visibility، foreign exercise rejection/rollback، publish و occurrence materialization، نتیجه concurrent و replay، stale/cross actor/future deny، درصد واقعی و جدایی هدف، renew/end و حفظ تاریخچه، note excerpt/revision/revoke و revoke access/replay، raw table/old RPC denial. تست browser همچنان optional و skip اگر Chromium نصب نباشد. آخرین اجرا ۲۹ دسامبر ۲۰۲۶: Node.js 24.24.0 + PostgreSQL 17.12 disposable؛ ۶۴ test، ۶۳ پاس، ۰ fail، ۱ skip (Chromium). TypeScript build و بررسی ایستای B05 موفق (۷۹ جدول مرجع، ۱۱۷ path، ۱۳۵ operation، ۱۷۲ schema، ۸۳ action، ۵۵ معیار پذیرش، ۵۸۱ حالت پایه نقش، ۹ مثال DTO). اجرای SQL و ۸۶ FORCE RLS جداگانه در harness واقعی آزمون شده‌اند؛ B05 full lint نیست. دستور اجرای مجموعه واقعی طبق [README](../../services/backend/README.md) با سه URL محلی disposable؛ هیچ داده/credential کاربر لازم نیست.

قرارداد B05 مرجع طراحی باقی می‌ماند؛ تطابق OpenAPI کامل، generated DTO/client، full matrix P/G/T و آزمون جامع team-share/expiry، plan template/copy، approval catalog عمومی، رسانه، dashboard projection جامع و workflow پیگیری هنوز scope تکمیل نشده‌اند. این تحویل هیچ تضمین امنیت تولید یا استفاده با اطلاعات واقعی نیست. B07 هنوز اپ‌ها را وصل نکرده است.

## ۴. مرحله بعد (نیازمند تایید مالک)

**B06-05b COM**: messaging در رابطه مجاز، participant/visibility و revoke، notification و reminder safe preview، attachment metadata/authorized access و quarantine synthetic، idempotent transactional outbox؛ آزمون عدم دسترسی بین پرونده/کلینیک، revoke، race، دوباره‌ارسال و payload safe. worker واقعی delivery/lease و retry در B06-06 با policyهای باز؛ storage/provider واقعی و retention/consent نیازمند تایید مستقل. سپس B06-06 FIN/OPS. B06-07 contract/client/parity و B07 frontend.
