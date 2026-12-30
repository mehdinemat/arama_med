# B08-05e — استثنای تقویم، مدیریت عضویت و فایل نمونه (local/synthetic)

## محدوده مصوب و مرزها

مالک ادامه roadmap را تأیید کرد. از APIهای اجرایی فعلی B06-03b/c، B06-04c و B06-05b استفاده شده؛ ۱۶۵ operation، بدون endpoint، جدول، action grant یا policy جدید. **B07-03P درگاه واقعی همچنان معوق است.** UI مشترک `packages/iam-session/src/domain-ui.jsx` و transport `domain.ts`؛ حالت demo پیش‌فرض، قرارداد API، fixture-only و محدودیت محیط محلی بدون تغییر. این مرحله بخشی از parity است، نه جایگزینی پیکسل‌به‌پیکسل صفحات demo.

| نقش | مسیر جدید و گیت |
|---|---|
| T/R/M با مجوز | تقویم شعبه → استثناهای فعال (وقفه، مرخصی، ظرفیت جایگزین) → ایجاد، ویرایش، لغو → مرور → ثبت |
| T مطب مستقل | زمان مسدود شخصی → ثبت/ویرایش/لغو؛ سرور مالک مطب و مجوز private_block را بررسی می‌کند، نه عضویت صرف در کلینیک |
| M | انتخاب یک شعبه از فهرست server، نقش R/T، شناسه fixture-…، مجوز اجباری workspace.read و حداکثر یک action اضافی محدود از whitelist موجود → مرور دعوت → ثبت دعوت pending |
| M context سراسری | عضو فعال مشاهده‌شده، دلیل enum مصوب → مرور لغو کامل عضویت → POST با If-Match؛ owner/self/M/F طبق سرور ممنوع |
| T | پرونده انتخاب‌شده مجاز → فهرست پیوندها، ایجاد intent نمونه، ارسال محتوای ثابت، مرور پیوند، پیش‌نمایش نمونه و مرور لغو پیوند |
| P/G/T | پیام منتخب در گفت‌وگوی مجاز → فهرست و پیش‌نمایش پیوند؛ ایجاد/لغو فقط برای پیام خود و با حقوق backend. نه دسترسی به فایل پرونده صرفاً به دلیل patient context |

### تقویم
- practitioner جدید از شیفت/استثنای فعال یا provider assignment موجود در همان شعبه؛ update/revoke فقط همان ID و revision از فهرست. ایجاد یا ویرایش زمان با تاریخ میلادی شروع/پایان مستقل + HH:mm محلی و timezone شعبه. رقم فارسی/عربی پذیرفته، زمان DST مبهم/ناموجود و بازه نامعتبر رد؛ مسدودی شخصی در نبود شعبه انتخاب‌شده صریحاً UTC است. snapshot مرور چندروزه، با منطقه زمانی، قبل از POST/PATCH.
- استثنا و block **preview impact مستقل ندارند**. بررسی تداخل و مجوز در تراکنش server تحت lock؛ هیچ لغو یا جابه‌جایی خودکار نوبت. UI ادعای نبود تداخل از روی فهرست نمی‌کند. بعد از mutation، فهرست‌ها/agenda/preview مربوط تازه‌خوانده شوند. پاسخ با scope، زمان، revision و revokedAt سنجیده؛ ناهماهنگی نتیجه نامعلوم.

### دعوت و لغو
- `inviteMembership` گیرنده fixture، یک شعبه، نقش و actionهای محدود. نقش یا عضویت مستقیم ساخته نمی‌شود. پذیرش از گردش موجود account/acceptInvitation فقط برای حساب گیرنده؛ token در API response یا UI manifest نمی‌آید و از صندوق تحویل آزمایشی launcher دریافت می‌شود. مدیر آخرین دعوت ایجادشده در حافظه context را (فقط pending) می‌تواند مرور و لغو کند؛ **API فهرست همه دعوت‌های تاریخی وجود ندارد**؛ refresh/context change ممکن است anchor را از بین ببرد. هیچ فرضی درباره تحویل موفق token از committed operation.
- whole revoke بر اساس revision و دلیل relationship_ended/access_withdrawn/security_concern/other؛ لغو همه scopeها و grantها/assignmentهای همان membership مطابق B06-03c؛ به مطب مستقل یا سوابق نوبت دست نمی‌زند؛ UI فقط برای M context بدون siteId و فهرست عضو active، server شرط global scope/grant و target protected را مجدداً می‌سنجد. 
- سایر actionهای موجود از طریق مسیر تفویض B08-05d یا workflow مصوب server؛ این UI دعوت، مجوز پایه و یک action اضافی دارد نه انتخاب تمام actionهای بالینی جدید.

### فایل آزمایشی؛ بدون export پزشکی واقعی
- UI بدون file picker، فقط byte fingerprint ثابت `ARAMA SYNTHETIC FIXTURE`، MIME text/plain؛ intent سپس PUT به endpoint قرارداد (URL پاسخ فقط validate، هیچ URL arbitrary باز نمی‌شود). بعد از accepted، مرور مستقل `attachmentLink`؛ link ID/asset ID/state پاسخ validate شده، سپس نمایش. خواندن با link ID از list و کنترل parent/context؛ فقط دو fingerprint ثابت scanner (متن و PNG نمونه) پذیرفته می‌شوند؛ متن ثابت و تعداد بایت، PNG فقط وضعیت/تعداد بایت. باینری به فایل دستگاه، clipboard یا storage صادر نمی‌شود. revoke مستقل با دلیل ثابت synthetic، سرور مالک پیوند و حق فعلی را بررسی می‌کند.
- PUT content کلید operation_record ندارد؛ server digest یکسان را idempotent می‌پذیرد. در مرورگر/کلاینت هنگام command pending یا marker durable هیچ PUT زده نمی‌شود؛ identity و generation guard طبق session. در صورت گم شدن پاسخ PUT یا تغییر read/context، anchor در حافظه پاک می‌شود؛ link خودکار ایجاد نشده، هیچ state/byte در journal نگهداری نمی‌شود؛ pending intent طبق سرور expiry دارد. asset پذیرفته‌شده ولی link نشده باید طبق fixture cleanup/retention آینده بررسی شود؛ ادعای recovery کامل فایل نیمه‌کاره بعد از reload نداریم.
- **Export:** PT-06 / AT-09 و `clinical.export.create_download` در طراحی B02/B03، اما B05-MIGRATIONS M008 صراحتاً P1 export disabled است؛ OpenAPI/runtime اجرایی مسیر export ندارد. صدور CSV/PDF از read projection یا clipboard به عنوان workaround مجاز نیست، چون gate export و مجوز جداگانه را دور می‌زند. گزارش پیشرفت موجود همچنان خواندنی server است. اتصال کامل export و دانلود/رسانه واقعی، رضایت، retention، audit، field selection، storage/scan و تست deny مستقل نیازمند مرحله و تایید جداگانه. فایل‌های note_revision/exercise_version/prescription_item و attachment هنگام ساخت پیام جدید در UI این slice وصل نشده‌اند (API موجود است، scope server محفوظ).
 
## بازیابی M027
مهاجرت forward-only `027_calendar_membership_attachment_recovery.sql`؛ allowlist opaque recovery برای schExceptionCreate/Update/Revoke، schBlockCreate/Update/Revoke، inviteMembership، revokeInvitation، revokeMembership، comAssetCreate، comLinkCreate، comLinkRevoke. هیچ payload جدید ذخیره نمی‌شود. committed/ sealed فقط با account/context اصلی؛ calendar current permission طبق M021. invitation مجوز فعلی b603b_invitable بر اساس issuer و intent اصلی، whole revoke global scope/grant و عضو revoked غیرخود/غیرمالک/غیرمحافظت‌شده، asset/link تطابق uploader/context/workspace/linked_by و parent authorization فعلی. عدم مجوز فعلی fail closed؛ marker ممکن است پابرجا بماند. seal مانع درخواست تاخیری همان کلید می‌شود. Review در حافظه و هر read غیرمرتبط آن را پاک می‌کند.

## شواهد
- ۴۰/۴۰ session unit، ۶۱/۶۱ unit شامل API client و clinic، generated bundle/typecheck پاس. آزمون‌های جدید: بازه چندروزه با رقم فارسی، پیش‌نمایش و cancel، منع practitioner خارج scope، revision، block invalid interval و create/update/revoke، گیرنده غیر-fixture منع، دعوت/لغو و whole revoke، exact bytes و link/revoke مستقل، marker بدون payload و منع PUT هنگام marker.
- PostgreSQL 17.12 و Chromium محلی: ۷۹/۷۹ backend، ۱۶۵/۱۶۵ HTTP success DTO؛ ۲۷ migration، ۹۱ جدول، ۱۹۵۶ سطر synthetic fingerprint در cold restore، RLS/roles/migration no-op، ۴٫۲۳s local recovery (نه RTO). recovery committed برای دعوت، لغو دعوت، exception/block update، whole revoke، intent/link/revoke و denied actor؛ sealed invitation و block و منع درخواست دیررس همان کلید نیز در اجرای نهایی پاس شدند.
- هر سه web build و ۴/۴ browser mock نقش P/T/R/M موفق. مسیرهای جدید browser T: intent→PUT→link→read→revoke فایل نمونه پرونده، exception edit، block revoke؛ M: review invite و cancel. whole revoke و سایر عملیات بیش از browser scenario در unit/backend تست شدند. Metro Android bundle برای بیمار و درمانگر موفق شد؛ Android/Expo device و CI remote هنوز اجرا نشده.

## گیت بعدی
B08-05e slice فوق در synthetic تکمیل؛ export واقعی/بالینی و parity کامل معوق. پیشنهاد B08-05f برای تصمیم scope export P1 و تکمیل مسیرهای باقی‌مانده UI با قراردادهای موجود (پروفایل/خدمات، پیوست منابع درمانی، سری نوبت، share note و مسیرهای مشخص inventory). بعد از بررسی scope و تکمیل موارد P0، B08-06 برای تست امنیت مستقل، native device/CI/staging/soak؛ PSP واقعی B07-03P فقط پس از آمادگی و تایید جداگانه. نه پایلوت و نه انتشار واقعی.
