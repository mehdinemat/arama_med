# B05 — طرح فیزیکی PostgreSQL و قرارداد تراکنش

**پیشنهاد B05 برای تصویب · مبنا: main@40e533d و تایید مالک برای ورود به مرحله بعد.** فناوری B04 مبنای طراحی است؛ این مرحله هنوز سرور نیست. [DDL مرجع](contracts/schema.sql) ۷۹ جدول پیشنهادی و [نگاشت موجودیت/جدول/سیاست](contracts/schema-map.tsv) را دارد. تمام ۷۲ مفهوم B03 به یک یا چند جدول/فیلد/نمای مشتق نگاشت می‌شوند. DDL یک snapshot اولیه طراحی برای اجرای آزمایشی در PostgreSQL 17 است، **نه migration قابل استقرار**؛ محدودیت‌های سراسری، role/policyهای اجرایی، triggerها، توابع و unit of work در B06 تکمیل و با DB واقعی تایید می‌شوند. هیچ grant کاربردی در DDL داده نشده است؛ همه جدول‌ها RLS فعال و FORCE هستند و به علت نبود policy دسترسی application به صورت پیش‌فرض مسدود است.

## ۱. قرارداد ذخیره‌سازی

| دسته | انتخاب B05 |
|---|---|
| شناسه | UUID تصادفی opaque؛ PK سراسری و UNIQUE(workspace_id,id) برای منابع tenant؛ هر FK چندستونی که tenant/scope تعیین می‌کند با کلید مقصد تطبیق داشته باشد؛ بدون شناسه بیمار جهانی در DTO |
| زمان | timestamptz برای لحظه رخداد، date برای تاریخ مدنی، time برای ساعت محلی، timezone IANA جدا و snapshot نوبت/صندوق/تجویز؛ ambiguity یا offset اشتباه رد؛ تاریخ شمسی صرفاً نما |
| پول | bigint signed در PostgreSQL، JSON رشته صحیح ده‌دهی؛ currency ثابت در charge/day/movement؛ domain parser دامنه bigint و سقف‌های عملیاتی را کنترل کند؛ بدون Number/float، بدون تبدیل ارز یا ریال/تومان مبهم |
| revision | bigint مثبت و رشته decimal در DTO؛ version تاریخچه مثبت؛ عدم وجود outcome با revision صفر فقط در قرارداد If-Match؛ تاریخچه immutable |
| حذف | RESTRICT/NO ACTION پیش‌فرض FK؛ archive/revoke/expire، سیگنال history؛ حذف واقعی با رویه retention/قانون مصوب جدا؛ هیچ cascade مخرب برای clinical/financial |
| محتوا | داده حساس با encryption at rest و keys خارج Git؛ contact cipher + digest lookup با کلید server؛ متن clinical محدود به authorization؛ فایل در object storage خصوصی؛ JSONB صرفاً ساختار bounded و validate شده برای snapshot/dose/receipt/desired windows، نه permission یا مالکیت خام |
| جستجو | normalized search_key داخل scope + pagination؛ تبدیل ک/ی و رقم فارسی مطابق B01؛ exact/prefix query و فیلتر scope قبل count؛ fuzzy بعد تست و انتخاب index؛ هیچ directory سراسری |
| event | created_at سرور، occurred_at معتبر و reason/actor برای تغییر؛ actor واقعی و context معتبر در audit و operation؛ رویداد و version قبل commit قابل مشاهده نیست |
| حدود اولیه | سری ۲–۱۲، گام پیشنهادی free slot ۱۵ دقیقه و مدت خدمت بر اساس configuration؛ plan حداکثر ۱۰۰ آیتم، ۳۶۶ روز، حداکثر ۱۰٬۰۰۰ occurrence در یک publish (پیشنهاد قابل تغییر بعد از اندازه‌گیری)؛ سقف صفحه ۱۰۰، window تقویم/گزارش حداکثر ۹۳ روز؛ محدودیت‌های سرویس در B06 enforce |

weekday در DB/API برابر ISO (۱ دوشنبه … ۷ یکشنبه)؛ UI شنبه‌آغاز خودش mapping می‌کند. API slot شامل localDate/localTime/zone/start instant و مدت است؛ server آنها را با zone محل و offset واقعی تطبیق می‌دهد. item dose باید حداقل یکی از reps/sets/duration معتبر و bounds داشته باشد. کلید و version هر snapshot در لحظه ثبت تثبیت می‌شود.

## ۲. دامنه‌ها و دسترسی فیزیکی

| دامنه | الگوی اصلی و رابطه |
|---|---|
| IAM | person → account/credential/session/challenge/rotation؛ invited recipient و استفاده یک‌باره؛ actor_context فقط انتخاب‌گر صادرشده server و قابل لغو است؛ context نقش‌های P/G به record و grant، T/R/M/F به membership و workspace و در صورت نیاز site محدود؛ O بدون tenant عمومی |
| ORG | workspace → site/membership/scope/permission، service/provider assignment و قیمت versioned؛ مطب independent workspace با مالک و site مستقل؛ profile حرفه‌ای سراسری برای کنترل ظرفیت، نه جستجوی بیمار |
| PAT | subject → record per workspace؛ پرونده خصوصی، رکورد اداری و ارتباط شعبه مستقل؛ grant → grant_scope با FK صریح همان subject/record/action؛ care_case و assignment در همان workspace؛ evidence فقط در فرآیند reviewer |
| SCH | shift/exception/block/travel؛ series → appointment → attendance/event؛ request/decision جدا؛ resource_guard و occupancy global-internal برای هر practitioner/subject canonical؛ tenant کلید ظرفیت نیست |
| CARE | encounter → note/version، goal/assessment؛ exercise/version/favorite؛ plan/template/revision/item/occurrence/outcome/event؛ clinical_share_grant روی نسخه و excerpt صریح؛ history محفوظ، انتشار غیرقابل overwrite |
| COM | conversation → participant/message/receipt؛ followup و reminder مستقل؛ attachment quarantine و intent-bound upload سپس link به parent مجاز؛ notification/preference/delivery جدا |
| FIN | price_rule_version → quote → charge (snapshot) → adjustment و movement؛ cash_day per site/date/currency، refund_allocation و receipt immutable، closure یکتا؛ charge needs_policy تا تایید |
| OPS | operation_record durable، event/outbox lease، audit append-only، sync checkpoint scope و export P1؛ raw event/keys/metadata حساس به کلاینت داده نشود |

## ۳. مجوز سطح ردیف و عملیات

Runtime roleهای NOINHERIT/NOBYPASSRLS و بدون ownership: api_identity برای رویه‌های login، api_tenant برای use caseهای مجاز، api_scheduler فقط EXECUTE روی routines narrow، api_finance محدود ledger commands، worker محدود job types، audit_reader محدود و migration_owner مستقل (CI/admin فقط). service credentials rotate و schema usage حداقلی، PUBLIC grants ممنوع. RLS و app policy باید هردو برقرار باشند. برای نقش‌های محدود از connection pools جدا و scoped transaction context استفاده شود؛ identity یا scheduler role نباید قابل SET ROLE توسط tenant runtime باشند.

Context هر transaction پس از auth و revalidation از server تعیین می‌شود: accountId, sessionId, contextId, actionId, membership/grant, workspace/site/record scope. SET LOCAL / set_config(transaction-local) فقط در connection همان use case و پس از lookup معتبر؛ rollback/commit و pool release در finally. GUC به تنهایی در برابر SQL injection سازوکار trusted authentication نیست؛ کنترل app، parameterized queries و محدودکردن SQL و role ضروری است. DB predicate از context فعلی و جداول authoritative بررسی کند، نه از workspace header یا role claim. Context invalid/null/expired → false؛ grant end/revoke و membership/scope در همان لحظه بررسی؛ approvers فقط actions قابل grant و غیر self escalation.

### ماتریس policy family (برای هر جدول طبق schema-map.tsv)

| family | SELECT USING | INSERT/UPDATE WITH CHECK و محدودیت |
|---|---|---|
| identity/invitation/identity_review | IAM روی account خود یا پرونده review دارای مرجع؛ هیچ raw person/contact/secret به app role | routine محدود با row lock، مصرف challenge/invite، digest و state؛ no delete runtime |
| org/site/membership/profile | عضویت فعلی + site scope، P/G نام/خدمت لازم فقط از projection | grantable action و owner/delegation؛ کلید و relation immutable؛ role/permission changes audit |
| record/patient_grant | scope record/site برای کارکنان و self/G exact active grant/action/subject + record | ثبت scope مجاز؛ link/revoke صریح، review identity جدا؛ هیچ تغییر ساده subject_id |
| case/clinical/note | T membership + case assignment + read/author action؛ M فقط پوسته assignment؛ note author/medical read explicit | T همان case با action؛ version history append-only؛ P/G محتوا فقط projection published/shared |
| published/outcome/share | T assigned؛ P/G exact grant/action + effective version/occurrence یا explicit share مخاطب؛ private draft deny | T write/publish؛ P/G فقط نتیجه eligible و share create تنها T مجاز؛ revoke مستقیم و شرط زمان سرور |
| schedule/private | site scope/T own/P/G own record؛ private فقط practitioner owner؛ foreign free/busy فقط flags از scheduler | appointment/shift/block commands از guarded unit of work؛ no raw schedule state update |
| capacity_internal | هیچ SELECT خام برای tenant یا worker؛ routine محدود collision/allowed windows | guarded scheduler writer فقط projection occupancy در tx؛ no arbitrary ID query؛ NOLOGIN routine owner با policy مجزا، fixed search_path، REVOKE PUBLIC EXECUTE |
| conversation | participant فعال AND current grant/assignment + parent case؛ receipt self | participant message؛ receipt recipient only؛ read ≠ reviewed |
| exercise/self | approved public exercise یا owner/team scope یا version تجویزی؛ self account فقط | owner/action مجاز؛ immutable version بعد انتشار؛ notification/preference/checkpoint self |
| reminder/asset/asset_link | parent entitlement و consent/creator؛ attachment pending فقط uploader status بدون blob؛ accepted + active link | intent parent معتبر، scan service bounded، link همان scope/parent/version، revoke فقط action مجاز |
| finance | scope site و action مالی R/F/M؛ P/G/T منع P0 و مطب خارج مالی P0 | ledger commands فقط approved policy؛ guardهای charge/day؛ immutable movements/receipts/closure/adjustments |
| operations/audit | operation فقط same actor/context و action/ref دوباره مجاز؛ audit حسب نوع و scope/reviewer | append-only؛ operation result حداقلی، no secrets؛ rejected audit safe جدا از rollback business |
| worker/export | job type و explicit source/recipient، export requester + current entitlement (P1 disabled) | lease/retry حداقلی، no global read, reauth delivery، export disabled until P1 |

در B06 policy به تفکیک SELECT/INSERT/UPDATE و permissions column/table نوشته شود. UPDATE باید USING (old row) و WITH CHECK (new row) داشته باشد؛ ممنوعیت UPDATE/DELETE تاریخچه فقط با RLS نیست، با grant محدود، append-only trigger/routine و tests نیز enforce. اگر SECURITY DEFINER لازم شد owner NOLOGIN محدود با RLS policy مخصوص همان جدول، fully qualified identifiers، fixed search_path، هیچ dynamic SQL یا SQL input خام، PUBLIC EXECUTE revoked و allowlist routine. error mapping از SQLSTATE به خطای عمومی؛ تداخل FK/unique/RLS هرگز شناسه یا نام constraint خارج scope را منتشر نکند. هیچ role مالک DB، superuser یا BYPASSRLS برای app. migration role جداست. دادهٔ global capacity و identity از scope tenant raw قابل SELECT نیست.

مرجع رسمی: [PostgreSQL 17 row security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html)، [constraints](https://www.postgresql.org/docs/17/ddl-constraints.html)، [range types](https://www.postgresql.org/docs/17/rangetypes.html). این طرح خودبه‌خود امنیت را اثبات نمی‌کند.

## ۴. تراکنش‌های حساس (I01–I17)

قاعده کلی READ COMMITTED + explicit locks و uniqueness/exclusion؛ اگر query چند snapshot لازم دارد REPEATABLE READ یا SERIALIZABLE فقط با تست و retry محدود. ترتیب سراسری: (۱) reauth/session و guards مجوز به ترتیب نوع/شناسه، (۲) operation key claim، (۳) site/service/policy guards sorted، (۴) resource guards practitioner/subject sorted by guard UUID، (۵) series/request/appointment یا patient/case/plan/occurrence parent-before-child، (۶) charge sorted، (۷) cash_day sorted، (۸) event/audit/outbox. برای هر use case فقط guard لازم. اگر پس از lock resource set تغییر کرده، rollback و rediscover، نه lock out of order. هیچ network I/O در transaction.

| use case / invariant | محافظ SQL و کار B06 |
|---|---|
| I01 OTP/invite | lock challenge/invitation، compare digest و expiry/attempt/current issuer scope، atomic consume+create session/grant؛ challenge attempt failure جدا commit می‌شود؛ جلوگیری enumeration؛ revoked credential و refresh rotation/reuse |
| I02/I03 | FKهای composite tenant/subject، grant_scope صریح، revalidate current entitlement locks؛ provisioning person/subject/record بدون auto merge شماره مشترک؛ archive با impact و no delete |
| I04/I05 | guard rows pre-provisioned بر practitioner و subject، occupancy active-only range [start,end) و EXCLUDE(guard_id =, occupied &&)؛ دو سطر برای هر appointment، یک سطر private block؛ constraint backstop فقط overlap، rule/shift/travel زیر guard؛ سری همگی یا هیچ؛ terminal history در appointment/event، حذف صرفاً occupancy active در همان tx |
| I06/I07 | همان guard برای shift/travel/private block/policy update؛ preview no hold؛ recheck commitments. pending unique per appointment؛ تصمیم approve و appointment/occupancy/events/result atomic؛ reject/withdraw reason و old slot حفظ؛ pending capacity ندارد |
| I08 | arrival_event جدا؛ actual encounter with composite FK case/practitioner و partial UNIQUE active practitioner؛ start/complete همراه appointment state، revision و event؛ terminal correction blocked تا policy |
| I09 | lock treatment_plan و draft/version، validate effective dates/items/dose/zone، materialize bounded occurrences unique (revision,item,date)، snapshot version+item؛ update only future eligibility old version، محفوظ history; published content/version/items immutable؛ status ended/superseded صرفاً metadata، no overwrite body |
| I10/I11 | lock plan→occurrence، outcome_record unique occurrence، deferred current event FK (outcome id, revision)، event version unique + append-only، If-Match 0 first; amendment reason and policy, rejected future; denominator query historical eligible due, missing absent record، independent+assisted / reported (null when zero)، goal separate |
| I12 | participant grant recheck + attachment intent ownership، scan accepted, authorize link at download every time؛ revision note + excerpt grant، revoke timely؛ no raw asset URI |
| I13/I14 | charge snapshot price/discount/currency، no movement if needs_policy; charge lock before day, signed bigint sums and allocations validate kind/source/same charge/currency+cap, receipt per movement unique, day row unique site/date/currency, update revisions and append receipt/operation/audit/outbox same tx; closure takes day only, checks latest totals/variance and revision once; correction new open day, no reopen |
| I15 | UNIQUE(account,context,command,key), canonical typed fingerprint incl refs/revision, committed result ref; same key payload same result only if original entitlement still valid; different payload conflict; operation rollback on write failure; finance durable unique op reference, retention cannot allow duplicate |
| I16 | domain_event+job created with mutation, post-commit worker lease SKIP LOCKED, dedup event/consumer/recipient/channel, retry ack after external delivery; failed delivery never undo core commit |
| I17 | all times from validated server and snapshot zone; offline draft only bookings/finance; queued outcome validate actor/record/date/version and scope on replay; no raw sync |

Application checks mandatory where DDL cannot express aggregate/cross-row condition: practitioner-person ↔ membership-account matching, site service eligibility، appointment series/record/service equality، case and site relationship، share note same case/audience، conversation participant parent link، attendance and history state relation، upload intent-parent equivalence، movement sum/cap and charge/day closure، refund original type and amount، price_quote expiry and identical service/site/currency/price version، policy timestamps and actor context. In B06 add focused constraint triggers where appropriate and test rollback. Current DDL intentionally avoids claiming these invariants solely through FK.

## ۵. نمونه مطب مستقل

درمانگر T عضو workspace کلینیک A و owner workspace مطب B است. PatientRecord خصوصی B در tenant B و case مستقل، care membership B دارد؛ staff A حتی با ID مستقیم denied. در رزرو B و A هر دو occupancy practitioner یک guard T را استفاده می‌کنند. Slot unavailable در A generic است، هرگز ID یا علت/نام B. subject guard مشترک فقط وقتی هویت معتبر پیوند داده شده؛ دو provisional ناشناخته قابل تضمین تشخیص تداخل نیستند. هیچ عملیات مالی مطب طبق D11 در P0.

## ۶. ایندکس و مقیاس

PK و UNIQUEها، exclusion GiST، appointment by site/start/id و practitioner/start، patient scoped search، message cursor، movement day/charge و outbox state/available_at در DDL. B06 برای تمام FKهای پرتکرار و RLS joins (membership account/workspace, site access record/site/window, grant account/subject, case assignment, share parent/audience, occurrence date/revision, operation context/key) با EXPLAIN روی داده مصنوعی index مناسب می‌سازد؛ اضافه‌کردن index به هر column بدون benchmark ممنوع. اندازه هدف D15، تست barrier واقعی دو connection، latency و p95 گزارش شوند نه تضمین SLA. Partition/read replica خارج P0 تا نیاز اندازه‌گیری.
