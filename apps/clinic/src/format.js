const { toJalaali } = require('jalaali-js');
const seed = require('./sample.json');
const fa = (value) => String(value).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]);
const latin = (value) =>
  String(value)
    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const norm = (v) =>
  latin(v)
    .replace(/[\s‌\-]/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک');
const num = (n) => fa(String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '٬'));
const isolate = (s) => '\u2066' + s + '\u2069';
const money = (n) => isolate((n < 0 ? '−' : '') + num(n)) + ' تومان';
const readValue = (s) => {
  const v = latin(s).replace(/[,٬]/g, '');
  return /^\d+$/.test(v) && Number.isSafeInteger(+v) ? +v : NaN;
};
const phone = (v) => isolate(fa(v.slice(0, 4) + ' ' + v.slice(4, 7) + ' ' + v.slice(7)));
const clock = (t) => fa([Math.floor(t / 60), t % 60].map((n) => String(n).padStart(2, '0')).join(':'));
const time = (t) => isolate(clock(t));
const range = (t, m) => isolate(clock(t) + ' – ' + clock(t + m));
const week = (d) => ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'][((d % 7) + 7) % 7];
const months = 'فروردین اردیبهشت خرداد تیر مرداد شهریور مهر آبان آذر دی بهمن اسفند'.split(' ');
const day = (d) => {
  const v = new Date(Date.parse(seed.isoDay + 'T00:00:00Z') + d * 86400000);
  return toJalaali(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
};
const dom = (d) => fa(day(d).jd);
const shortDate = (d) => dom(d) + ' ' + months[day(d).jm - 1];
const date = (d, year = false) => week(d) + ' ' + shortDate(d) + (year ? ' ' + fa(day(d).jy) : '');
const dt = (d, t) => date(d) + '، ' + time(t);
const statusNames = { set: 'قطعی', in: 'وارد شده', done: 'انجام‌شده', absent: 'عدم حضور', cancel: 'لغوشده' };
const kindLabel = { pay: 'دریافت', refund: 'بازپرداخت', plus: 'اصلاح افزایشی', minus: 'اصلاح کاهشی' };
const methodLabel = { pos: 'کارت‌خوان', cash: 'نقدی' };
module.exports = {
  fa,
  latin,
  norm,
  num,
  money,
  readValue,
  phone,
  clock,
  time,
  range,
  week,
  dom,
  shortDate,
  date,
  dt,
  statusNames,
  kindLabel,
  methodLabel,
};
