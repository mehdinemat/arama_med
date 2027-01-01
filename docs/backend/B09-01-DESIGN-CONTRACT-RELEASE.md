# B09-01 — طراحی معماری، قرارداد و انتشار بانک بازی

**۱ ژانویه ۲۰۲۷ · B09-01A: طراحی و fixture بی‌داده با تأیید مالک.** مبنا: آراما `15f8b66` (M033، ۱۷۷ operation واقعی)، بانک مستقل `00e5b727c41281250b43df8a6c4f700d5e258b74`. remote main با ls-remote read-only پس از تنظیم CA معتبر محیط تأیید شد: آراما `a996e6c`، بانک `00e5b72`؛ خطای اولیه TLS با معرفی CA رفع شد، بدون bypass. آراما هنگام شروع ۸ commit محلی جلوتر و بانک هم‌سطح remote بود. تحلیل و آزمون‌ها بر snapshot محلی pinned اجرا شدند. [رودمپ](B09-GAME-BANK-INTEGRATION-ROADMAP.md) و [گیت‌های B08](B08-06c-LOCAL-FINAL-GATES.md) پابرجا هستند. **هیچ migration، API واقعی، اپ، package، grant، release، یا کد runtime در این نوبت تغییر نکرد. B09-01 کامل بسته نشده است.** B09-01B (child-only artifact و bridge واقعی synthetic، review/تست دستگاه و CI) بعد از گیت‌های مرتبط و تأیید صریح مالک؛ سپس B09-02.

## ۱. تصمیم معماری پیشنهادی (ADR-B09-01)

| گزینه | ارزیابی |
|---|---|
| WebView اختصاصی + asset محلی همراه app | انتخاب موبایل: موتور HTML5/SVG موجود حفظ، آفلاین بعد از launch ممکن، شبکه مستقیم و توکن لازم نیست؛ هزینه bridge/isolated storage/device tests. |
| iframe از origin استاتیک اختصاصی بدون session/cookies | انتخاب وب: همان artifact، parent IAM و network؛ isolation و CSP، آفلاین فقط اگر secure host storage و سیاست تأیید شوند. |
| GitHub Pages / remote URL در WebView | رد برای استفاده بالینی؛ artifact/release قابل تغییر، سطح حمله bridge و داده کودک، کنترل نسخه و فروشگاه کافی نیست. |
| بازنویسی هر بازی به React Native یا Unity | رد برای فاز فعلی: دو runtime/metric semantics و هزینه نگهداری؛ در صورت محدودیت اثبات‌شده WebView بعد از review بازنگری. |

بانک بازی‌ها مسئول قواعد بازی، تصویر، input و محاسبه محلی و metadata توصیفی است. آراما مسئول IAM/CARE، registry/release، prescription، schedule، quota، consent، launch، persistence، report validation، analysis، notification و audit است. **تنها backend اختیار صدور مجوز و ذخیره گزارش رسمی دارد**؛ client و JavaScript حتی پس از validation قابل جعل‌اند. اپ کلینیک در این فاز هیچ دسترسی بالینی تازه نمی‌گیرد. کاردرمانگر در اپ موجود (مطب مستقل یا عضو مجاز کلینیک) تجویز/گزارش؛ اپ بیمار/همراه فقط projection و runtime یک جلسه. محیط demo بانک مستقل فقط synthetic.

```mermaid
flowchart LR
 T[اپ کاردرمانگر] -->|IAM + context| B[Arama API / CARE / Game module]
 B --> D[(PostgreSQL scoped + RLS)]
 B --> O[Outbox / reminders]
 P[اپ بیمار یا همراه] -->|احراز + grant + reserve| B
 P --> H[Host controller و queue امن]
 H -->|init محدود| W[موتور child-only ایزوله]
 W -->|event / checkpoint / deliver| H
 H -->|ارسال مجدد idempotent| B
 B -->|ACK بعد از commit| H
 R[ریپو مستقل بازی ها] --> C[CI build / بررسی / امضا]
 C -->|artifact bundled| W
 C -->|manifest و version metadata| B
```

## ۲. تطبیق اثبات‌شده با بانک (نه ادعای قابلیت جدید)

خوانده شد: AGENTS، README، docs/contract.md، docs/program.md، docs/design.md، سه مستند/پیکربندی و source `src/{app,sdk,program,panels,garden,trail,lights}.js` و build.py. در آراما: B02/Dها، B03 مجوز، M003/M005/M018/M033، controller/service فعلی IAM، app manifests. repository مستقل بدون تغییر.

| یافته واقعی در pinned upstream | تصمیم adapter |
|---|---|
| SDK 1.0: host.assignments, emit, deliver؛ `app.js validate` exact root & nested keys، IDs 1…80، null sessionId مجاز برای generator، allowedLevels مرتب، range سطح ۱…۳، ۱۰…۹۰۰s، ۱…۱۰۰ کوشش | host مقدارهای grant-derived و session ID اجباری غیرnull دهد؛ فقط aliasهای تصادفی وابسته به همان launch (بدون IDs واقعی یا توکن)، read-only؛ ترتیب و cross-validation جدا از schema. |
| SDK 2.0: programContext و programs.receive با revision؛ `checkVersion` min/max/locked، config/appearance، overrides؛ schedule/role/quota در db محلی، date/zone دستگاه، task ID محلی، هدف تکی | دریافت نسخه برای سازگاری standalone است؛ در host واقعی **به این API برای مجوز اتکا نشود**. یک slot قطعی و یک config effective از سرور؛ adapter برای v2 runner policy (appearance، down، response، break، stage) بدون portal و تغییر db برنامه یا goal. چند goal در CARE linkage سرور، نه اجبار به فیلد goalId upstream. |
| classic حتی با host، namespace localStorage و UI history دارد؛ `AramaSDK.launch`, mock, reports, programs.enter قابل فراخوانی هستند؛ build.py نمونه/portal/report/therapist را در پنج خروجی فعلی دارد | artifact فعلی **demo و ممنوع در محیط بالینی**؛ child-only build جدا از source، نه پنهان‌کردن دکمه؛ حذف planner/mock/demo/تاریخچه/print/export و browser storage مسیر کلاسیک و v2؛ no fallback. |
| SDK sync: Promise.race 15s، ACK دقیق sessionId؛ event trialCompleted/sessionCompleted حاوی payload زیاد و تکراری؛ snapshot حدود هر ثانیه و lifecycle | host shim events را به پیام کوتاه تبدیل کند؛ checkpoint محدود cumulative و queue میزبان، submit فقط از deliver، ACK بعد commit سرور؛ timeout منجر به queue و retry نه موفقیت کاذب. |
| game module versions در source: garden/trail/lights هر سه 1.1.0؛ samples/*.json همگی schema 1.0 و gameVersion 1.0.0؛ docs بازی‌ها عنوان 1.0.0 | نمونه تاریخی فقط برای regression نسخه قدیمی. release 1.1.0 تازه باید fixture موفق/خطا/ناقص/pause/accessibility بسازد؛ نسخه runner/report و metric dictionary مستقل از نسخه بازی. هیچ reinterpretation تاریخی. |

بازسازی واقعی دو بار از `git archive` در temp مستقل با Python و مقایسه byte-to-byte با فایل‌های tracked:

| demo artifact | SHA-256 (نه signed release) |
|---|---|
| garden.html | 44a104b3c6a4ad341a9683231c5e5251c1b3e511adc2f5c0c8ba9ecc14bc18bb |
| trail.html | a6b5b2e16bb7c313e510c4ae0e630571128714eb7946fa8a6142b5c580b9436f |
| lights.html | 53ccac1c326a33a0e0dd94d3af8e950c831ea9fdc18c81734c57f33f8516cd38 |
| arama.html | c4fe2c96c530bb9b1c9872a57b14bfc49ce87d2367e54a6f8c9bce98c6a54d9d |
| therapy.html | 98f4f077a932044a4379f662721a1f062162e7bca68b572e0f4b4ff9c55ea3e1 |

این فقط reproducibility پنج بسته demo از snapshot است؛ نه artifact child-only، signing، licence review، دستگاه یا pipeline deployment. مخزن بازی دست‌نخورده بماند تا تغییر upstream در مرحله مجاز.

## ۳. قرارداد بسته و registry نسخه‌دار

`GameDefinition` دارای gameId پایدار lowercase، عنوان/مهارت/راهنمای FA/EN، تعریف محدودیت بالینی؛ `GameRelease` immutable با gameVersion semver، sourceCommit، runnerVersion، supported bridge versions، report schema و metric/config descriptor version، hash artifact دقیق، app build compatibility (Android/iOS/web)، provenance/signature، review IDs، safe preview asset. گزینه child-only لازم و نه hash demo. Lifecycle: candidate → verified → approved → active → disabled/retired؛ rollback = انتخاب نسخه قبلی approved و نصب‌شده، نه بازنویسی release یا downgrade ناشناخته. انتشار/فعال‌سازی دو action جدا با separation of duties و audit؛ default disabled. disable فوری برای grant جدید؛ critical deny active/resume و revoke که queue امن طبق §۶ رفتار کند؛ release قدیمی برای خواندن داده تاریخی باقی می‌ماند حتی اگر executable retired شود.

[fixture کاتالوگ سه بازی](fixtures/b09-01/catalog.design.json) هر سه candidate و childArtifact=null، هیچ releaseId اجرایی ندارد. form descriptors فقط نوع number/integer/boolean/enum/array/object محدود، label، range/step/unit/default/owner، schema بسته بدون script/HTML/custom callback، field controls generic. محدودیت‌های بین فیلد (start ∈ allowedLevels مرتب/unique، fixed یا adaptive، cap و stage، down ≤ success، minSeconds ≤ duration، minimum ≤ attemptCap، override فقط speed/target/complexity/stimuli داخل محدوده) توسط validator ثبت‌شده server دوباره اعمال شوند. تنظیمات پایه `difficultyConfig` ۱۱ فیلد actual؛ appearance مشترک و قواعد v2 candidate در این fixture محدود هستند؛ voice و موسیقی فایل کاربر در نسخه نخست بسته تا رفتار local-only مجاز بررسی شود. ترجیح دسترس‌پذیری غیر درمانی مثل reducedMotion/زبان، رنگ/تم فقط در allowlist، تنظیم حساسیت، target/time/showMs، راهنما و مکث فقط طبق prescription و safety policy؛ نه اختیار فراگیر child.

**افزودن بازی چهارم:** module + metadata/config & metric manifest + بسته verified در repo مستقل؛ form/report generic با descriptors ثابت، schema validator dynamic بدون per-game table. تغییر semantic مشترک یا قیود محاسباتی جدید نیاز به extension contract/validator reviewed و نسخه جدید دارد؛ اجرای arbitrary code سمت سرور از manifest ممنوع. بازی جدید کد app update لازم دارد اما بدون تغییر مدل مشترک/route/فرم، در صورت سازگاری؛ registry تنها نصب‌شده‌ها را فعال کند.

## ۴. مدل منطقی افزایشی CARE و مرزهای داده

هسته فعلی `patient_subject/patient_record`, `patient_access_grant/patient_grant_scope`, `actor_context`, `care_case`, `clinical_goal/goal_assessment`, `treatment_plan/plan_revision`, `prescription_item/exercise_occurrence/outcome_record` را حفظ کنید. نام‌ها طراحی‌اند؛ migration فعلی M033، شماره M034 فقط candidate بعد از بازبینی head و گیت. هیچ تغییر Dهای مصوب.

| موجودیت پیشنهادی | رابطه/قیود غیرقابل دورزدن |
|---|---|
| game_definition, game_release, game_release_event | global metadata بدون PHI؛ unique(game_id,game_version) برای model release؛ artifact فرزند برحسب platform/build revision با digest یکتا و immutable، بدون تعویض بایت تحت همان build revision؛ immutable schema/metrics, append-only activation/review؛ release key pinned به tuple digest. نقش registry مستقل از O/M/T پیش‌فرض. |
| game_program | workspace+case+record (subject از record)، optional treatment_plan link با FK مرکب case؛ برنامه مستقل یک بیمار را می‌توان چند دوره ساخت؛ اگر به CARE plan وصل است revision منتشر/فعال مورد نیاز برای launch. |
| game_prescription, game_prescription_revision | workspace+program+case+record؛ یک بازی در هر تجویز، چند تجویز برای برنامه؛ stable ID، immutable revision، state draft/active/stopped/ended/replaced، optimistic revision و effective date. release و schema hash، effective config & purpose با version، schedule و quota؛ notes private جدا از published DTO. تمدید نسخه جدید همان تجویز و سهمیه تجمعی، جایگزین تجویز جدید فقط با تصمیم صریح T و audit، بدون reset پنهان. |
| game_prescription_goal | join revision→clinical_goal با FK workspace/case؛ چند هدف؛ goal موجود و مجاز، goal snapshot/نسخه خوانا؛ هیچ تغییر خودکار goal_assessment. |
| game_slot | unique(prescription_id,revision,local_date,ordinal)، window UTC resolved، timezone و offset و required و reason، make-up lineage، append-only state events؛ جلسه آزاد/test خارج scope P0 مگر نوع مصوب و آزمایش T بدون پرونده واقعی/سهمیه بیمار. |
| game_launch_grant / game_session | UUID server-issued؛ یک مصرف و یک session per grant، scope actor/context/record و entitlement revision، slot/reservation، pinned assignment/release/settings digest، issued/not-before/expires/deadline؛ server state lifecycle و quota. منع active concurrent per prescription/record طبق policy؛ lock order workspace→prescription→slot→session، cap شمارش reservation فعال + consumed؛ time/expiry worker. |
| game_report / game_trial / game_metric | unique sessionId (و FK مرکب workspace/session)، canonical digest، immutable normalized report/validation flags، trials unique(session,index)، typed metric allowlist/definition version & provenance، per-report server timestamps و late/conflict reason؛ raw جدا و disabled پیش‌فرض، آتی encrypted limited TTL. correction append-only adjudication از T، بدون overwrite raw یا خودکار goal. |
| game_feedback / game_adherence_projection | linkage case/report/session/goal، author/visibility/private/share و revision مطابق CARE؛ P/G projection کمینه، aggregates versioned rebuildable، denominator معتبر، invalid/quarantine جدا. |
| reminder/outbox/audit/operation existing | استفاده از COM/OPS با source/version/slot ثابت، RLS and audit actor/actions/reason/digest؛ بدون PHI/raw در log و notification lock screen. |

هر table حساس FORCE RLS و deny-by-default، indexed scoped FKها؛ runtime existing restricted dispatch, no direct table ACL، repository/service typed explicit DTO. cross-tenant mismatch حتی اگر subject یکسان در دو workspace، شناسه parent از session/grant server نه payload. read scope معادل B03 و guardهای archived/revoke/team relation. transaction atomic برای entitlement revalidate + quota reserve + launch، و report + trials/metrics + slot projection + audit + outbox و operation record؛ fail → rollback کامل. از یک occurrence موجود (unique per day) برای چند نوبت بازی استفاده نشود؛ فقط linkage اختیاری و نتیجه CARE با تصمیم درمانگر.

### ۴.۱ مجوز پیشنهادی (همه deny تا B09-02 واقعاً تعریف شود)

| action | P | G | T | R/M/F/O | شرط |
|---|---|---|---|---|---|
| game.catalog.read | — | — | ✓ | — | T دارای context و catalog permission؛ metadata غیرحساس. بیمار فقط بازی تجویزشده. |
| game.prescription.read_clinical/write/publish/stop/renew/end | — | — | ✓ | — | T فعال در team پرونده + اختیار صریح clinical/plan، scope workspace + case؛ تنظیم/هدف و notes private. |
| game.prescription.published.read / game.schedule.read | S | G | ✓ | — | grant action دقیق، published, record/subject فعال؛ P/G بدون draft/private. |
| game.session.launch / resume / checkpoint / submit | S | G | — | — | P verified یا G معتبر برای همان record + action grant و consent؛ request context، revalidation online برای start و submit؛ G نقش خودش را دارد، impersonate ممنوع. |
| game.report.clinical.read / metrics.read / feedback.write / share.manage | — | — | ✓ | — | عضو case و permission بالینی و visibility/author؛ payload دانلود raw جدا و default deny. |
| game.progress.shared.read | S | G | ✓ | — | permitted projection scoped subject/record؛ partner users/clinic admin raw deny. |
| game.release.review/publish/disable | — | — | — | — | capability مجزا به actor عملیاتی تعیین‌شده، no automatic role mapping؛ reviewer و publisher جدا. |

S/G همان الگوی B03: self یا grant caregiver صریح scope؛ هیچ inheritance از «همان شماره تلفن»، therapist در clinic دیگر، یا مدیریت کلینیک/اپراتور. T بیمار مستقل فقط از workspace مطب خود، همان T در کلینیک فقط case فعال کلینیک. service jobs فقط action/service-account مجاز با audit. Denials: anonymous/unverified/revoked/wrong role/archived/cross-case/cross-tenant، no existence leak (404 برای scope دیگر طبق قرارداد موجود). جلوگیری از self-grant.

### ۴.۲ API پیشنهادی، نه مسیر executable

هم‌راستا با `IamController.scoped` و `IamService.scoped`: auth bearer native / cookie+CSRF web مطابق IAM، `X-Context-Id`، UUID Idempotency-Key، If-Match quoted revision، page cursor/limit ≤100. هویت از request credential/context، نه body. پیکربندی nested strict, unknown rejected; safe generic schema + semantic validation و explicit DTO؛ error code پایدار/بدون secret/PHI. تغییر 400/409/412/404/401/403 و retry semantics به قرارداد موجود وفادار.

| مرحله | مسیر candidate | ورودی و خروجی کمینه |
|---|---|---|
| 02 | GET /games ; GET /games/:gameId/releases | metadata/approved compatible version descriptors، filter و pagination؛ بدون artifact URL arbitrary. |
| 02 | GET/POST /cases/:id/game-programs ; GET/POST /game-programs/:id/prescriptions | T فقط؛ case از parent و goalIds مجاز؛ draft validation, typed form descriptor, revision. |
| 02 | PATCH /game-prescriptions/:id/draft ; POST /game-prescriptions/:id/{publish,stop,renew,end} | If-Match، immutable revision جدید، effective date و reason، conflict refetch؛ never overwrite. |
| 02 | GET /records/:id/game-prescriptions | projection P/G/T برحسب permission؛ فقط published برای P/G. |
| 03 | GET /records/:id/game-schedule?from=&to= | slots و state و eligibility، server timezone/now، bounded date window. |
| 03 | POST /game-slots/:id/launch | expected revision + installed release compatibility؛ quota/reserve & snapshot، server sessionId/opaque grant ref فقط در host، config digest و expiry؛ P/G. |
| 03 | POST /game-sessions/:id/{start,pause,resume,abandon} | monotonic event sequence/correlation، server revalidate و idempotency؛ توقف offline به صورت pending، no new grant offline. |
| 04 | POST /game-sessions/:id/report | normalized report + grant binding host؛ ACK فقط durable commit، retry یکسان، different digest conflict؛ no arbitrary patientId. checkpoint host-local، نه endpoint عمومی. |
| 07 | GET /records/:id/game-progress ; GET /game-sessions/:id/report ; GET /game-prescriptions/:id/adherence ; POST /game-sessions/:id/feedback | views typed + pagination + filters game/goal/date/settings; T clinical vs P/G minimal shared، append revised feedback. |
| 02/08 | registry admin release candidate/review/activate/disable/rollback commands در scope جدا | هیچ global action به context درمانی نمی‌دهیم؛ امضا/verification و reviewer ID، audit؛ فقط نسخه نصب‌شده. |

متن endpoint با implementation بعد از review نهایی می‌شود؛ raw upload/download، free play، export، انتشار بالینی یا خودکار تشخیص خارج scope. Operation-journal/recover scoped برای lost result در mutations طبق زیرساخت موجود.

## ۵. برنامه، quota، grant و lifecycle

- بازه inclusive local date، timezone IANA workspace/revision و week شنبه، weekly از روز شروع، weekdays canonical ISO 1…7 (adapter JS Sunday=0 mapping)، dates custom و استراحت مقدم. window local non-overnight؛ به UTC resolve با offset. DST ambiguous/nonexistent → reject draft یا explicit disambiguation مورد تایید، نه انتخاب مخفی. سرور زمان معتبر؛ device clock فقط diagnostic. سقف طراحی ۲ سال و ۱۲ slot/day upstream؛ generation window bounded و unique stable IDs. تکمیل/لغو/جبران از history حذف نشود؛ makeup replacement link و denominator یک بار.
- session quotas 0=بدون سقف تجویزی daily/weekly/total؛ 0 به معنای bypass slot/date/gap/duration/attempt technical cap نیست. count active reservations + consumed در transaction، actual start consumes even if partial؛ grant رزرو شده ولی never-started پس از expiry و grace آزاد، audit؛ عدم اثبات start در offline با safety default مصرف تا adjudication از سهمیه جلوگیری می‌کند. cap روز/هفته به local date سرور به هنگام reserve معتبر؛ session با پایان خارج window فقط تا deadline سیاست مصوب. min interval از پایان آخرین session non-test. quota جدید فقط replacement explicit نه renew.
- launch online: eligible active record/relation/consent + release installed/registry active + revision/window/required slot & cap + no conflict؛ server grant + session رزرو؛ child readiness قبل start؛ start server acknowledged پیش از شروع input؛ اگر اتصال قطع پیش از start، شروع نکند. پس از start، pause محلی safety حتی اگر canPause=false برای interruption، resume فقط تا deadline و policy grant؛ cancel/change role/revoke on next contact invalidates؛ عدم امکان چک revoke بی‌درنگ offline limitation ثبت، lease کوتاه و stop on expiry؛ policy duration/recheck TBD.
- state: reserved → started ↔ paused → completed_pending | partial_pending | expired_pending → accepted | rejected | quarantined. slot planned/running/complete/partial/missed/cancelled/deferred جدا از validation state؛ complete فقط server-recomputed از reason limit/timeout، minSeconds/minimum/pass، partial exit/interrupted، no inferred success for no answer. reservation expired never-started → released و slot planned اگر window باز؛ cancelled/closed history؛ هیچ final accepted به client event صرف.
- تغییر config فعال در session جاری ممنوع؛ revision جدید برای future slot؛ تسویه جلسه پین‌شده فقط با سیاست explicit و revalidate. در revoke/disable security-critical شروع/ادامه/ارسال به record ممنوع و pending quarantine با policy، نه overwrite یا attach به subject دیگر.

## ۶. Bridge و گزارش، صف آفلاین و اعتماد

[legacy config schema/example](fixtures/b09-01/legacy-launch-config.schema.json)، [child→host envelope draft](fixtures/b09-01/child-to-host-envelope.schema.json)، [host→child envelope draft](fixtures/b09-01/host-to-child-envelope.schema.json) و [minimal normalized report draft](fixtures/b09-01/normalized-report.schema.json). اینها fixture طراحی با شناسه‌های مصنوعی و digest های نمونه هستند، نه validator runtime. Hash با canonical JSON (پیشنهاد JCS/RFC8785؛ library و تست cross-language لازم)، SHA-256، reject duplicate keys/non-finite/depth/bytes پیش از parse/recanonicalization؛ security از server auth/lease و host boundary نه hash/nonce کودک. candidate cap bridge 256 KiB برای normalized DTO، depth 16، 100 trial، schema per-version و rate burst محدود (مثلاً 30 پیام/s، checkpoint ≤1/s بجز lifecycle؛ measured و reviewed قبل runtime). برای raw حجیم در این فاز قابلیت غیرفعال؛ آینده schema/consent/حجم/rate و ذخیره مجزا. no network URL/JS string/eval/unknown message. nonce تصادفی per-instance correlation و sessionId/seq/messageId dedupe؛ replay exact same message response، conflicting replay deny. native/auth token، workspace/record IDs واقعی، cookie، مسیر فایل و clinical notes به موتور تحویل نشوند.

**handshake**:
1. host local verifies artifact hash against embedded signed manifest, installed version + server negotiation؛ فقط release مورد تایید. host state NEW → VERIFIED.
2. ایجاد one-session isolated runtime و کانال typed. Host→child bootstrap با public session alias/nonce و protocol expectation، child `ready` (gameId/version/artifact claimed؛ host own hash مرجع است)، origin/source/frame و instance match.
3. host→child INIT typed data (legacy allowlist single-assignment config + immutable v2 runner rules sandbox adapter + bounds و descriptor/hash)، child `initAccepted` echo digest. child نمی‌تواند grant یا role ایجاد کند؛ grantRef و authorization فقط host. Host calls server start, sends START only on acceptance. handshake timeout/error → close/release appropriate reservation.
4. `event` کوتاه typed و activeMs (telemetry), never full report from event. Only READY→INIT_ACCEPTED→STARTED→PAUSED/FINISHED؛ host→child PAUSE/RESUME/EXIT یا revoke stops، no unrestricted eval. `checkpoint` normalized cumulative partial (reason interrupted)؛ host append/replace checkpoint only if increasing sequence/context, crash recovers last accepted, do not fabricate attempt or replay game after restart. `deliver` sealed final report once; no second distinct final after finish.
5. Host validates message & content and writes encrypted persistent queue **before** upload, authenticates only using existing IAM in host ← server. On durable success return exact SDK `{ack: sessionId}` through response bound to messageId/instance; never ACK for local enqueue alone. Timeout 15s current SDK; native queue still owns delivery after JS destruction, retry returns same ACK only if current scoped server reauthorization passes. Local status distinguish saved-pending/uploaded/rejected/quarantine. No fallback mock ACK.

**Android**: dedicated non-exported WebView, packaged asset served by pinned local origin via WebViewAssetLoader or verified equivalent, origin-specific AndroidX WebMessageListener/channel + main-frame check; check compatibility API and RN 0.81 actual min/target. Reject all navigation/new windows/download/anchors/file/content/untrusted iframe; WebView no network (validated local assets only), no arbitrary permissions/camera/mic/geolocation/clipboard/file picker, file URL universal access disabled, debug off release; CSP built without inline handler arbitrary injection (upstream currently inline, refactor child artifact; do not merely add unsafe-inline/eval). disable unused bridge methods; don't rely on WebView.getUrl or global addJavascriptInterface. Close/destroy/reset isolated memory on account/context/revoke; no shared app WebView cookie/DOM persistence. iOS WKWebView nonpersistent store, message handler and frame/securityOrigin validation, navigation restrictions, scoped channel; actual test only if supported target, no promise of readiness.

**Web**: immutable static dedicated origin different from app/API, no cookies/credential storage/analytics or user-provided content. iframe sandbox limited to scripts + origin only if truly cross-origin, no top-nav/popup/forms/download, strict frame-ancestors and CSP default deny/network/connect disabled except packaged immutable static assets; parent validates e.source === exact frame.contentWindow, exact expected origin, fresh nonce and MessageChannel instance, reset on any load/navigation; send no data with wildcard. If isolated origin and CSP cannot be verified, web runtime disabled pending review. Host retains auth and only authorized API. No service worker or unrestricted postMessage in runtime; do not cache PHI in browser SW. Web offline persistent encrypted queue disabled until secure host store and device/browser review.

**Queue**: host storage key bound to app installation + authenticated account/context/record/session (not engine localStorage or IndexedDB demo); AEAD with per-entry nonce and associated scope/version/hash, native key store/Keychain, atomic journal and byte/entry limits, startup retry/connect/manual with backoff and server auth recheck. If queue storage full/locked key/unavailable no new launch, stop safely and explicit unsaved/pending status, no plaintext fallback. On logout/switch clear UI immediately and revoke access to previous partition; retention/purge vs quarantined pending only after owner/clinical/legal policy; no background delivery with new account, reauth original actor/context and grant. Offline lease/revoke delay and grace must be approved. Host pending data never shown to different account. Retry after response lost: unique sessionId + server-normalized digest within verified scope, identical → same result/ACK, mismatch 409 & bounded audit/triage; no raw in logs. First report after revoke reject/quarantine subject no attach; even duplicate ACK reauthorize to avoid leak. Validate authoritative release/assignmentRevision/config digest/grant/deadline/window/cap/session association and all numeric bounds; index contiguous, trial times nonoverlap, no RT outside interval, statuses/partial final, level and effective config allowed, renderer telemetry reason independently assessed. Host adapter may normalize omission of unsupported raw fields, server refuses unknown fields; no client-supplied completion/reward/clinical assessment accepted.

**Version compatibility**:
- upstream v1 schema 1.0 flat, no schedule/goal/revision; historical reports only ingest into controlled synthetic compatibility fixture (not import actual history). adapter maps authorized launch context to canonical session; absent fields marked unavailable, report cannot self-select patient.
- upstream program v2 schema 2.0 adds program/assignmentVersion/scheduledSessionId/goalId/prescription/breaks/appearance/completion. Map known keys and verify compatibility with snapshot; local IDs, calculated reward/completion and role are untrusted; no `programContext` from child. v2-specific rule patch needs fresh tests and formal adapter version. No accept-all nested objects; type-based adapter with rejection for unrecognized version/key. Keep historical normalized semantics without recalculation under new release.
- normalized DTO 1.0-draft distinct from runner and bridge. metric dictionary and provenance stored with release. JSON fixture intentionally has no real digest/grant; validation harness does not implement native, server auth, schema for final v2 adapter or cryptography.

## ۷. گزارش توصیفی، UI و اعتبار بالینی

| بازی | مثال شاخص و واحد | شرط/محدودیت |
|---|---|---|
| garden | selectionMs/dragMs ms، dropError/length/meanDeviation logical canvas-unit، placementPct %، selected/wrongBasket/outside bool | wrong first selection ممکن است drag metrics نداشته باشد؛ null، نه 0؛ target/layout/color/device اثر دارد. |
| trail | exits/lifts/stops count، outMs ms، meanDev/maxDev canvas-unit، insidePct sampled length %، speed canvas-unit/s، speedSD sample SD | accepted samples only، محاسبه distance نه cm واقعی، نرخ sampling و width/level. stops تخمین نه مشاهده مستقیم. |
| lights | length/correct/wrongOrder/wrongChoice/unanswered/early count، missing multiset، responseMs array ms | تکرار در sequence مجاز؛ missing ≠ تشخیص فراموشی، RT از recall نه نمایش؛ array timeline فقط مجاز T. |

Common summary: n all, ok/error/none, successPct=100*ok/(ok+error) یا null، RT با همه finite حتی trial interrupted (SDK فعلی)، mean/median/sample SD (n≥2)، hints/retries و level counts. Server recompute summary from normalized trials، completion/adherence/reward جدا؛ متریک اختصاصی اگر raw/layout/sequence مصوب در دسترس نیست **engine-reported/unverified**، نه «server-recomputed» یا proof. فرمول‌ها با expert fixtures و بررسی observation اعتبارسنجی شوند؛ در سیاست فعلی raw ذخیره نشده، API clinical فقط metric/provenance. در آینده اگر متخصص/مالک نیاز raw را تایید کردند، narrow consent و short TTL و independent review؛ recompute where evidence permitted. هر missing null، n و denominator/units/definition version همراه chart. comparability key gameVersion/metric version/effective settings/level/dose/assistance/input & viewport/context؛ mismatch label and no direct delta; longitudinal only scoped patient, no normative leaderboard, no treatment outcome or automatic assessment. Adherence required due non-cancelled/superseded slots complete/(complete+partial+missed)، optional/free/test/future/invalid separately، invalid review not excluded silently from due denominator; zero null. Late/makeup policy branch explicit; منع denominator دو بار. پاداش participation فقط و بدون تنبیه، نه diagnosis یا توصیه پزشکی.

UX planned T: case→بازی‌های مرتبط/مهارت/محدودیت→multi choose→فرم generic + هدف چندگانه + schedule preview + fixed/adaptive bounds→draft/publish→timeline/stop/renew→analytics + note/linkage. P/G: Today/week→eligible game card→start/limit from server→child runtime با بزرگ‌نمایی/FA RTL و کاهش حرکت/contrast/دکمه خروج→pending delivery/positive progress؛ no raw/clinician notes، no editing dose. R/M/F/O بدون game data. reminders از COM outbox فقط eligible records/consent و notification generic; D12 provider واقعی جدا. مرور usability/accessibility برای کودک/والد و متخصص با دستگاه هدف لازم است.

## ۸. تهدیدها و تست‌های پذیرش مرحله بعد

| ID | خطر / کنترل | شاهد لازم فراتر از design |
|---|---|---|
| TH-01 | IDOR/cross-tenant/duplicate subject; scoped composite FKs + deny/RLS | real PG role matrix T private/clinic, P/G revoked, R/M/F/O denied؛ read/write/retry، 404 cross scope. |
| TH-02 | artifact tamper/downgrade/demo; signed release & local hash/disabled defaults | reproducible child-only three builds، absence of mock/samples/storage/portal/export، bad hash and old app denied، signing chain review. |
| TH-03 | bridge/token leak/XSS/frame/navigation; exact origin/frame/source/nonce channel | actual Android and web tests; canary unknown/iframe/nav/clipboard, payload/nonce/seq/ready negotiation; no token or native APIs escape. |
| TH-04 | concurrent start, replay, wrong revision, adaptive tamper, clock/offline | PG transactions and race across devices, expired grant/same-key different request/different digest; fixture/real device lifecycle. |
| TH-05 | storage, logout/shared device/theft, report lost, ack fake | key unavailable, storage full, crash before/after enqueue, network drop & lost ACK, switch user/revoke, no plaintext. |
| TH-06 | overcollection/raw/notes/log/retention/consent/child | projection tests, privacy review, deletion + backups policy/runbook, audit without payload, access guardian. |
| TH-07 | false clinical claims / biased data | clinical reviewer signs metric definitions/evidence/version/limitations; device variation, nulls, comparable cohorts; no automatic clinical decision. |
| TH-08 | DoS/invalid payload/replay and long soak | parser limits, rate, retry backoff, malformed/deep JSON, worker load/recovery/soak, monitoring without sensitive logs. |

### Release and mobile store policy

Default build-bundled HTML/JS; no remote executable game updates. Release pipeline proposed: pin reviewed upstream commit → verify licensed assets and provenance/SBOM (including native bridge) → produce child-only artifact no demo → two clean builds & SHA equality → run worker/bridge/device/browser suites → sign manifest in controlled CI with independent key/review, pin trust key and support key rotation → bundle app via store/app release process → registry activate only compatible attested artifact, gradual enable flag default off → monitor no PHI, disable/rollback to installed approved version; retain immutable history. Android release APK/AAB signing key provenance separate; iOS review if applicable. No signed artifact created today.

Official documentation reviewed in this turn (for design, not legal/store approval):
- Apple [App Review Guidelines 2.5.2/4.7](https://developer.apple.com/app-store/review/guidelines/) and [13 Nov 2025 clarification](https://developer.apple.com/news/?id=ey6d8onl): HTML5/JS mini-games subject to conditions; non-embedded software native API exposure restricted. Re-check live policy at submission; 2.5.14 and privacy sections also require review of consent and visible input recording indication.
- Google [Device and Network Abuse](https://support.google.com/googleplay/android-developer/answer/16559646): app updates and executable code constrained, interpreted code still subject to policy; unsafe/untrusted WebView bridges prohibited. [Android bridge risk](https://developer.android.com/privacy-and-security/risks/insecure-webview-native-bridges) and [native API bridge](https://developer.android.com/develop/ui/views/layout/webapps/native-api-access-jsbridge) explain frame/origin verification limitations of legacy bridge. Static bundling conservative choice, not guarantee of approval.

### Open policy and decision gates (not owner-approved rules)

| ID | تصمیم لازم | عدم تصمیم |
|---|---|---|
| BG-P01 | بازار/سن و رضایت کودک/guardian + evidence & withdrawal در D03/D07 | no real access or pilot; independent legal/clinical review. |
| BG-P02 | retention/deletion، encrypted native storage/backup، raw data necessity, access and purge/hold | raw disabled; no real data; no arbitrary day-count from upstream. |
| BG-P03 | offline lease/deadline, permissible pause/resume, late submission/reconciliation/quarantine, quota adjudication | online start only; fail closed; no real offline use before policy. |
| BG-P04 | clinical reviewers/definitions/limits, supported accessibility, supported device/OS, provider policy | no clinical release, no voice/music file or child claim. |
| BG-P05 | registry publisher/reviewer, key trust, artifact provenance + CI/store evidence | candidates disabled; no production. |
| BG-P06 | policy for comparison/goal/share, age-appropriate reward, reminder provider + data minimization | limited synthetic design, no automatic assessment. |

## ۹. شواهد و وضعیت تحویل

- offline harness [check_design.py](fixtures/b09-01/check_design.py): Python jsonschema 4.26.0، Node 24.24.0، **۹/۹ PASS**. Draft202012 schema shape، config generic three + واقعی upstream pure validate via isolated VM (نه UI)، unknown/range/non-null session/ordered cross-field، sample old version mismatch + upstream summary exact، unknown bridge/version/extra، shape host-to-child (no token/free eval/ACK when pending)، proposed report shape and rejects wrong session/revision/gameVersion/level/order/cap/metric/extra, summary partial and empty null. **اینها نمونه طراحی و تست قرارداد محدود‌اند، نه authorization API، گزارش v2 واقعی، native JS bridge، یا E2E.** Fixture oracle intentionally narrow, fixed config only, not production validator. No dependency install or external metadata upload.
- actual build ۵/۵ demo reproducible against pinned tracked files. Independent clinical validation، child-only artifact/release and signing، real native/browser origin & security PoC, IAM/CARE/backend authorization, full metric schemas adapter current and clinical fixtures, real devices & remote CI: **NOT RUN / OPEN**.
- B08 G02…07 همچنان باز؛ PSP/export جدا. B09-01A design evidence قابل بازخوانی تکمیل شد؛ B09-01B و خروج کل B09-01 مشروط. در next task ابتدا گیت‌های مربوطه واقعی، تایید مالک، revalidate head and contract; سپس child-only build و bridge POC مستقل بدون داده و آزمون کامل GAT-08/09 related، هیچ B09-02 یا migration قبل از acceptance.
- برای بازتولید این نوبت از ریشه آراما: `python3 docs/backend/fixtures/b09-01/check_design.py ../repo-arama-game`. دستور baseline build: دو بار `git -C ../repo-arama-game archive 00e5b72 | tar -x -C TEMP_DIR` و `(cd TEMP_DIR && python3 build.py)` سپس cmp با خروجی قبلی و tracked dist. فایل‌های fixture هرگز import در apps/services/production نکنید.


## ۱۰. پیگیری آماده‌سازی B09-01B (۱ ژانویه ۲۰۲۷)

[fixture Chromium و گیت G06](B08-06c-PITR-B09-FIXTURE-EVIDENCE.md): ۲۰/۲۰ check مرورگر loopback/MessageChannel، CSP و حالت lifecycle/replay، ACK صرفاً شبیه‌سازی. **مشاهده محدودیت**: هم-origin sibling به test object کودک دسترسی داشت، بنابراین origin trusted اختصاصی بدون محتوای غیرقابل اعتماد/سایر فریم‌ها یک پیش‌شرط حیاتی است. هیچ موتور یا child-only artifact و endpoint واقعی پیاده نشد. G02…07 و actual native device/CI/root signing/clinical review باز؛ وضعیت خروج B09-01B بدون تغییر. بخش G06 بازیابی رمزنگاری‌شده local target پاس، operational همچنان باز.

## ۱۱. تصمیم مالک و شروع synthetic B09-01B

[B09-01B: خروجی سه موتور و شواهد](B09-01B-CHILD-FIXTURE.md)؛ 01A بدون تغییر تاریخی، draft init اکنون assignmentRevision اجباری. آزمون واقعی دستگاه در B09-08؛ review و گیت‌های امنیت/قرارداد مرتبط پیش از routes همچنان مستقل. هیچ candidate approved و release واقعی.
