# B05 — قراردادهای ماشین‌خوان

این پوشه **طرح و قرارداد مرجع** است. B06-02 migration اجرایی جدا در services/backend/migrations دارد؛ [شواهد اجرای واقعی](../B06-02-MIGRATIONS.md).

| فایل | نقش |
|---|---|
| [schema.sql](schema.sql) | DDL مرجع PostgreSQL 17 با ۷۹ جدول، composite FK، unique، exclusion و RLS fail-closed؛ نه migration production |
| [schema-map.tsv](schema-map.tsv) | نگاشت ۷۲ مفهوم B03 به جداول/خانواده مجوز (برخی مفاهیم چند جدول، AgeSnapshot در patient_record) |
| [openapi.json](openapi.json) | OpenAPI 3.1، ۱۱۷ مسیر، ۱۳۵ operation، ۱۷۲ schema؛ x-action-id و x-role-gates فقط metadata، نه enforcement |
| [api-action-map.tsv](api-action-map.tsv) | نگاشت تمام ۸۳ action اصلی، auth operations اضافه، P1/policy-gate و cash reopen unavailable |
| [acceptance-map.tsv](acceptance-map.tsv) | تمام ۵۵ AT همراه سناریو اصلی، قرارداد/جدول و نوع تست planned |
| [authorization-tests.tsv](authorization-tests.tsv) | ۵۸۱ حالت نقش پایه، plus negative scenarios برای اجرای آینده |
| [validate_b05.py](validate_b05.py) | اعتبارسنجی ایستا با Python و jsonschema؛ بدون دیتابیس/سرور |

## بررسی انجام‌شده

در ۲۸ دسامبر ۲۰۲۶ از ریشه ریپو:

```sh
python docs/backend/contracts/validate_b05.py
```

خروجی: PASS static: 79 tables, 72 source entities, all FK targets/unique keys and RLS declarations; 117 paths, 135 operations, 172 JSON schemas; 83 actions, 55 AT rows, 581 role cases; 9 DTO examples.

در بررسی اولیه B05 ابزار Pg server/psql/Docker حاضر نبود؛ PostgreSQL execution، schema migration، full OpenAPI spec lint و TypeScript codegen، role/policy runtime، backend integration/race/security/load/restore test **اجرا نشده‌اند**. Python jsonschema برای schema components و examples اجرا شده؛ این بررسی اثبات اعتبار کامل OAS یا PostgreSQL SQL نیست. فایل TSV trace testها planned باقی مانده‌اند، نه passed. همه داده‌ها synthetic.
B06 باید executable migration و role policies/guards/triggers بسازد، spec lint/codegen رسمی ابزار انتخابی را اجرا کند، قرارداد را با implementation تطبیق دهد و نتایج واقعی را ثبت کند. از schema.sql به صورت مستقیم روی DB واقعی استفاده نشود.

## B06-07 — قرارداد جاری اجرا

[openapi.synthetic.json](openapi.synthetic.json) مرجع API synthetic جاری (/v1، ۱۵۰ operation) است؛ [runtime-parity.json](runtime-parity.json) اختلاف با B05 (۱۲۲ متناظر، ۲۸ اضافه، ۲ جایگزین و ۱۱ غیرفعال) را ثبت می‌کند. فایل B05 تاریخی حذف یا بازنویسی نشده. از ریشه `pnpm api:generate`، `pnpm api:check` و `pnpm api:test`، سپس `pnpm backend:test` با DB disposable. Redocly lint و openapi-typescript اجرا و pin شده‌اند؛ [شواهد واقعی و حدود](../B06-07-CONTRACT-CLIENT.md). ۵۵ معیار/۵۸۱ حالت پایه در TSV یک matrix طراحی هستند و این بررسی به معنای pass تک‌تک آنها نیست.
