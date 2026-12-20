# آراما بیمار (React Native)

اپ بومی Android برای دیدن برنامهٔ تمرین و جلسه‌ها، ثبت نتیجهٔ روزانه، پیام به درمانگر و استفاده از باغ آراما.

## اجرا و ساخت APK

Node.js 22+، pnpm 10+، JDK 17 و Android SDK API 35 لازم است.

```bash
pnpm install
pnpm --filter @arama/patient-mobile start
pnpm --filter @arama/patient-mobile apk
```

APK در `android/app/build/outputs/apk/debug/app-debug.apk` ساخته می‌شود. فایل برای نصب و بازبینی داخلی debug-signed است؛ برای انتشار فروشگاهی باید با کلید release امضا شود.

این نسخه از داده‌های نمایشی و ذخیرهٔ محلی Android استفاده می‌کند. چون مخزن هنوز سرویس همگام‌سازی مشترک ندارد، تغییرهای بیمار و درمانگر بین دو نصب به‌صورت زنده ردوبدل نمی‌شوند.
