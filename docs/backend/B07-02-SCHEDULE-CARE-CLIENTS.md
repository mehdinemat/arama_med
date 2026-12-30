# B07-02 — اتصال تدریجی نوبت‌دهی و درمان به کلاینت‌ها

وضعیت: مالک شروع را تایید کرد؛ پیاده‌سازی core synthetic روی پنج کلاینت. این سند همراه HANDOFF منبع ادامه کار است؛ اجرای production، اطلاعات واقعی بیمار و گیت انتشار تایید نشده‌اند.

## مسیر کد و قرارداد

- `packages/iam-session/src/domain.ts`: adapter typed از OpenAPI/client، query و command محدود به context؛ داده از پاسخ سرور، بدون fallback به mock، بدون ذخیره بالینی دائمی و بدون تغییر خوش‌بینانه. کلید idempotency برای intent در حافظه؛ نتیجه نامشخص فقط با retry صریح همان intent و context. تغییر حساب/نقش/محیط، خروج و focus، projection و intent را پاک می‌کند. سرور مرجع مجوز است.
- `packages/iam-session/src/domain-ui.jsx`: پنل مشترک آزمایشی در دو وب و سه موبایل. Demo موجود دست‌نخورده؛ اتصال فقط با حالت synthetic B07-01. UI اصلی تمام صفحات هنوز به این adapter تبدیل نشده است.
- `services/backend/migrations/022_client_discovery.sql`: سه مسیر read-only محدود `GET /records/:id/cases` (T با دسترسی فعال پرونده)، `GET /cases/:id/drafts` (T صاحب پیش‌نویس با grant همان پرونده)، `GET /me/booking-options` (P/G در scope رکورد خود، سایت فعال/خدمت فعال و policy و grant درخواست). مسیر واقعی و DTO در OpenAPI؛ `serviceId` در booking request برای تصمیم پذیرش. بدون جدول/مجوز دامنه جدید؛ RPC narrow SECURITY DEFINER، runtime بدون دسترسی raw table. Migration M022 و schema readiness marker B07-02.
- قرارداد جاری `docs/backend/contracts/openapi.synthetic.json` و `runtime-parity.json`: ۱۵۳ عملیات اجرایی. طراحی B05 تاریخی است؛ parity هنوز ۱۱ مسیر expose نشده و ۲ جایگزین دارد.

## ماتریس جریان core

| نقش | نوبت‌دهی | درمان/پرونده |
|---|---|---|
| P/G بیمار/همراه | مشاهده نوبت‌ها و گزینه‌های سرویس، درخواست نوبت جدید/تغییر/لغو و پس‌گرفتن درخواست؛ بدون رزرو مستقیم | دید برنامه منتشرشده و رخداد، گزارش و اصلاح با revision جاری، پیشرفت؛ در scope مجاز |
| T درمانگر | تقویم، preview ظرفیت، رزرو/تغییر تک نوبت، تایید/لغو/حضور، شروع/پایان encounter با مجوز | پرونده مستقل یا با واگذاری، مشاهده case و draft مجاز، هدف، تمرین نسخه‌دار، ساخت/افزودن/انتشار/لغو draft، پیشرفت و یادداشت خصوصی |
| R/A کلینیک | پرونده اداری، agenda، درخواست بیمار و تصمیم با preview در scope، رزرو/تغییر تک، تایید/لغو و ورود در مجوز سرور | داده بالینی خصوصی ممنوع؛ نقش اداری و بالینی یکی نمی‌شوند |

تاریخ/زمان و slot از پاسخ availability و timezone سایت؛ no client-generated slot. شناسه منابع از انتخاب داده سرور، نه ورود arbitrary ID. نسخه/بازبینی و کلید intent از سرور/adapter. مجوزهای قبلی و سیاست درمان مستقل حفظ شده‌اند.

## حدود و گیت

- این مرحله پنل متصل core است، نه بازطراحی یا اتصال کامل پیکسل‌به‌پیکسل همه صفحات demo. مدیریت سری، ویرایش شیفت/ظرفیت و تیم پرونده، تمدید/پایان برنامه، share و نمایش یادداشت اشتراکی، همه actionهای CARE/SCH، quote مالی و COM/FIN/OPS UI هنوز پوشش کامل ندارد. در سایت دارای tariff، سرور می‌تواند عملیات نیازمند quote را رد کند.
- گیت دستی launcher B07-01، Expo/device native و CI remote باز؛ از نتیجه وب/Metro نتیجه تست دستگاه واقعی نگیرید.
- بدون SMS یا داده واقعی، deploy، credentialهای واقعی یا تغییر سیاست‌های D03–D15. محیط آزمایشی disposable؛ همه ابزارها از همان قرارداد scope استفاده کنند.
- پس از بازبینی شواهد و تایید مالک، B07-03 اتصال تدریجی COM/FIN/OPS، بدون باز کردن مجوز؛ تکمیل parity/صفحات و آزمون دستگاه قبل از B08.

## شواهد

- `pnpm iam:check` و `pnpm iam:test`: ۱۱/۱۱ (۸ IAM قبلی + ۳ regression domain).
- `pnpm iam:browser`: سه smoke مرورگر، بیمار/درمانگر/کلینیک، login/context/agenda و action مخصوص نقش/logout؛ fixture HTTP mock، نه E2E کامل.
- `pnpm api:check` و `pnpm api:test`: drift/lint و ۷/۷ client.
- Build وب بیمار/درمانگر، typecheck دو موبایل، ۱۴ آزمون کلینیک و Expo web export offline موفق.
- HTTP/PG واقعی: مسیر جدید discovery و adapter درمانگر در suite موجود؛ آزمون‌های ACL، workflow و wire parity. اجرای نهایی PostgreSQL 17.12: ۷۱/۷۱ pass، صفر fail یا skip؛ پوشش موفق ۱۵۳/۱۵۳ operation. اجرای قبلی به timeout در FIN preview و fail وابسته OPS رسید؛ اجرای مجدد بدون build هم‌زمان موفق شد.
