# آراما بیمار برای اندروید

رابط اپ با React Native پیاده‌سازی شده است. فقط بخش پخش تمرین، یعنی تصویر متحرک، زیرنویس و کنترل‌ها، از همان پخش‌کنندهٔ وب در Android System WebView استفاده می‌کند. فایل‌ها داخل APK هستند و برای تمرین به اینترنت نیازی نیست.

## ساخت

برای ساخت از ریشهٔ مخزن به Node.js 22، pnpm 10، JDK 17 و Android SDK 35 نیاز دارید.

```bash
pnpm install --frozen-lockfile
pnpm --filter @arama/patient-mobile typecheck
pnpm --filter @arama/patient-mobile apk
```

فایل نصب در `apps/patient-mobile/android/app/build/outputs/apk/debug/app-debug.apk` قرار می‌گیرد. نسخهٔ آزمایشی با کلید debug امضا می‌شود. کلید موقت اجرای جدید GitHub Actions ممکن است با امضای نصب قبلی تفاوت داشته باشد. حذف نصب قبلی داده‌های محلی آن را پاک می‌کند.

## نگهداری طرح و صدا

- با هر ساخت، `scripts/patient-motion.mjs` کد و صدای دو انیمیشن را از `packages/animations` به یک فایل محلی تبدیل می‌کند. سرعت تصویر از زمان پخش صدا به دست می‌آید.
- راهنماها از `apps/patient/src/assets/voice` به APK اضافه می‌شوند. کلید هر فایل باید با نام آن در `apps/patient/src/voice.json` برابر باشد.
- تصاویر تمرین، گلدان و آیکن‌ها از قبل آماده‌اند. بعد از تغییر منابع گرافیکی در محیط مجهز به Inkscape و ImageMagick، دستور `node scripts/patient-art.mjs` را در ریشهٔ پروژه اجرا کنید.
- اجرای دستی گردش کار Patient Android release در GitHub Actions برای ثبت تصاویر شبیه‌ساز با داده‌های نمونه است. انتشار با تگ `patient-android-v*` انجام می‌شود.

## محدودیت نسخهٔ آزمایشی

نتایج و پیام‌ها روی گوشی ذخیره می‌شوند و با دستگاه درمانگر همگام نمی‌شوند. ضبط پیام فقط با اجازهٔ میکروفن آغاز می‌شود. تأیید نهایی ثبت یادآور یا جلسه در برنامهٔ تقویم گوشی انجام می‌شود.
