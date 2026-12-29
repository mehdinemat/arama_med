# B07-01 — نشست، ورود و زمینه دسترسی کلاینت‌ها (synthetic)

مالک آغاز B07-01 را تایید کرد. این slice فقط IAM مشترک است؛ صفحات درمان، نوبت، پیام و مالی به API وصل نشده‌اند. اتصال واقعی، اطلاعات بیمار و deployment ممنوع است.

## ۱. مسیرها و رفتار
- منبع: `packages/iam-session/src/session.ts` (کلاینت typed B06-07)، `ui.jsx` و rendererهای native/web. `scripts/iam-bundle.mjs` artifactهای deterministic تولید می‌کند. خروجی native کلینیک نسخه یکسان vendored است تا npm/Expo مستقل بماند. دستی تغییر ندهید؛ `pnpm iam:build` و `pnpm iam:check`.
- بیمار/درمانگر وب: `apps/patient/src/main.tsx` و `apps/therapist/src/main.tsx`. در حالت عادی همچنان دموی آفلاین. فقط با `?arama=synthetic` روی HTTPS loopback و Web Locks فعال می‌شود. در HTTP/host غیرمحلی با flag، صفحه مسدود می‌شود و به دموی داده ساختگی نمی‌رود. frontend و API باید **همان origin دقیق HTTPS** داشته باشند (مسیر /v1 به backend، صفحات ساخته‌شده با Vite در همان origin؛ reverse proxy با TLS سمت backend و حفظ host/origin؛ نه CORS).
- بیمار/درمانگر Android: wrapper در `src/App.tsx`، ماژول native AramaIamSession فقط در build debuggable با extra صریح فعال، توکن refresh در Keystore AES-GCM و ciphertext در SharedPreferences جدا، نه LocalRecords؛ access فقط حافظه. debug manifest اینترنت و cleartext صرفاً به 10.0.2.2. برای emulator، با API HTTP محلی مستقل در پورت 3100 و build debug نصب‌شده: `adb shell am force-stop org.arama.patient` سپس `adb shell am start -n org.arama.patient/.MainActivity --ez aramaSyntheticIam true`؛ برای درمانگر org.arama.therapist. release همیشه demo؛ flag را از release حذف/بی‌اثر نگه دارید.
- کلینیک: `apps/clinic/App.js`؛ برای Expo dev روی Android emulator (یا iOS simulator با 127.0.0.1) `EXPO_PUBLIC_ARAMA_SYNTHETIC_IAM=1 npm start` در پوشه clinic؛ فقط وقتی __DEV__؛ SecureStore/Keystore/Keychain و expo-crypto برای UUID. Expo web از همان محدودیت HTTPS و flag استفاده می‌کند. نیازمند dev client/Expo Go سازگار؛ build دستگاه هنوز تایید نشده.
- OTP: شناسه دقیق fixture-* و کد ۶ رقمی دریافت‌شده از OtpDelivery تزریقی dev/test؛ **شماره یا پیامک واقعی نیست**. seed و صندوق OTP نمونه در `services/backend/tests/zz-iam.test.mjs`. backend معمولی عمداً OTP را افشا نمی‌کند؛ launcher دستی seed+inbox و static HTTPS hosting هنوز فراهم نشده‌اند. برای بررسی رابط از browser smoke (برای کلینیک با ARAMA_TEST_CLINIC_WEB_DIR به خروجی Expo) و fixture harness استفاده کنید؛ این راه‌اندازی production نیست.
- پس از login، me و همه صفحات contexts با سقف ۱۰۰ صفحه؛ P/G بیمار، T درمانگر (مطب و کلینیک)، R/M/F کلینیک؛ O اپ مدیریت جداگانه است و اینجا نمی‌آید. selection فقط context فعلی سرور است؛ به جای صفحات demo، نمای حساب/زمینه تاییدشده نشان داده می‌شود. revalidation در بازگشت focus/app foreground، انتخاب و قبل از command؛ context تغییرکرده حذف می‌شود. مجوز هر عمل در سرور مستقل بررسی می‌شود.
- ثبت‌نام حرفه‌ای/کلینیک: requestOnboarding + readOnboarding، نتیجه pending/approved/rejected همان سرور؛ فرم خودش هیچ نقش نمی‌دهد. درمانگر verified می‌تواند privatePractice بسازد؛ کلینیک یا بیمار این action را ندارند. پذیرش دعوت موجود تنها با id+token سرور. ساخت حساب تازه بیمار/موبایل واقعی، اثبات سرپرستی و review مستقل در این مرحله اضافه نشده؛ حساب اولیه باید seed synthetic باشد.
- نشست: access memory؛ native refresh از storage قبل از rotation پاک، جایگزین پس از موفقیت ذخیره، شکست/lost response fail-closed. web فقط HttpOnly cookies و CSRF memory؛ Web Locks برای جلوگیری از refresh همزمان؛ فقط marker غیرحساس pending logout/refresh در localStorage، نه نام، token یا context. پس از lost refresh/logout، صفحه قفل و خروج صریح. native logout ابتدا rotation معتبر و پاک‌کردن slot، revoke current session؛ در قطع شبکه محلی قفل است و نتیجه server تایید نشده. پس از restart توکن پاک‌شده دیگر قابل بازیابی نیست؛ logout ناموفق از sessionهای سرور باید در آینده مدیریت شود.
- عملیات onboarding/practice/invite با UUID CSPRNG و key ثابت برای retry صریح همان intent در همان account؛ نتیجه نامشخص شبکه، command تازه را در همان فرایند منع می‌کند. intent و key در حافظه است؛ پس از crash/reload لازم است وضعیت سرور/درخواست بررسی شود، recovery پایدار B07-03 است. هیچ retry خودکار mutation یا ذخیره محلی clinical اضافه نشده.

## ۲. شواهد و گیت
| آزمون | نتیجه این اجرا |
|---|---|
| `pnpm iam:check` | پاس: build قرارداد، typecheck و drift deterministic |
| `pnpm iam:test` | ۸/۸ پاس: pagination/filter role، select/revalidation، rotate lost، revoke lost، idempotency، CSRF/fence، account switch، loopback |
| client B06-07 | ۷/۷ پاس |
| patient / therapist web | هر دو tsc + Vite build مستقیم موفق |
| patient / therapist Android | هر دو tsc و Metro Android bundle موفق؛ APK/Keystore روی device/emulator **اجرا نشد** |
| clinic | ۱۴/۱۴ npm test؛ Expo web export آفلاین با EXPO_OFFLINE=1 و EXPO_NO_TELEMETRY=1 موفق (اجرای اول به دلیل telemetry متوقف شد) |
| `iam:browser` | ۳/۳ smoke رابط وب ساخته‌شده با API شبیه‌سازی‌شده (بیمار/درمانگر و Expo web کلینیک). Chromium محلی از بسته public نصب موقت شد. مشکل scroll ناشی از CSS اصلی درمانگر در اولین اجرا اصلاح شد و هر سه پاس شدند؛ demo بدون IAM، HTTP blocked، login/role/select/logout. |
| HTTP/PG واقعی | PostgreSQL 17.12 تازه و disposable روی loopback؛ ۷۱/۷۱ پاس، صفر fail/skip (شامل B07-01 controller واقعی + مرورگر cookie HTTPS و ۱۵۰/۱۵۰ wire DTO). CI تعریف شد؛ **نتیجه CI remote هنوز تایید نشده**. |

## ۳. خروج و مرحله بعد
کد IAM و تست‌های مستقل، PG و web smoke تکمیل؛ گیت دستی B07-01 باقی است: تست native Keystore/Expo روی device و بررسی CI remote. launcher dev محلی seed/inbox/static TLS لازم است تا اتصال دستی همه اپ‌ها بدون test harness بررسی شود. پیش از ورود به B07-02 این موارد را تکمیل و evidence ثبت کنید. B07-02 فقط پس از تایید مالک و گیت، اتصال schedule/CARE به context server و حفظ UI، سپس B07-03 COM/FIN/OPS و recovery. هیچ داده واقعی و deploy انجام نشد.
