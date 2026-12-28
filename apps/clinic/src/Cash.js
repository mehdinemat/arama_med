import React from 'react';
import { View as V } from 'react-native';
import {
  C,
  useClinic,
  grow,
  center,
  card,
  Row,
  Stack,
  T,
  Small,
  H,
  Button,
  Link,
  IB,
  Panel,
  Box,
  Section,
  Tile,
  Pill,
  Status,
  Item,
  Lines,
  Note,
  Empty,
  Seg,
  Chips,
  Field,
} from './ui';
import { fa, money, readValue, time, shortDate, date, dt, kindLabel, methodLabel } from './format';
import { Page } from './Page';

import { LinearGradient } from 'expo-linear-gradient';
export function TxItem({ x }) {
  const { ap, client } = useClinic(),
    out = x.amount < 0;
  return (
    <Item
      a={'receipt:' + x.no}
      title={client(ap(x.id).c)}
      sub={kindLabel[x.kind] + ' · ' + methodLabel[x.method] + ' · ' + shortDate(x.d)}
      icon={out ? 'arrow-up-left' : 'arrow-down-right'}
      tone={out ? 'red' : 'teal'}
      tail={<Small c={out ? C.red : C.dark}>{money(x.amount)}</Small>}
    />
  );
}
export function CashScreen() {
  const { todayTx, db, branch, branchName, debts, byMethod, sum, small } = useClinic(),
    xs = todayTx(),
    close = db.closures[branch];
  return (
    <Page
      root
      title="صندوق"
      action={<IB a="report" icon="chart-no-axes-column" label="گزارش وصولی و بدهی" ring />}
    >
      <Stack>
        <Row between>
          <T w={400} s={14} h={1.9}>
            {date(0, true)}
          </T>
          <Pill tone={close ? 'gray' : 'teal'} icon={close ? 'lock-keyhole' : 'circle-check'}>
            {close ? 'بسته' : 'صندوق باز'}
          </Pill>
        </Row>
        <LinearGradient
          colors={['#087d77', '#065c59']}
          start={{ x: 0, y: 0.1 }}
          end={{ x: 1, y: 0.9 }}
          style={{ padding: small ? 14 : 18, borderRadius: 21 }}
        >
          <Small c="#d4fcf6">خالص وصولی امروز</Small>
          <H level={1} s={24.8} c="white" style={{ marginTop: 5, marginBottom: 12 }}>
            {money(sum(xs))}
          </H>
          <Row between style={{ paddingTop: 12, borderTopWidth: 1, borderTopColor: '#ffffff33' }}>
            {['pos', 'cash'].map((m) => (
              <V key={m}>
                <Small c="#d4fcf6">{methodLabel[m]}</Small>
                <T c="white" s={16} w={750}>
                  {money(byMethod(m))}
                </T>
              </V>
            ))}
          </Row>
        </LinearGradient>
        <Box>
          <Item
            a="report"
            icon="chart-no-axes-column"
            title="گزارش وصولی و بدهی"
            sub={'بدهی باز · ' + money(debts())}
          />
          <Item
            a="closeDay"
            icon="wallet"
            tone="blue"
            title={close ? 'صورت بستن صندوق' : 'مرور و بستن صندوق'}
            sub={branchName()}
          />
        </Box>
        <V>
          <Section title="تراکنش‌های امروز" tail={<Pill>{fa(xs.length)} تراکنش</Pill>} />
          {xs.length ? (
            <Box>
              {xs.reverse().map((x) => (
                <TxItem key={x.no} x={x} />
              ))}
            </Box>
          ) : (
            <Empty icon="wallet" title="تراکنشی ثبت نشده است" sub="برای دریافت، وارد کارت نوبت شوید.">
              <Link a="root:home" end="arrow-left">
                امروز
              </Link>
            </Empty>
          )}
        </V>
      </Stack>
    </Page>
  );
}
export function ReportScreen() {
  const { todayTx, owing, sum, debts, client, branchName, due } = useClinic(),
    xs = todayTx(),
    out = owing();
  return (
    <Page title="وصولی و بدهی">
      <Stack>
        <Section title={branchName()} tail={<Pill>{date(0)}</Pill>} />
        <Panel>
          <Lines
            rows={[
              ['دریافت امروز', money(sum(xs.filter((x) => x.kind === 'pay')))],
              ['بازپرداخت امروز', money(-sum(xs.filter((x) => x.kind === 'refund')))],
              ['اصلاحات امروز', money(sum(xs.filter((x) => ['minus', 'plus'].includes(x.kind))))],
              ['خالص وصولی امروز', money(sum(xs)), true],
              ['کل بدهی باز', money(debts()), true],
            ]}
          />
        </Panel>
        <Note tone="gray">بدهی باز شامل ماندهٔ همهٔ جلسه‌های انجام‌شده و عدم حضور این شعبه تا امروز است.</Note>
        {out.length ? (
          <Box>
            {out.map((a) => (
              <Item
                key={a.id}
                a={'pay:' + a.id}
                title={client(a.c)}
                icon="hand-coins"
                tone="orange"
                sub={dt(a.d, a.t)}
                tail={<T w={650}>{money(due(a))}</T>}
              />
            ))}
          </Box>
        ) : (
          <Empty title="بدهی بازی وجود ندارد" icon="circle-check" />
        )}
      </Stack>
    </Page>
  );
}
export const diffs = (x, byMethod) =>
  ['pos', 'cash'].map((m) => [
    'اختلاف ' + methodLabel[m],
    Number.isFinite(x[m]) ? money(x[m] - byMethod(m)) : '—',
  ]);
export function CloseDayScreen() {
  const { db, branch, branchName, counts, byMethod, sum, todayTx } = useClinic(),
    x = db.closures[branch];
  return (
    <Page
      title={x ? 'صورت صندوق' : 'بستن صندوق روزانه'}
      foot={
        !x && (
          <Button a="checkClose" icon="list-checks">
            مرور نهایی
          </Button>
        )
      }
    >
      <Stack>
        <Panel>
          <Lines
            rows={[
              [branchName(), date(0, true)],
              ['کارت‌خوان ثبت‌شده', money(byMethod('pos'))],
              ['نقدی ثبت‌شده', money(byMethod('cash'))],
              ['خالص وصولی', money(sum(todayTx())), true],
            ]}
          />
        </Panel>
        {x ? (
          <Panel>
            <Lines
              rows={[
                ['کارت‌خوان واقعی', money(x.pos)],
                ['نقدی واقعی', money(x.cash)],
                ...diffs(x, byMethod),
                x.reason && ['شرح', x.reason],
                ['وضعیت', <Pill tone="teal">بسته شد</Pill>],
              ]}
            />
          </Panel>
        ) : (
          <>
            <V>
              <Field
                id="pos"
                label="گزارش کارت‌خوان (تومان)"
                ph="مبلغ واقعی"
                value={counts.pos}
                currency
                suffix="تومان"
              />
              <Field
                id="cash"
                label="شمارش نقدی (تومان)"
                ph="مبلغ واقعی"
                value={counts.cash}
                currency
                suffix="تومان"
              />
              <Panel style={{ marginBottom: 14 }}>
                <Lines rows={diffs({ pos: readValue(counts.pos), cash: readValue(counts.cash) }, byMethod)} />
              </Panel>
              <Field
                id="note"
                label="شرح اختلاف"
                ph="در صورت اختلاف الزامی است"
                value={counts.note}
                max={140}
              />
            </V>
            <Note tone="orange">
              پس از بستن صندوق، امکان ثبت مالی دیگری برای امروز در این شعبه وجود ندارد.
            </Note>
          </>
        )}
      </Stack>
    </Page>
  );
}
export function estimate(state, a) {
  const { finance: f, bill, paid } = state;
  const n = readValue(f.amount),
    inc = ['pay', 'plus'].includes(f.kind),
    after = bill(a, f.off) - paid(a) + (inc ? -n : n);
  if (!n || (inc ? after < 0 : n > paid(a))) return null;
  return [
    after < 0 ? 'قابل بازپرداخت' : 'مانده پس از ثبت',
    <T s={14} c={C.dark} w={750}>
      {money(Math.abs(after))}
    </T>,
  ];
}
export function PayScreen() {
  const state = useClinic();
  const { finance: f, ap, screen, db, branch, payments, paid, bill, fee, client, service } = state,
    a = ap(screen.id);
  const k = f.kind,
    charge = ['pay', 'plus'].includes(k),
    bal = bill(a, f.off) - paid(a),
    limit = charge ? bal : paid(a),
    closed = db.closures[branch],
    items = payments(a),
    allow = limit > 0 && !closed,
    preview = estimate(state, a);
  return (
    <Page
      title={k === 'pay' ? 'پرداخت نوبت' : kindLabel[k]}
      foot={
        allow && (
          <Button a="reviewPay" icon="receipt-text">
            مرور {k === 'pay' ? 'پرداخت' : kindLabel[k]}
          </Button>
        )
      }
    >
      <Stack gap={10}>
        <Panel>
          <Row between>
            <V style={grow}>
              <H>{client(a.c)}</H>
              <Small>
                {service(a.s)} · {time(a.t)} · {shortDate(a.d)}
              </Small>
            </V>
            <Status a={a} />
          </Row>
        </Panel>
        <Panel>
          <Lines
            compact
            rows={[
              ['هزینهٔ خدمت', money(fee(a))],
              [a.status === 'cancel' ? 'کسر بابت لغو' : 'تخفیف مجاز', money(fee(a) - bill(a, f.off))],
              ['پرداخت‌شده', money(paid(a))],
              [bal < 0 ? 'قابل بازپرداخت' : 'مانده', money(Math.abs(bal)), true],
            ]}
          />
        </Panel>
        {closed && (
          <Note icon="lock-keyhole" tone="orange">
            صندوق امروز این شعبه بسته است. فقط مرور رسیدها امکان‌پذیر است.
          </Note>
        )}
        {!closed && !!items.length && (
          <Seg
            a="kind"
            selected={k === 'pay' ? 0 : k === 'refund' ? 1 : 2}
            items={['دریافت', 'بازپرداخت', 'اصلاح']}
          />
        )}
        {['minus', 'plus'].includes(k) && (
          <Seg a="sign" selected={k === 'minus' ? 0 : 1} items={['کاهش دریافتی', 'افزایش دریافتی']} />
        )}
        {k === 'pay' && !items.length && !closed && a.status !== 'cancel' && (
          <Row between>
            <Small w={750} c={C.ink}>
              تخفیف مجاز
            </Small>
            <Chips
              a="discount"
              selected={f.off}
              items={[
                [0, 'بدون تخفیف'],
                [5, '۵٪'],
                [10, '۱۰٪'],
              ]}
            />
          </Row>
        )}
        {allow ? (
          <>
            <Panel>
              <Field
                id="amount"
                label={'مبلغ ' + kindLabel[k] + ' (تومان)'}
                value={f.amount}
                ph="۰"
                currency
                suffix="تومان"
                mb={8}
              />
              <Chips
                a="fillMoney"
                items={[
                  [limit, charge ? 'کل مانده' : 'کل دریافتی'],
                  limit > 200000 && [200000, '۲۰۰٬۰۰۰ تومان'],
                  limit > 1 && [Math.round(limit / 2), 'نصف مبلغ'],
                ].filter(Boolean)}
                style={{ marginBottom: 8 }}
              />
              {!!f.amount &&
                (preview ? (
                  <Lines compact trim={false} rows={[preview]} />
                ) : (
                  <Small c={C.red}>مبلغ مجاز وارد کنید.</Small>
                ))}
            </Panel>
            <Seg
              a="method"
              selected={f.method === 'pos' ? 0 : 1}
              items={['کارت‌خوان', 'نقدی']}
              icons={['credit-card', 'banknote']}
            />
            {k !== 'pay' && (
              <Field
                id="reason"
                label={'دلیل ' + kindLabel[k] + ' (الزامی)'}
                value={f.reason}
                max={140}
                ph="علت را بنویسید"
                mb={8}
              />
            )}
            <Note tone="gray" icon="shield-check">
              فقط مبلغ و روش عملیات ثبت می‌شود. هیچ اطلاعات بانکی وارد نکنید.
            </Note>
          </>
        ) : (
          !closed && (
            <Note tone="gray">
              {!limit && charge ? 'مانده‌ای برای دریافت وجود ندارد.' : 'مبلغی برای این عملیات در دسترس نیست.'}
            </Note>
          )
        )}
        {!!items.length && (
          <V>
            <Section title="سابقه و رسیدها" />
            <Box>
              {items.reverse().map((x) => (
                <TxItem key={x.no} x={x} />
              ))}
            </Box>
          </V>
        )}
      </Stack>
    </Page>
  );
}
export function ReceiptScreen() {
  const { screen, tx, ap, paid, fee, branchName, client, service } = useClinic();
  const x = tx(screen.id),
    a = ap(x.id),
    net = paid(a, x.no),
    left = (x.total ?? fee(a)) - net;
  return (
    <Page
      title={'رسید ' + kindLabel[x.kind]}
      foot={
        <Button a={screen.fresh ? 'root:home' : 'back'}>{screen.fresh ? 'بازگشت به امروز' : 'بازگشت'}</Button>
      }
    >
      <Stack>
        <V style={[card, { borderRadius: 22, overflow: 'hidden' }]}>
          <V style={[center, { padding: 16 }]}>
            <Tile icon="circle-check" large size={34} />
            <H style={{ marginTop: 8 }}>
              {screen.fresh ? 'عملیات با موفقیت ثبت شد' : 'رسید شمارهٔ ' + fa(x.no)}
            </H>
            <H level={1} c={C.teal}>
              {money(Math.abs(x.amount))}
            </H>
            <Small>
              {kindLabel[x.kind]} · {methodLabel[x.method]} · رسید نمایشی
            </Small>
          </V>
          <V style={{ height: 2, borderWidth: 1, borderStyle: 'dashed', borderColor: '#dce8e7' }} />
          <V style={{ paddingHorizontal: 18, paddingVertical: 16 }}>
            {['left', 'right'].map((k) => (
              <V
                key={k}
                style={{
                  position: 'absolute',
                  [k]: -10,
                  top: -12,
                  backgroundColor: C.bg,
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                }}
              />
            ))}
            <Lines
              trim={false}
              rows={[
                ['آراما کلینیک', branchName()],
                ['شمارهٔ رسید', fa(x.no)],
                ['تاریخ صدور', date(x.d, true) + (x.stamp ? ' · ' + time(x.stamp) : '')],
                ['مراجع', client(a.c)],
                ['نوبت ' + fa(a.id), x.visit || dt(a.d, a.t)],
                [service(a.s), money(fee(a))],
                ['تخفیف / کسر', money(fee(a) - (x.total ?? fee(a)))],
                ['خالص پرداخت تا این رسید', money(net)],
                [left < 0 ? 'قابل بازپرداخت' : 'مانده در زمان صدور', money(Math.abs(left)), true],
                x.reason && ['دلیل', x.reason],
              ]}
            />
          </V>
        </V>
        <Button a={'pay:' + a.id} variant="outline">
          سابقه و اصلاح مالی
        </Button>
      </Stack>
    </Page>
  );
}
