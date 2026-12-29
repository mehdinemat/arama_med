# B06-04a — هسته نوبت‌دهی و ظرفیت مشترک

**۲۹ دسامبر ۲۰۲۶ · اجرای synthetic محلی، بخش اول B06-04.** مالک پس از sync موفق B06-03c در `f9a02dc` ادامه را تایید کرد. B02 D04–D06 و معماری B03–B05 عوض نشده‌اند. برای تحویل قابل آزمون، B06-04 به هسته ظرفیت (این تحویل) و گردش کامل درخواست/تغییر/حضور/Encounter (B06-04b بعدی) تقسیم شد؛ کل SCH هنوز تکمیل نیست. فرانت، داده واقعی، پرداخت و انتشار تغییر نکرده‌اند.

## ۱. مسیرهای اجرایی

همه `/v1` با context فعال و credential معتبر، Native یا همان Web TLS/CSRF آزموده‌شده B06-03c؛ پاسخ فقط DTO مجاز. `Idempotency-Key` UUID در تمام mutations و `If-Match` در تغییر/لغو/تایید. مرجع JSON همچنان [B05](B05-API.md) است؛ parity و client تولیدی B06-07.

| مسیر | مجوز و رفتار محلی |
|---|---|
| GET /agenda | R/M در scope مجاز؛ T فقط نوبت‌های خود در context فعلی؛ تاریخ حداکثر ۳۲ روز inclusive، limit ۱۰۰ و cursor UUID؛ تاریخچه canceled حفظ می‌شود. |
| POST /availability/preview | T/R/M صاحب action و provider/service/site مجاز؛ بازه حداکثر ۱۵ روز inclusive، گام ۱۵ دقیقه و حداکثر ۱۰۰ پیشنهاد؛ اگر recordId داده شود subject هم بررسی می‌شود؛ بدون hold و بدون نام/علت خارجی. |
| POST /appointments | R و T/M با اختیار صریح؛ T فقط برای خود؛ record فعال و site link، provider/member/scope/verified profile و duration معتبر؛ یک نوبت یا سری daily/weekly/biweekly تعداد ۲–۱۲؛ همه یا هیچ. |
| POST /appointments/:id/confirm | scheduled آینده → confirmed؛ اختیار مربوط و provider همچنان واجد شرایط؛ لغو رابطه، تایید جدید را رد می‌کند. |
| POST /appointments/:id/cancel | فقط `scope=one`، پیش از شروع و بدون event حضور؛ دلیل کد synthetic، آزادسازی هر دو occupancy و حفظ event؛ R/M مجاز حتی پس از خروج provider. |
| GET /sites/:id/shifts | فقط site/scope و T حق مشاهده شیفت خود. |
| POST /sites/:id/shifts و PATCH /shifts/:id | اختیار صریح، provider عضو فعال همان site؛ الگوی هفتگی و تاریخ اعتبار؛ mutation تأثیرگذار بر تعهد حل‌نشده rollback؛ revision. |
| POST /sites/:id/availability-exceptions | break/leave/override؛ رد break/leave متداخل با نوبت فعال همان site؛ بدون حذف/تغییر خودکار نوبت. |
| POST /me/private-blocks | T مالک مطب مستقل؛ block سراسری خود درمانگر روی همه workspaceها؛ رد تداخل با نوبت قطعی. reason آزاد هنوز پذیرفته نمی‌شود. |

مالک مطب و مدیر مالک کلینیک grants صریح پایه SCH دریافت می‌کنند (migration backfill و trigger ایجاد context مالک). دعوت T/R به کلینیک می‌تواند فقط action‌های صریح که issuer دارد و در سایت مجازند اضافه کند. کارمند قبلی خودکار ارتقا نمی‌یابد. مدیریت granular مجوزهای scheduling عضویت‌های قبلی، P/G، F، O و رزرو عمومی در این تحویل باز نیست. clinic manager تنها با grant مستقیم می‌تواند نوبت ثبت کند؛ مجوز بالینی از رزرو یا agenda نتیجه نمی‌شود. علت لغو فعلا فقط `patient_request|provider_unavailable|other`؛ زمان block/exception باید آینده باشد و حداکثر ۳۱ روز. این محدودیت‌ها synthetic هستند، policy تولید نیستند.

## ۲. دیتابیس / سازگاری و حریم خصوصی

- M015 [migration](../../services/backend/migrations/015_schedule_core.sql) افزایشی روی M014؛ ۱۵ migration، ۸۳ جدول FORCE RLS بدون جدول تازه. `resource_guard` از M009 و GiST exclusion از M004 استفاده می‌شوند. IAM owner همان NOLOGIN/NOBYPASSRLS قبلی است؛ grants scheduler فقط برای خواندن/درج و تغییر ستون‌های مشخص؛ دو runtime هیچ SELECT خام scheduler/occupancy ندارند. `b604_schedule` RPC محدود، sibling dispatcher IAM قبلی؛ helperهای global و trigger از PUBLIC revoke شده‌اند. هیچ dynamic SQL ورودی کاربر اجرا نمی‌شود.
- رزرو ابتدا scope/action، سایت و خدمت (`FOR SHARE`)، record/site link و provider/membership/account/scope (`FOR SHARE`) را بررسی می‌کند. هر candidate تکرار اعتبارسنجی می‌شود. سپس claim و guard موجود practitioner+canonical subject با ترتیب UUID پایدار `FOR UPDATE`؛ availability زیر قفل از snapshot تازه خوانده می‌شود؛ دو ردیف occupancy نیم‌باز `[start,end)` و event/claim/audit در همان transaction. SQLSTATE `23P01` یا تداخل business → 409 `slot_unavailable` عمومی؛ deadlock/serialization → 409 عمومی. سری، charge placeholder و event با یک exception همگی rollback. Preview قفل ظرفیت ندارد و هیچ تضمینی نمی‌دهد.
- رزرو و تغییر شیفت/exception/private block همان guard را می‌گیرند. زمان محلی سایت و instant داده‌شده باید تطابق داشته باشند؛ شکاف/زمان دوپهلو DST رد؛ تکرار با ساعت دیواری محلی، نه جمع دقیقه UTC. گام ۱۵ دقیقه و duration کاتالوگ ۳۰/۴۵/۶۰/۹۰. روزهای عبوری از نیمه‌شب/شیفت شبانه فعلا پشتیبانی نمی‌شوند. سفر دو نوبت حضوری در site متفاوت با بیشینه buffer نسخه معتبر دو محل؛ اگر یکی online است مطابق فرض B03 بدون buffer. بدون policy معتبر، buffer fixture صفر؛ نوشتن travel_policy از HTTP فعلا بسته، تست با seed مصنوعی. سیاست پیش‌فرض واقعی و تغییر policy تحت guard/impact باید جداگانه تایید و اجرا شوند.
- رزرو روی canonical subject مشترک تداخل را در همه مراکز رد می‌کند؛ دو پرونده provisional ناشناخته هنوز خودکار یکی نشده‌اند. در تست subject مشترک با fixture مجاز ساخته شده؛ identity merge/API واقعی گیت باز است. پاسخ conflict فقط code/message/correlation؛ نه site، record، ID نوبت/نام علت خصوصی. DTO agenda فقط workspace/scope خود؛ private block در کلینیک صرفاً به شکل نبود slot دیده می‌شود. دسترسی مستقیم حتی با UUID خارجی رد می‌شود.
- تغییر شیفت پس از update موقت دوباره همه نوبت‌های فعال آن محل/درمانگر را از لحاظ شیفت بررسی می‌کند و اگر نامعتبر شوند کل تغییر rollback. ایجاد break/leave متعارض نیز رد. در `revokeMembership` M014، eligibility از بین می‌رود؛ نوبت موجود، تاریخچه و ظرفیت آن باقی می‌ماند تا R/M دارای اختیار آن را لغو کند. تایید و ثبت جدید با provider نامعتبر رد. تغییر duration/activation خدمت همچنان 422 از M013 (حتی وقتی بی‌اثر به نظر می‌رسد)؛ مسیر impact/نسخه‌بندی در B06-04b لازم است. اسم snapshot نوبت ثابت است.
- نوبت کلینیک یک `visit_charge` با `needs_policy` و مبلغ NULL می‌گیرد؛ IRR فقط کد واحد fixture D08، بدون دریافت/قیمت/quote/refund. لغو charge را حذف یا refund نمی‌کند؛ تعیین تکلیف مالی B06-06. مطب مستقل charge ندارد. reason آزاد، exception اصلاحی، attendance/encounter، booking request، event/outbox delivery و جابه‌جایی هنوز پیاده نشده‌اند؛ به عنوان «تکمیل کل تقویم» گزارش نشود.

## ۳. شواهد آزمون اجراشده

- Node.js 24.24 و PostgreSQL **17.12 واقعی** disposable روی loopback (بسته PostgreSQL Debian استخراج‌شده در `/tmp`، بدون نصب یا credential تولید). `tsc -p tsconfig.build.json` و اجرای مستقیم `node --test --test-concurrency=1 tests/*.test.mjs` با سه URL محلی admin/migration/probe؛ pnpm موجود محیط 11 بود و تلاش `pnpm backend:typecheck` به دلیل اختلاف ساختار node_modules و نیاز purge متوقف شد، از همان compiler نصب‌شده workspace استفاده شد تا lockfile/dependencies تغییر نکند.
- نتیجه مجموعه: **۵۶ پاس، صفر fail، ۱ skip** از ۵۷ test/subtest (همان مرورگر اختیاری B06-03c). M001→M010، upgrade M011→M013→M014/M015، checksum/no-op و ۸۳ FORCE RLS واقعی؛ آزمون رگرسیون IAM و HTTPS قبلی حفظ شد. `validate_b05.py` PASS ایستا؛ قرارداد B05 بازنویسی نشده و parity کامل نیست.
- [آزمون جدید](../../services/backend/tests/zz-iam.test.mjs) دو درخواست concurrent از دو context و اتصال pool برای T مطب + R پذیرش دارای دعوت/مجوز؛ فقط یکی ۲۰۰ و دیگری ۴۰۹، ۲ occupancy؛ retry همان key، mismatch instant، outsider/role، preview آزاد پیش از رزرو و پس از conflict بدون slot، raw SELECT و helper deny. سری سه‌تایی با conflict رخداد سوم rollback؛ سری موفق، رد شیفت متعارض، تایید/لغو، ۳ event و آزادشدن occupancy. بیمار canonical مشترک بین دو provider رد، دو بیمار متفاوت با دو provider همزمان مجاز، سفر با buffer ۱۵ دقیقه و مرز زمانی مجاز، block خصوصی، break/leave و رد تغییر مخرب، revoke provider: حفظ تعهد و capacity، رد create/confirm جدید و cancel مجاز. charge fixture بدون مبلغ ثبت شد.

| پذیرش | شواهد این تحویل | باقی |
|---|---|---|
| AT-11–15 | ظرفیت مشترک، conflict عمومی، ثبت همزمان دو provider، subject مشترک، سفر و block/exception | identity reconciliation/سیاست سفر واقعی؛ projection P/G |
| AT-16 | سری ناقص rollback و سری موفق | سنجش بار و crash/outbox |
| AT-17–18 | رد تغییر shift متعارض، revision | preview impact، scope one/later/all reschedule و cancel |
| AT-19–26 | تایید و لغو تک‌نوبت و history، revoke/eligibility | request lifecycle، arrival/encounter/no-show/correction و سیاست D04 |

## ۴. ادامه B06-04b

- اضافه کردن projection و request P/G فقط در grant مشخص (D03 fixture در حد تایید مستقل؛ بدون grant ضمنی)، queue R و تصمیم atomic، withdraw/expire، pending بدون occupancy؛ سپس جابه‌جایی و cancel سری one/later/all با parent revision و revalidate ظرفیت، snapshot/history و تعیین تکلیف درخواست قدیم.
- shift preview با impact scope مجاز، اصلاح exception و block، تغییر travel تحت guard و اثر open appointments؛ provider/service duration/activation و membership issue workflow؛ تفویض/revoke action SCH عضویت‌های موجود؛ حفظ عدم افشای reason خارجی.
- attendance جدا از lifecycle، شروع/پایان ClinicalEncounter با care team فعال و یک encounter سراسری؛ no-show grace، correction، شروع حضوری بدون arrival فقط پس از سیاست D04 تاییدشده (در غیر این صورت fail closed). آزمون‌های race دو اتصال، rollback، role deny، P/G و revoke.
- هیچ اتصال فرانت تا B07؛ B06-05 تنها بعد از تکمیل و تحویل SCH. Browser E2E، قرارداد/typed client، سیاست‌های باز و publish واقعی گیت جداگانه دارند.
