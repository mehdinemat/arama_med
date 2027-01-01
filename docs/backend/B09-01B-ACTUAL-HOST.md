# B09-01B — میزبان وب آزمایشی واقعی بانک بازی‌ها

۱ ژانویه ۲۰۲۷؛ **IN PROGRESS / synthetic-only، نه release candidate.** مالک اجرای مرحله بعد در پس‌زمینه را تأیید کرد؛ هیچ تغییر D/واگذاری گیت یا مجوز داده واقعی. این کار ادامهٔ [child fixture](B09-01B-CHILD-FIXTURE.md) است.

## آنچه اکنون وجود دارد

- [pin.json](fixtures/b09-01/actual-host/pin.json): source commit مستقل `cffcd181aa6c38c4eb1d105708b971b8e32fd8b3`، دقیقاً سه artifact و اندازه/SHA-256 سابق. سرور loopback قبل از serve همه bytes را با pin تطبیق می‌دهد و همان bytes بررسی‌شده را در حافظه سرو می‌کند؛ ready echo attestation نیست. repo بازی عمومی و مستقل باقی می‌ماند.
- [session.mjs](fixtures/b09-01/actual-host/session.mjs): session state machine به همراه binding immutable، scope synthetic aliases، fixed single-level/neutral rules، schema بسته، config/revision/artifact digest، ترتیب + عدم تکرار messageId، lifecycle event، validation گزارش/کوچک‌سازی و قیود کوشش/زمان/RT، metric descriptor allowlist و نوع/بازه (از catalog design فقط برای fixture)، terminal reason و digest canonical؛ checkpoint regression، تغییر کوشش تکمیل‌شده و pauseMs غیرمجاز رد می‌شوند. JSON budget پس از structured clone (نه پیش‌پردازش production/DoS). ورودی ناشناخته fail-closed؛ سقف پیام نامعتبر، close during async، تناقض retry→quarantined بدون ACK. no native API.
- [browser.mjs](fixtures/b09-01/actual-host/browser.mjs): میزبان واقعی loopback از origin جدا، sandbox اسکریپت با same-origin نسبت به child نه parent، postMessage فقط source+origin صریح، queue محدود، ابطال پس از load دوم/pagehide/revoke. CSP و عدم ارسال بیرونی در harness. **same-origin childها نسبت به هم isolation نیستند**؛ این معماری برای اجرای fixture تک child است، نه مجوز native یا embedding production.
- ذخیره و تأیید **فقط شبیه‌سازی حافظه**: اولین delivery پاسخ pending/ack=null؛ بعد از اقدام صریح test-only و retry دقیق، ACK مربوط به messageId/session. mismatch قرنطینه، close همه داده حافظه را پاک می‌کند. هیچ database، RLS، ledger، encryption، auth، durable ACK یا اتصال پرونده واقعی وجود ندارد.
- مسیر dedicated صرفاً زیر docs؛ هیچ import به patient/therapist/clinic، native bridge، migration، API route یا تغییر بسته‌های اپ. قفل feature flag واقعی و تعمیم قرارداد در مراحل بعد.

## آزمون و بازتولید

```bash
node docs/backend/fixtures/b09-01/actual-host/test_session.mjs /path/to/arama_game
python docs/backend/fixtures/b09-01/actual-host/test_browser.py /path/to/arama_game --evidence /tmp/arama-host-evidence.json
```

- **۴۸/۴۸ Node unit/replay محلی PASS (۴۶/۴۶ نسخه اول + ۲ آزمون جلوگیری از بازنویسی کوشش/کاهش تعداد کوشش نسبت به checkpoint)** با ۳۸ envelope واقعی آزمون قبلی؛ provenance و schema launch برای همه fixtureها PASS. نمونه‌های رد: source binding (در browser)، nonce، session، version، sequence، duplicate messageId، hash، revision، config/recomputed digest، time/level/RT، metric type/range و raw، conflict/replay، closed during hash، grant خارج synthetic، cycles/Map/depth/oversize و سقف reject. آزمون cross-repo child artifact بازتولیدپذیر و evidence در CI جدا اجرا می‌شوند.
- [workflow مستقل GitHub](https://github.com/mehdinemat/arama_med/actions/workflows/b09-child-host-fixture.yml): checkout pinned public game، build byte check، validator، ۴۸ Node tests، اجرای سه بازی با host حقیقی synthetic (exit)، timeout lights، revoke trail، reload garden؛ خروجی evidence فقط شمارنده/وضعیت synthetic. local Chrome در این محیط موجود نیست؛ [CI 53156446799](https://github.com/mehdinemat/arama_med/actions/runs/53156446799) روی commit d2cbf59: ۴۶/۴۶ Node و **۶/۶ browser PASS**؛ ۶۱ پیام قابل قبول، ۶ پیام نامعتبر داخل child رد و ۹ پیام ambient/foreign رد شده. چهار مسیر finish با ذخیرهٔ شبیه‌سازی، دو مسیر revoke/reload closed بدون ذخیره. [evidence دانلود‌شده](evidence/B09-01B-synthetic-host-browser.json) با SHA-256 `c04e519ec50668bbce816695c0b87ab1641830d9f02b32cabaa4ceb60e573121`. اصلاح تکمیلی checkpoint پس از آن محلی ۴۸/۴۸؛ workflow جدید برای همان مسیرها باید نتیجه دهد.
- تست‌های واقعی گوشی و native پذیرش B09-08؛ گیت G02/G05 و بررسی مستقل security/clinical/provenance پیش از B09-02 همچنان لازم. limitation: origin loopback/رویداد load کنترل navigation کامل پیش از load نیست؛ native interception, signed artifact, isolated runtime, effective server authorization و durable report commit نیازمند طراحی/پیاده‌سازی و بازبینی مستقل هستند. این گزارش‌ها اعتبار بالینی ندارند.

## قدم بعد

پس از تأیید CI آخرین اصلاح: بررسی مستقل source و native isolation plan و provenance؛ تکمیل threat/security gate مرتبط، سپس B09-02 registry/CARE authorization صرفاً synthetic و flag خاموش. دستگاه واقعی همچنان در B09-08. هیچ حکم تکمیل GAT یا اجازه پایلوت.
