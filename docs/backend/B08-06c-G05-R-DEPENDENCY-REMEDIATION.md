# B08-06c / G05-R — اصلاح کنترل‌شده وابستگی‌ها

**۱ ژانویه ۲۰۲۷ · مبنا `b7ddefe` · اجرا به تایید مالک.** این مرحله صرفاً رفع موارد audit در [B08-06c بخش ۵](B08-06c-RELEASE-READINESS.md) و رگرسیون synthetic است؛ M033، ۱۷۷ operation، دسترسی/سیاست، قراردادها، PSP و B09 تغییر نکردند. هیچ APK/IPA، دستگاه واقعی یا deployment ایجاد/تایید نشد.

## ۱. یافته‌های اولیه و رفع وابستگی

بر اساس پاسخ واقعی قبلی npm bulk advisory: ۷۱ advisory در ۱۰ بسته، ۳۳ high، ۲۷ moderate، ۱۱ low، ۰ critical. metadata نسخه‌های عمومی و APIهای نسخه‌های مقصد از registry رسمی بررسی شد؛ tarballهای نمونه از نسخه‌های انتخاب‌شده با integrity داده‌شده رجیستری تطبیق داده شدند. از `npm audit fix --force`، ادغام lockfileها یا ارتقای بی‌محابای RN/Expo اجتناب شد.

| بسته | نسخه متأثر | اصلاح |
|---|---|---|
| domutils | 3.2.2 | 4.1.2 در مسیر css-select 7.0.0 / react-native-svg 15.12.1 کلینیک |
| image-size | 1.2.1 | کلینیک: کل خانواده Metro هماهنگ 0.83.8 (حذف dependency image-size؛ هم‌نسخه Metro بیمار). درمانگر: 2.4.0 به‌همراه patch کوچک Metro 0.81.5. |
| node-forge | 1.4.5 / 1.4.6 | 1.7.0 در selfsigned / Expo CLI / code-signing-certificates؛ نسخه در range اصلی |
| postcss | 8.4.49 | 8.5.35، override دقیق Expo Metro Config |
| tar | 7.5.24 | 8.2.4 در CLI کلینیک + adapter API stream/checksum با guard نسخه و hash |
| css-what | 6.2.2 | 8.1.0 در css-select 7.0.0 |
| fast-xml-parser | 4.5.7 | 5.12.2 فقط در چهار parent مشخص RN CLI Android/Apple |
| glob | 13.0.7 | 15.0.21 فقط در Expo CLI/config/config-plugins/fingerprint/metro-config؛ glob قدیمی دیگر (7.x) به‌صورت کور override نشد. |
| minimatch | 9.0.9 / 10.2.6 | 11.0.33 در Expo CLI/fingerprint و glob جدید؛ نسخه‌های قدیمی 3.x خارج از range یافته قبلی حفظ شده‌اند، نه تایید امنیت کلی. |
| turbo | 2.8.20 | 2.11.19 در devDependencies ریشه |

هیچ تغییری در نسخه React Native 0.76.9 درمانگر، 0.81.6 بیمار، Expo SDK54/React Native 0.81.5 کلینیک یا React انجام نشده است. **Temporary compatibility exceptions:** overrideهای خارج از range parent عامدانه و محدود به مسیرهای فوق هستند؛ این کار به معنی تایید رسمی upstream یا تضمین سازگاری گوشی نیست. قبل از حذف patchها یا به‌روزرسانی SDK/CLI، parentها و release notes دوباره بررسی شوند؛ pinها نباید کور حذف یا override کلی شوند.

- `patches/metro@0.81.5.patch` در pnpm: API قدیمی sync image-size برای path یا Buffer به `imageSizeFromFile` async و `imageSize` برای Buffer منتقل شد. Metro 0.83.8 از API داخلی خود استفاده می‌کند. تست exact dimensions و ورودی نامعتبر برای دو نسخه و دو مسیر انجام شد.
- `apps/clinic/scripts/patch-expo-cli-tar.cjs`: tar 8 دیگر Writable قدیمی برای pipeline نیست؛ API رسمی `input` iterable و `onEntry` جایگزین شدند. checksum از byteهای کامل، از جمله padding انتهای archive، محاسبه می‌شود؛ filter/fileList، strip و rename قبلی حفظ شده‌اند. patch نصب محلی فقط Expo CLI 54.0.28 + tar 8.2.4 را با hash دقیق original و idempotency قبول می‌کند؛ fail-closed برای فایل/نسخه غیرمنتظره. هیچ credential/فایل دیگری تغییر نمی‌کند. `npm ci --no-audit --no-fund` از postinstall استفاده می‌کند؛ در install با `--ignore-scripts` باید پیش از استفاده از CLI به‌طور صریح `node scripts/patch-expo-cli-tar.cjs` در پوشه کلینیک اجرا شود. فرایند استخراج template فقط synthetic آزموده شده، نه تمام عملکرد CLI، signing واقعی یا تمام archiveهای ممکن.
- دو lockfile با package manager مستقل و frozen بازتولید شدند؛ pnpm 10.32.1 در workspace، npm 11.21.3 در کلینیک. نصب محلی با `--ignore-scripts` و اجرای صریح patch انجام شد. دستور `npm run postinstall` نیز بعداً جداگانه موفق اجرا شد؛ CI remote یا clean install با lifecycle پیش‌فرض در این نوبت ادعا نمی‌شود. package chain و نسخه‌های عمومی جدید بررسی شدند؛ advisory result جای SBOM کامل native، بررسی کد vendored، OS/Gradle یا review مستقل را نمی‌گیرد.

## ۲. بررسی امنیتی

Lockfileهای جدید SHA-256:
- pnpm: `a4a49fde53ff62846f9e2c71fcce0a54ca8f70e249fe17de2160ec1da9dd037f`
- clinic npm: `d63aae5932bff3911fe6bf5f3cdf7e6952a943c19348355537acccba0ed04c23`

inventory آفلاین: **۸۸۵ نام عمومی و ۱۰۷۰ جفت نام/نسخه**. با `--read-response` پاسخ واقعی قبلی npm به‌صورت آفلاین با lockfileهای جدید تطبیق داده شد: **۰ match از ۷۱ advisory قبلی (۰ high/moderate/low/critical)**. خروجی script به‌صراحت `source=offline-response` و inventory SHA-256 `11eff89efd000b3378777757ab2d62555f950ff96dacb313db9e6ed6e28bfc50` دارد. این نتیجه فقط رفع rangeهای شناخته‌شده در پاسخ قبلی است؛ معادل scan جدید کامل یا اثبات نبود آسیب‌پذیری نیست. ارسال جدید صرفاً پس از تایید صریح مالک و مرور inventory همان نوبت انجام می‌شود. این محدودیت در پیگیری بعدی زیر با اجرای scan تازه رفع شد؛ قاعده تایید صریح برای هر نوبت جدید پابرجاست.

### ۲.۱. اسکن مجدد واقعی — ۱ ژانویه ۲۰۲۷ (PASS)

مبنا `630f9e8`، همان دو SHA-256 ثبت‌شده بالا. مالک در پاسخ مستقیم به درخواست ارسال مجدد فقط نام/نسخه عمومی بسته‌ها، اجرای این نوبت را تأیید کرد. inventory و hash پیش از ارسال مجدداً بررسی و با نسخه اصلاح‌شده قبلی تطبیق داده شد. دستور `node scripts/staging-dependency-audit.mjs --audit-public-npm` فقط map نام/نسخه‌ها را از طریق HTTPS به سرویس رسمی npm bulk advisory ارسال کرد؛ بدون quick-audit fallback، نام پروژه خصوصی، lockfile کامل، credential یا داده بیمار. پاسخ موفق با semver و inventory تطبیق داده شد؛ exit=0.

خروجی خلاصه واقعی:
```json
{
  "names": 885,
  "versions": 1070,
  "inventorySha256": "11eff89efd000b3378777757ab2d62555f950ff96dacb313db9e6ed6e28bfc50",
  "source": "live-npm-bulk",
  "severity": {
    "critical": 0,
    "high": 0,
    "moderate": 0,
    "low": 0,
    "info": 0
  },
  "findings": []
}
```

**نتیجه: صفر advisory منطبق در اسکن تازه** (در برابر ۷۱ یافته قبلی؛ ۳۳ high، ۲۷ moderate، ۱۱ low، صفر critical). رگرسیون کد و build به همان commit و lockfileهای بند ۳ مربوط است؛ فایل اجرایی یا وابستگی در این پیگیری تغییر نکرد و تکرار آزمون کامل لازم نبود. محدود به دیتابیس advisory سرویس npm و inventory دو lockfile در تاریخ اسکن؛ نه تضمین نبود آسیب‌پذیری، نه review مستقل و نه SBOM/اسکن artifact موبایل یا OS. **G05-R / dependency advisory PASS؛ G05 کلی هنوز باز** برای review APK تاریخی و provenance/signing، SBOM native و review مستقل patchها. ارسال آتی همچنان منوط به تایید صریح همان نوبت است.

## ۳. رگرسیون

- کلینیک: ۱۷/۱۷ unit، شامل سه regression جدید tar checksum/filter/fileList/rename/padding/bad input، CSS selector/PostCSS/glob/minimatch و forge signature (کلید synthetic موقت). Expo web + Android Hermes JS export با Metro 0.83.8 موفق (نه APK).
- workspace dependency tests: ۵/۵ (دو audit آفلاین + سه compatibility؛ تصویر در Metro دو نسخه، TLS selfsigned و XML parser چهار parent). CI workflow داخلی حاوی اجرای تست‌های آفلاین است؛ remote CI تایید نشده.
- API/OpenAPI/TypeScript/generated IAM consistency پاس؛ API client ۷/۷ و IAM/session ۶۳/۶۳، صفر fail/skip.
- سه web build و سه Android JS/Hermes bundle مستقل موفق؛ typecheck دو اپ RN بومی موفق. نه دستگاه/Gradle/APK/IPA.
- PostgreSQL 17.12 و Chromium واقعی: ۸۲/۸۲ backend و ۱۷۷/۱۷۷ wire؛ صفر fail/skip، ۱۲۰ دور و ۳۴۸۰ درخواست در هفت نقش، صفر server error/abort/shed. در حین buildهای موازی، ۲۳۸٫۹ req/s، p95=183.3ms، max=531ms؛ شرایط با run قبلی یکسان نیست، ادعای بهبود/عدم افت performance یا SLA نمی‌شود. cold restore ۳۳ migration/۹۱ table/۲۰۶۱ row با ACL/RLS/fingerprint موفق (۵٫۷۵ ثانیه)، immediate shutdown/WAL و rollback تراکنش ناتمام موفق (۰٫۹۱ ثانیه)؛ نه RTO.

- مرورگر واقعی Chromium: ۴/۴ نقش P/T/R/M در browser smoke (transport mock)؛ ۵ جریان HTTPS+PG واقعی (O، T، P خصوصی، P کلینیک، کلینیک) و یک native loopback HTTP با دو context T پاس. نه دستگاه واقعی.
- Turbo 2.11.19: `turbo run build --filter=@arama/patient --cache=local:rw` با remote caching خاموش، ۱/۱ task موفق.

## ۴. شروط ادامه

scan تازه پاس است؛ تا SBOM/review APK تاریخی، provenance/signing و تایید مستقل، G05 **باز** باقی می‌ماند. چهار استثنای عملی اصلی (Metro patch قدیمی، tar adapter، ارتقای خارج range Expo toolchain و CSS selector/XML parser) نیازمند بازبینی و برنامه خروج در ارتقاهای رسمی بعدی‌اند. بدون دستگاه واقعی DEV-01…08، CI remote، review مستقل، long soak و سیاست‌های applicable، خروج B08-06c و ورود B09 مجاز نیست؛ PSP واقعی مستقل/معوق است.

**پیگیری G03/Codegen، ۱ ژانویه ۲۰۲۷:** [شواهد جدید](B08-06c-G02-G03-G05-REVIEW-EVIDENCE.md)؛ lock topology مستقل clinic با همان glob/minimatch/brace-expansion موجود اصلاح شد، ۱۹/۱۹ clean test و schema واقعی PASS؛ مجموعه نام/نسخه و componentهای SBOM بدون تغییر، فقط hash lockfile جدید. اسکن npm قبلی مربوط به مجموعه یکسان نام/نسخه است، نه scan جدید روی hash جدید؛ legacy review/native/artifact SBOM/history مستقل هنوز باز.
