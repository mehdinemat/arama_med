# B07-03 — پرداخت بیمار برای کلینیک و مطب مستقل، اتصال COM/FIN/OPS

**تاریخ:** ۳۰ دسامبر ۲۰۲۶. مالک صریحاً پرداخت آنلاین بیمار برای کلینیک و کاردرمانگر مستقل، تعرفه/بیعانه/پرداخت حضوری یا اختیاری و تفکیک مالی را برای نسخه اول تایید کرد و اجرای B07-03 را خواست. مبنا B07-02 در main@e9237dd. این مرحله **فقط synthetic** است؛ درگاه، پذیرنده بانکی، انتقال وجه، تسویه، پیامک، push و انتشار واقعی انجام نشده‌اند.

## ۱. تصمیم مالی تاییدشده و پیاده‌سازی

| موضوع | قرارداد اجرایی |
|---|---|
| مالک وجه | مرز ثابت `workspace_id` نوبت و charge؛ `clinic` یا `private_practice`؛ شعبه (site) در همان workspace. مقصد/مبلغ از سرور، نه ورودی بیمار. مطب نیازی به تعریف کلینیک ندارد. |
| حساب درمانگر مستقل | T فقط مالک همان مطب فعال، هویت حرفه‌ای verified، عضویت/Scope و grant جاری `workspace.configure`؛ استفاده از همان دفتر مالی و policy M020 در tenant مستقل. درمانگر عضو کلینیک دفتر مالی آن را به‌صرف درمانگر بودن نمی‌بیند. |
| حساب کلینیک | M مالک و R/F فقط با grant فعلی همان سایت؛ هیچ مجوز جدید برای کاردرمانگر کلینیکی یا پذیرش بدون اختیار صادر نشده. |
| تعرفه و شروط پرداخت | قیمت نسخه‌دار exact integer و policy opt-in; انتخاب خدمت: حضوری، اختیاری آنلاین، کامل آنلاین، بیعانه ثابت. شرط و تعرفه هنگام ایجاد charge snapshot می‌شوند؛ تغییر امروز روی نوبت موجود اثر نمی‌گذارد. بیعانه تا حد مانده، سپس امکان پرداخت باقی‌مانده. |
| پرداخت | بیمار P با هویت verified و رابطه self و scope دقیق رکورد/سایت و دسترسی جاری agenda، فقط charge خود را می‌بیند؛ با amount/revision معتبر intent می‌سازد. G (همراه) تا تایید مالی جداگانه مجاز نیست. |
| شبیه‌ساز | قصد پرداخت ۱۰ دقیقه‌ای، simulated success/failure صریح؛ تنها در محیط fixture و policy provisioned. stale revision، منقضی، terminal review یا بیش‌پرداخت رد. نتیجه یک intent فقط یک بار در ledger ثبت می‌شود. نتیجه نامشخص فقط retry همان key/intent/context. |
| رسید و برگشت | رسید آنلاین append-only، signed minor، اسم دریافت‌کننده snapshot، refund با مجوز و سقف payment منبع. بدون کارت/شماره حساب یا فیش واقعی. |
| تفکیک صندوق | پرداخت آنلاین در جدول جدا از cash/card_terminal؛ مانده charge از مجموع دقیق هر دو ledger؛ جمع روز صندوق فیزیکی بدون آنلاین. گزارش محدوده زمانی و timezone سایت خالص آنلاین/نقد/کارت را جدا نشان می‌دهد، نه سود و نه تسویه بانکی. |

درگاه واقعی نیازمند انتخاب بازار/واحد پول نهایی، ارائه‌دهنده، فعال‌سازی پذیرندهٔ مجزا برای هر مالک (احراز صلاحیت و مقصد تسویه)، intent provider-bound، webhook امضاشده، dedupe event، reconciliation، refund provider، سیاست کارمزد و خطا، تست sandbox و بازبینی امنیت است. **نباید simulate endpoint به production راه یابد یا با نتیجه‌ای از اپ بیمار وضعیت واقعی پول را ثبت کرد.** IRR فقط واحد نمونه؛ مبلغ عدد صحیح string، نه float. هیچ داده واقعی وارد نشود.

پرداخت از رزرو/حضور مستقل است. mode کامل/بیعانه مبلغ اولیه را مشخص می‌کند؛ هنوز slot-hold، deadline عدم پرداخت/لغو خودکار، شرط الزام قبل شروع درمان یا تعریف جریمه/غیبت به‌طور خودکار اعمال نشده‌اند (D09). نوبت‌های قدیمی خصوصی قبل از M023 backfill نمی‌شوند؛ برای آن‌ها assessment جدا لازم است. نوبت‌های کلینیکی قدیمی default حضوری دارند. سیاست ناموجود/تعرفه ناموجود همچنان needs_policy و fail-closed است.

## ۲. تغییر قرارداد و migration

`services/backend/migrations/023_checkout.sql` (فقط forward، ۳ جدول FORCE RLS جدید و readiness marker B07-03): `synthetic_checkout_terms`، `synthetic_checkout_intent`، `synthetic_checkout_receipt`. trigger خصوصی فقط برای نوبت‌های جدید، snapshot شروط و immutable receipt. تابع narrow `b612_checkout` با allowlist، owner بدون login، API tenant صرفاً EXECUTE. قفل charge برای پرداخت آنلاین و حضوری مشترک، revision و claim در همان تراکنش، ledger مستقل و audit؛ بدون خام‌خوانی جدول/secret. مسیرهای موجود M020 preserve؛ `b609_allowed` فقط برای مالک T مستقل گسترش یافته؛ `b609_charge_view` آنلاین را هم در net لحاظ می‌کند. برای لغو/تغییر مدت، review حفظ می‌شود.

| مسیر (زیر /v1) | کاربرد |
|---|---|
| GET /services/:id/checkout-terms; POST /sites/:id/checkout-terms | شرایط پرداخت خدمت، M/F مجاز یا T مالک مستقل |
| GET /appointments/:id/checkout | charge، مانده، نوع/نام مالک، mode و مبلغ قابل پرداخت، P self یا مالی مجاز |
| GET /appointments/:id/checkout-receipts | رسیدهای آنلاین همان نوبت، صفحه‌بندی |
| POST /appointments/:id/checkout-intents | P self، If-Match، amount اختیاری در mode اختیاری، key |
| POST /checkout-intents/:id/simulate | فقط P همان intent/context، نتیجه آزمایشی صریح، بدون provider |
| POST /checkout-receipts/:id/refund | فقط مالی همان مالک؛ If-Match، مبلغ و علت |
| GET /sites/:id/checkout-list?from=&to= | فهرست chargeهای مالی site در بازه ۳۱ روز، بدون داده بالینی/هویتی |
| GET /sites/:id/checkout-summary?from=&to= | مجموع دریافت/برگشت آنلاین و خالص نقد/کارت بر تاریخ کسب‌وکار سایت |
| GET /me/conversation-cases | P/G/T فقط پرونده جاری با entitlement `conversation.read`؛ DTO فقط id |

قرارداد اجرایی OpenAPI **۱۶۳ عملیات** (۱۵۳ قبلی + ۱۰ جدید)، از AST controller + schema allowlist تولید. B05 تاریخی؛ ۱۱ مسیر expose نشده و ۲ جایگزین همچنان باز. پیگیری عملیات ناشناخته جدید با same-key retry؛ API ops by-key برای checkout جدید هنوز گسترش نیافته.

## ۳. اتصال پنج کلاینت

در `packages/iam-session/src/domain.ts` و `domain-ui.jsx`، پنل synthetic مشترک:
- بیمار P: مشاهده هزینه و مقصد نوبت، intent و simulation موفق/ناموفق، دریافت مجدد مانده و مشاهده رسید آنلاین. G هنوز پرداخت ندارد.
- درمانگر T: تنها وقتی نوع workspace از سرور private_practice است پنل پول/تعرفه/شرط/گزارش/دریافت نقد/کارت و refund آنلاین ظاهر می‌شود. T کلینیکی به COM/CARE scope خود دسترسی دارد، نه مالی کلینیک.
- کلینیک R/M/F: فهرست/خلاصه مالی مجاز همان شعبه، دریافت حضوری، رسید، بازپرداخت آنلاین، صندوق و بستن با revision؛ F به بخش بالینی/رزرو وارد نمی‌شود. قیمت و شروط فقط با مالی مجاز و خدمت مجاز. [تنظیم واقعی سیاست/پذیرنده با admin جدا لازم است.]
- P/G/T: discovery پرونده مجاز، گفت‌وگوی دونفره، انتخاب peer مجاز، پیام متنی و read-mark؛ یادآور نوبت/برنامه با preview، اعلان in-app و preference، T پیگیری پیام/درخواست تغییر وضعیت. R/M: یادآور نوبت و اعلان در مجوز جاری. OPS: refresh hint و پاک‌سازی projection، retry صریح key قبلی.
- حالت demo اولیه آفلاین حفظ شد؛ پنل متصل به معنی اتصال تمام طرح‌های اصلی نیست. فایل واقعی/ضمیمه UI، push/SMS، inbox یکپارچه کامل، تمامی عملیات مالی M020 (اصلاح/adjustment/refund نقدی UI)، تسویه، بیمه، گزارش ترکیبی چندشعبه، دستگاه native و CI remote باقی است. server ACL مرجع تصمیم است؛ هیچ fallback به demo یا داده بالینی ماندگار.

## ۴. شواهد پذیرش

در `services/backend/tests/zz-iam.test.mjs` آزمون checkout دو نوع workspace و F؛ مالک/بیمار self، منع مالی cross-workspace، منع patient refund، grant revoke، mode snapshot، status ناموفق، replay و intent هم‌زمان، net و refund، عدم ثبت آنلاین در صندوق فیزیکی، summary و narrow table access. بخش COM موجود discovery جدید را با P self و منع M می‌آزماید. `packages/iam-session/tests/session.test.mjs`: محفاظت retry context-bound و peer/role. Browser smoke سه نقش با fixture HTTP. نتایج اجرای نهایی در پایین ثبت شده‌اند.

## ۵. گیت مرحله بعد

به‌روزرسانی تصمیم مالک (۳۰ دسامبر ۲۰۲۶): B07-03P و اتصال بانک/PSP واقعی فعلاً تعویق؛ B08-01 محلی با داده مصنوعی، بدون عبور از گیت انتشار، مجاز است. برای پرداخت واقعی ابتدا B07-03P (انتخاب PSP/کشور و طراحی sandbox webhook + settlement)، نه تغییر نام simulation به درگاه. تست دستگاه/launcher/CI، policy واقعی و تأیید امنیت/recovery تولید همچنان گیت انتشار هستند.

### نتیجه اجرا (۳۰ دسامبر ۲۰۲۶)

- PostgreSQL 17.12 disposable + HTTP/HTTPS + Chromium 158: **۷۲/۷۲، ۰ fail، ۰ skip**؛ پوشش wire **۱۶۳/۱۶۳ operation**. اجرای قبلی timeout مسیر قدیمی availability و alias مبهم گزارش داشت؛ alias اصلاح شد، فقط در harness مهلت query از ۲ به حداکثر ۱۰ ثانیه افزایش یافت (default تولید تغییر نکرد) و browser executable فیکس شد.
- OpenAPI generation/drift و Redocly lint پاس؛ client unit ۷/۷؛ session/domain ۱۳/۱۳.
- سه web smoke با Chromium و fixture HTTP mock: P checkout simulate، T گفت‌وگوی متن، R ثبت نقدی و اعلان برای هر سه + role/context/logout؛ همگی پاس.
- build وب بیمار/درمانگر، ۱۴ تست کلینیک و Expo web export پاس.
- typecheck و Metro Android هر دو RN (بیمار/درمانگر) پاس؛ Expo clinic web export و مرورگر پاس، نه دستگاه واقعی. CI remote و GitHub sync باید جدا تأیید شوند.
- این مرحله فقط پنل synthetic و مالی محدود است؛ طرح production و provider-blocking gates را باز نمی‌کند. مالک برای فعال‌سازی پرداخت واقعی/انتشار باید کشور/PSP و سیاست پرداخت الزامی، اختیار همراه و تسویه را تایید کند؛ این موارد مانع آزمون محلی غیرواقعی B08-01 نیستند.
