const test = require('node:test');
const assert = require('node:assert/strict');
const { createClinic } = require('../src/clinic');
const { date, readValue, norm } = require('../src/format');
function start(...path) {
  const { act, field, getSnapshot: s } = createClinic();
  const run = (...steps) => {
    for (const step of steps) Array.isArray(step) ? field(...step) : act(step);
    return s();
  };
  run(...path);
  return { s, run };
}
test('Jalali dates, mixed Persian / Arabic digits and normalization', () => {
  assert.equal(date(0, true), 'شنبه ۱۲ اردیبهشت ۱۴۰۵');
  assert.equal(date(-7), 'شنبه ۵ اردیبهشت');
  assert.equal(readValue('۲۰۰٬٠٠٠'), 200000);
  assert.ok(Number.isNaN(readValue('-10')));
  assert.equal(norm('۰۹۱۲ 000 ٠٠١١'), '09120000011');
  assert.equal(norm('كريمي'), 'کریمی');
});
test('concurrent arrivals, payments, clock boundary and separate queues', () => {
  const { s, run } = start('clockAt:600');
  assert.deepEqual(
    s()
      .todayGroups()
      .group.map((a) => a.id),
    [101, 102, 103],
  );
  run('arrive:101', 'pay:101', 'fillMoney:200000', 'reviewPay', 'commitTx', 'commitTx');
  assert.equal(s().screen.name, 'receipt');
  assert.deepEqual(
    [101, 102, 103].map((id) => s().due(s().ap(id))),
    [400000, 500000, 0],
  );
  assert.equal(s().db.ledger.length, 7);
  run('back', 'clockAt:610');
  const g = s().todayGroups();
  assert.deepEqual(
    g.late.map((a) => a.id),
    [117, 103],
  );
  assert.deepEqual(
    g.arrived.map((a) => a.id),
    [101, 102],
  );
  assert.equal(g.group[0].t, 660);
  assert.equal(
    new Set(
      Object.values(g)
        .flat()
        .map((x) => x.id),
    ).size,
    7,
  );
});
test('7 visits, filter, branch selection and isolated last visit', () => {
  const { s, run } = start('seven', 'expandGroup:1050');
  const list = s().todayGroups().group;
  assert.equal(list.length, 7);
  run('details:' + list[6].id, 'back', 'arrive:' + list[6].id, 'dismiss');
  assert.equal(s().expandedAt, 1050);
  assert.equal(list.filter((a) => a.status === 'in').length, 1);
  run('todayProvider:6', 'new', 'pick:0');
  assert.equal(s().draft.p, 6);
  run(['branch', 0]);
  assert.equal(s().draft.p, 0);
  run('back', 'back', 'switch:0');
  assert.equal(s().todayProvider, -1);
});
test('registration requires guardian, persists to four repeat appointments', () => {
  const { s, run } = start(
    'new',
    'addClient',
    ['name', 'مراجع آزمایشی'],
    ['age', '۶'],
    ['ageBlur'],
    ['phone', '۰۹۱۲ ۰۰۰ ۰۰۵۵'],
    'saveClient',
  );
  assert.equal(s().screen.name, 'register');
  run(
    ['guardian', 'سرپرست آزمایشی'],
    'saveClient',
    ['repeat', true],
    'slots',
    'slot:0:870',
    'review',
    'commit',
    'commit',
  );
  assert.equal(s().screen.count, 4);
  assert.deepEqual(
    s()
      .current()
      .filter((a) => a.c === 10)
      .map((a) => a.d),
    [0, 7, 14, 21],
  );
  run('back');
  assert.equal(s().screen.name, 'home');
});
test('blocked selection, suggestions and final conflict keep draft intact', () => {
  const { s, run } = start('new', 'pick:6', 'slots', 'slot:0:690');
  assert.deepEqual(s().modal.alt, [
    [0, 870],
    [0, 900],
    [0, 930],
  ]);
  const count = s().current().length;
  run('alt:0:870', 'review', ['race', true], 'commit');
  assert.equal(s().modal.race, true);
  assert.equal(s().current().length, count);
  assert.equal(s().draft.c, 6);
  const [d, t] = s().modal.alt[0];
  run('alt:' + d + ':' + t, 'review', 'commit');
  assert.equal(s().current().length, count + 1);
});
test('accepting a change keeps original until successful final check', () => {
  const { s, run } = start('request:104', 'accept:104', 'slot:1:600', 'review', ['race', true], 'commit');
  assert.equal(s().ap(104).t, 660);
  assert.equal(s().req(104).state, 'open');
  const [d, t] = s().modal.alt[0];
  run('alt:' + d + ':' + t, 'review', 'commit');
  assert.equal(s().ap(104).t, t);
  assert.equal(s().req(104).state, 'changed');
  assert.equal(s().screen.id, 104);
});
test('reject requires reason and keeps original visit', () => {
  const { s, run } = start('request:104', 'reject:104', 'saveReject:104');
  assert.equal(s().modal.key, 'reject');
  run(['rejectReason', 'در دسترس نیست'], 'saveReject:104');
  assert.equal(s().req(104).state, 'rejected');
  assert.equal(s().ap(104).t, 660);
});
test('weekly reschedule then cancel only one visit', () => {
  const { s, run } = start('details:106', 'move:106', 'moveScope:106:1', 'slot:0:870', 'review', 'commit');
  assert.equal(s().screen.count, 4);
  assert.deepEqual(
    [106, 114, 115, 116].map((id) => s().ap(id).t),
    [870, 870, 870, 870],
  );
  run('details:106', 'cancel:106', 'cancelScope:106:0', 'cancelOk:106:0');
  assert.equal(s().ap(106).status, 'cancel');
  assert.equal(s().ap(114).status, 'set');
});
test('a shift impact blocks deletion, safe edits preserve appointments', () => {
  const { s, run } = start('root:calendar', 'shifts', 'editShift:0', ['leave', true], 'impact');
  const n = s().current().length;
  assert.equal(s().modal.list.length, 2);
  run('saveShift');
  assert.equal(s().shift(0, 0, 0).leave, false);
  run(['leave', false], ['end', 990], 'impact', 'saveShift');
  assert.equal(s().shift(0, 0, 0).end, 990);
  assert.equal(s().current().length, n);
});
test('other branch data redacted on the timeline', () => {
  const { s } = start();
  s().db.appointments.push({ id: 900, b: 1, p: 0, d: 0, t: 960, m: 45, c: 4, status: 'set' });
  const hold = s()
    .intervals(0, 0)
    .find((a) => a.t === 960);
  assert.deepEqual(hold, { mode: 'در دسترس نیست', t: 960, m: 45, p: 0 });
});
test('offline writes blocked, manual retry only', () => {
  const { s, run } = start('network', 'arrive:101', 'pay:101', 'fillMoney:200000', 'reviewPay', 'commitTx');
  assert.equal(s().ap(101).status, 'set');
  assert.equal(s().paid(s().ap(101)), 0);
  run('network');
  assert.equal(s().paid(s().ap(101)), 0);
  run('reviewPay', 'commitTx', 'back', 'new', 'pick:6', 'slots', 'slot:0:870', 'review', 'network', 'commit');
  assert.equal(s().screen.name, 'review');
  assert.equal(s().draft.t, 870);
  run('network', 'commit');
  assert.equal(s().screen.name, 'success');
});
test('discount, split tender, refund and corrections retain original receipt', () => {
  const { s, run } = start('pay:101', 'discount:10', 'method:1', 'fillMoney:200000', 'reviewPay', 'commitTx');
  const a = s().ap(101),
    first = s().screen.id;
  assert.equal(s().due(a), 340000);
  run(
    'pay:101',
    'fillMoney:340000',
    'reviewPay',
    'commitTx',
    'pay:101',
    'kind:1',
    ['amount', '۵۰۰۰۰'],
    'reviewPay',
  );
  assert.equal(s().modal, null);
  run(
    ['reason', 'اصلاح حساب'],
    'reviewPay',
    'commitTx',
    'pay:101',
    'kind:2',
    ['amount', '۱۰۰۰۰'],
    ['reason', 'آزمون'],
    'reviewPay',
    'commitTx',
  );
  assert.equal(s().due(a), 60000);
  assert.equal(s().paid(a, first), 200000);
  assert.equal(s().tx(first).total, 540000);
  assert.equal(s().byMethod('cash'), 450000);
  assert.equal(s().byMethod('pos'), 1480000);
});
test('cash mismatch requires note and closes active branch only', () => {
  const { s, run } = start('root:cash', 'closeDay', ['pos', '1200000'], ['cash', '240000'], 'checkClose');
  assert.equal(s().modal, null);
  run(['note', 'اختلاف آزمایشی'], 'checkClose', 'saveClose');
  assert.equal(s().db.closures[0].cash, 240000);
  assert.equal(s().db.closures[1], null);
  run('back', 'root:home', 'pay:101', 'fillMoney:200000', 'reviewPay');
  assert.equal(s().modal, null);
  assert.equal(s().paid(s().ap(101)), 0);
});
test('back dismisses a sheet then restores scroll, draft and search', () => {
  const { s, run } = start('new', ['query', 'رها']);
  s().setScroll(125);
  run('pick:6', 'slots', 'slot:0:690', 'back', 'back');
  assert.equal(s().screen.name, 'service');
  assert.equal(s().draft.c, 6);
  run('back');
  assert.equal(s().query, 'رها');
  assert.equal(s().scroll, 125);
});
