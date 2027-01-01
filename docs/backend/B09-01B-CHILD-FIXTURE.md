# B09-01B — خروجی اولیه سه موتور بازی و تصمیم زمان‌بندی

۱ ژانویه ۲۰۲۷؛ **IN PROGRESS / synthetic-only، نه release candidate.**

## تصمیم اجرایی مالک

مالک خواسته آزمون دستگاه واقعی پس از مراحل بازی‌ها اجرا شود. G03-device از B08 (DEV-01…08 و UX inventory) و آزمون native بازی‌ها به B09-08 منتقل شده‌اند. هیچ آزمون یا شرط release حذف نشده؛ آزمون خودکار همچنان در هر مرحله. شواهد CI قبلی آراما: backend regression [53152968731](https://github.com/mehdinemat/arama_med/actions/runs/53152968731) PASS، [Android merged 53152974830](https://github.com/mehdinemat/arama_med/actions/runs/53152974830) PASS هر سه اپ. اینها آزمون فیزیکی نیستند. G02، G05 history/security review و سایر گیت‌های مرتبط باز؛ داده واقعی، API/DB/RLS جدید، native embedding و پایلوت مجاز نیستند.

## خروجی مستقل بانک بازی‌ها

[arama_game commit a9f6f88](https://github.com/mehdinemat/arama_game/commit/a9f6f88793f24e07dbc38ae37da9a117b734d7c7) (HEAD آزموده‌شده [cffcd18](https://github.com/mehdinemat/arama_game/commit/cffcd181aa6c38c4eb1d105708b971b8e32fd8b3)، اصلاح locator تست بدون تغییر artifact) شامل:
- `build_child.py` و سه HTML مستقل garden، trail، lights از **موتور واقعی** موجود، gameVersion=1.1.0، runnerVersion=0.1.0-fixture، bridgeVersion=1.0-draft. ۵ خروجی دمو legacy تغییر نکرد.
- `dist/child-fixture-manifest.json` برای اندازه و SHA-256 هر خروجی؛ status=synthetic-only-unreviewed. این hashها در catalog design فعال/approved نشده‌اند. پیام ready echo hash میزبان است، نه attestation.
- `src/child-bridge.js` و `src/child-ui.js`: قبل از bootstrap/init از میزبان تعیین‌شده اجرا نمی‌شود؛ cross-origin loopback 39101→39102، source+origin+nonce+session+sequence، config hash همراه assignmentRevision. فقط fixed single level، محدودیت زمان/کوشش، neutral runner rules و تنظیم دسترس‌پذیری پایه؛ override، adaptive، autoAdvance و sound غیرمجاز رد می‌شوند. pause نسبت به canPause؛ background برای no-pause خاتمه. محدودیت‌های متغیر کامل در B09-03 و نسخه معتبر بعدی.
- گزارش و checkpoint با شناسه opaque، revision، نسخه، hash، timing، trial و metric allowlist؛ raw layout/رشته PHI به میزبان نمی‌رود. retry یک report ثابت با pending/ACK correlation و timeout؛ no durable storage، no backend، no token، no direct network. ACK در fixture به معنی دریافت آزمایشی است، نه commit سرور. revocation پاک‌سازی حافظه و توقف.
- تولید با source section anchors صریح و سخت‌گیر؛ **قبل از candidate واقعی، جداسازی moduleهای shared و review جامع، fuzz/DoS/lifecycle/recovery، native bridge و signature/provenance لازم است**. CSP محدود و hash script inline؛ frame-ancestors در سرور fixture آزمایشی. قابلیت دور زدن با دستکاری محیط محلی موضوع threat model است و گزارش child معتبر بالینی یا مجوز server نیست.

## شواهد و بازتولید

- ۹/۹ `check_design.py` با pinned baseline 00e5b72 (قبل از game commit) PASS؛ init draft اکنون assignmentRevision اجباری است. نمونه‌ها placeholder hash هستند؛ hash واقعی در browser harness محاسبه می‌شود.
- `python docs/backend/fixtures/b09-01/check_child_artifact.py ../repo-arama-game` سه rebuild byte-identical، SHA-256، CSP hash، JS syntax و عدم پنل/ذخیره/دموی legacy PASS.
- `tests/child_fixture.py` اجرای actual game در Chromium، bootstrap جعلی، init اشتباه، child-only، شروع/ورودی/وقفه، checkpoint، گزارش، retry و revoke + محدودیت storage/network. local Chromium نصب نیست و تلاش دریافت browser ناموفق بود. [CI 53154328233](https://github.com/mehdinemat/arama_game/actions/runs/53154328233) ابتدا FAIL به علت locator مبهم role=status در harness (نه مشکل اجرای game). اصلاح cffcd18؛ [CI 53154613505](https://github.com/mehdinemat/arama_game/actions/runs/53154613505) SUCCESS، Chromium actual engine هر سه بازی PASS. سه مسیر exit (garden یک کوشش error، trail/lights کوشش partial)؛ نه همه مسیرهای بالینی/موفقیت یا limit/timeout و نه native/device.
- `check_child_artifact.py ... --evidence browser.json` انطباق خروجی واقعی browser با JSON schema آراما، hash canonical JS، revision، session/release، sequence، قیود زمان و retry ثابت را بررسی می‌کند. CI evidence دانلود و PASS واقعی برای هر سه؛ ۳۸ envelope، ۱۰ checkpoint، ۶ delivery (۳ گزارش و ۳ retry دقیق)، ۱۶ event و ۶ ready/initAccepted. [شواهد synthetic بدون raw/PHI](evidence/B09-01B-synthetic-browser-envelopes.json)، SHA-256 `0054cbe73b85819b2ea81faf2fc766e3ea3b18843b7b3855dd828f861f05dc80`.

## قدم بعد و معیار خروج

B09-01B باز: browser CI/evidence بالا PASS؛ بررسی مستقل source+bridge/permission/threat model و metricهای تخصصی، adapter واقعی native/web در محیط synthetic مجاز و بسته provenance (پذیرش فیزیکی در B09-08). سپس و تنها پس از گیت‌های مستقل مرتبط B08، B09-02 registry/CARE prescription/authorization با migration و RLS و flag خاموش. بعد B09-03 schedule/session، B09-04 report API، B09-05 ابزار درمانگر، B09-06 اپ بیمار، B09-07 longitudinal، B09-08 GAT/security/release+DEV. هیچ بازی مستقل یا گزارش از این fixture وارد پرونده بیمار نمی‌شود.

**ادامهٔ مرحله:** [میزبان وب واقعی synthetic و CI](B09-01B-ACTUAL-HOST.md)؛ ۴۸/۴۸ Node check، CI نهایی #53156686580: ۶/۶ browser و validation source pin/launch، بدون release یا B09-02.
