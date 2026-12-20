# آراما درمانگر (React Native)

نسخهٔ بومی Android برای درمانگرها، در کنار وب‌اپ‌های مراجع و درمانگر این مخزن.

## امکانات

- خانهٔ امروز با جلسهٔ بعدی و دسترسی سریع به ثبت جلسه
- تقویم و فیلتر جلسه‌های کلینیک و خصوصی
- فهرست و پروندهٔ مراجع، یادداشت جلسه و پیگیری پیشرفت
- ساخت برنامهٔ تمرینی و ثبت وضعیت اجرا
- ثبت جلسه با بررسی تداخل زمانی
- صندوق پیام‌ها و اعلان‌ها
- ذخیرهٔ محلی داده‌ها در Android، بدون نیاز به Metro هنگام اجرا

## پیش‌نیاز و اجرا

Node.js 22+، pnpm 10+، JDK 17 و Android SDK (API 35) لازم است.

```bash
pnpm install
pnpm --filter @arama/therapist-mobile start
pnpm --filter @arama/therapist-mobile android
```

برای ساخت APK نصب‌پذیر:

```bash
pnpm --filter @arama/therapist-mobile apk
```

فایل خروجی در `android/app/build/outputs/apk/debug/app-debug.apk` قرار می‌گیرد. این APK برای نصب و بازبینی داخلی debug-signed است؛ برای انتشار در فروشگاه باید با کلید انتشار امضا شود.
