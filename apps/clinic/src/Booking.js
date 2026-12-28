import React from 'react';
import { View as V } from 'react-native';
import {
  C,
  useClinic,
  grow,
  center,
  edge,
  Row,
  Stack,
  T,
  Small,
  H,
  Press,
  Button,
  Link,
  IB,
  Panel,
  Box,
  Section,
  Tile,
  Avatar,
  Pill,
  ClientItem,
  Lines,
  Note,
  Empty,
  Chips,
  Check,
  Select,
  Grid,
  Slot,
} from './ui';
import { fa, money, clock, time, range, week, dom, date, dt } from './format';
import { Page } from './Page';

import { Directory } from './Visits';
function Wizard({ title, n, children, foot }) {
  const { draft: f } = useClinic(),
    step = f.edit ? n - 2 : n,
    total = f.edit ? 2 : 4;
  return (
    <Page title={f.edit ? (f.accept ? 'تغییر درخواستی' : 'جابه‌جایی نوبت') : 'نوبت جدید'} foot={foot}>
      <Row gap={6} style={{ marginTop: 4, marginBottom: 10 }}>
        {Array.from({ length: total }, (_, i) => (
          <V
            key={i}
            style={{ height: 4, flex: 1, borderRadius: 4, backgroundColor: i < step ? C.teal : '#d9e7e6' }}
          />
        ))}
      </Row>
      <Row between style={{ marginBottom: 14 }}>
        <H level={1}>{title}</H>
        <Small>
          مرحلهٔ {fa(step)} از {fa(total)}
        </Small>
      </Row>
      {children}
    </Page>
  );
}
function Brief() {
  const { draft: f, db, provider, client } = useClinic();
  return (
    <Panel>
      <Row>
        <Avatar id={f.c} />
        <V style={grow}>
          <H level={3}>{client(f.c)}</H>
          <Small>
            {provider(f.p)} · {fa(f.m)} دقیقه · {db.branches[f.b]}
          </Small>
        </V>
      </Row>
    </Panel>
  );
}
export function SelectScreen() {
  return (
    <Wizard n={1} title="انتخاب مراجع">
      <Directory book />
    </Wizard>
  );
}
export function ServiceScreen() {
  const { draft: f, db, roster, provider } = useClinic();
  return (
    <Wizard
      n={2}
      title="مشخصات جلسه"
      foot={
        <Button a="slots" icon="calendar-days">
          انتخاب زمان
        </Button>
      }
    >
      <Box style={{ marginBottom: 14 }}>
        <ClientItem id={f.c} book />
      </Box>
      <Select id="branch" label="شعبه" value={f.b} options={db.branches.map((b, i) => [i, b])} />
      <Select
        id="service"
        label="خدمت"
        value={f.s}
        options={db.services.map((s, i) => [i, s.name + ' · ' + money(s.fee)])}
      />
      <Select
        id="provider"
        label="کاردرمانگر"
        value={f.p}
        options={roster(f.b).map((i) => [i, provider(i)])}
      />
      <H level={3} style={{ marginBottom: 8 }}>
        مدت جلسه
      </H>
      <Chips
        a="duration"
        items={[30, 45, 60, 90].map((t) => [t, fa(t) + ' دقیقه'])}
        selected={f.m}
        style={{ marginBottom: 14 }}
      />
      <Check id="repeat" value={f.repeat}>
        تکرار هفتگی برای ۴ جلسه
      </Check>
      <Small>آزاد بودن زمان برای تک‌تک جلسه‌ها بررسی می‌شود.</Small>
    </Wizard>
  );
}
export function RangePicker({ d, a = 'day', step = 1, label = date(d, true) }) {
  return (
    <Row between gap={5} wrap={false} style={{ paddingVertical: 6 }}>
      <IB a={a + ':' + (d - step)} icon="chevron-right" ring label="بازهٔ قبل" />
      <T align="center" w={750}>
        {label}
      </T>
      <IB a={a + ':' + (d + step)} icon="chevron-left" ring label="بازهٔ بعد" />
    </Row>
  );
}
export function SlotsScreen() {
  const { draft: f, shift, req, ap, getSlots, conflict, times, big } = useClinic();
  const h = shift(f.b, f.p, f.d),
    r = f.accept ? req(f.edit) : null,
    ts = getSlots(f.b, f.p, f.d, f.m);
  const values = ts.map((t) => [t, conflict(f.d, t)]),
    quick = values
      .filter((x) => !x[1])
      .map((x) => x[0])
      .filter((t, i, arr) => !i || t - arr[i - 1] > 15 || i % 2 === 0)
      .slice(0, 3);
  const first = Math.floor(f.d / 5) * 5;
  return (
    <Wizard
      n={3}
      title="انتخاب زمان"
      foot={
        <Button a="review" disabled={f.t == null}>
          {f.t == null ? 'مرور نوبت' : 'مرور نوبت · ' + time(f.t)}
        </Button>
      }
    >
      <Brief />
      {!!f.edit && (
        <Note style={{ marginTop: 8 }}>
          نوبت فعلی {dt(ap(f.edit).d, ap(f.edit).t)} تا ثبت تغییر برقرار است.
          {f.future ? ' تغییر برای این جلسه و جلسه‌های آینده اعمال می‌شود.' : ''}
        </Note>
      )}
      {r && (
        <Button a={'slot:' + r.wantD + ':' + r.wantT} variant="subtle" style={{ marginTop: 8 }}>
          پیشنهاد مراجع · {dt(r.wantD, r.wantT)}
        </Button>
      )}
      <RangePicker d={f.d} a="bookDay" step={5} />
      <Grid n={big ? 3 : 5} gap={6}>
        {times(first, first + 5, 1).map((d) => {
          const on = f.d === d,
            c = on ? 'white' : C.muted;
          return (
            <Press
              key={d}
              label={date(d)}
              a={'bookDay:' + d}
              selected={on}
              style={[
                center,
                edge,
                {
                  backgroundColor: on ? C.teal : 'white',
                  paddingVertical: 6,
                  borderRadius: 12,
                  gap: 2,
                  flexGrow: 1,
                },
              ]}
            >
              <T s={12.64} w={650} h={1.55} c={c}>
                {week(d)}
              </T>
              <T s={17} w={750} h={1.55} c={c}>
                {dom(d)}
              </T>
            </Press>
          );
        })}
      </Grid>
      {!!quick.length && (
        <Stack gap={8} style={{ marginTop: 14 }}>
          <Small>نزدیک‌ترین زمان‌های آزاد این روز</Small>
          <Row>
            {quick.map((t) => (
              <Button
                key={t}
                a={'quick:' + f.d + ':' + t}
                variant={t === f.t ? 'primary' : 'subtle'}
                icon="clock-3"
                size={16}
                style={[grow, { paddingHorizontal: 6 }, big && { flexBasis: '40%' }]}
              >
                {time(t)}
              </Button>
            ))}
          </Row>
        </Stack>
      )}
      <Section
        title="همهٔ زمان‌ها"
        tail={
          h.leave ? (
            <Pill tone="orange">مرخصی</Pill>
          ) : (
            <Pill tone="teal">شیفت {range(h.start, h.end - h.start)}</Pill>
          )
        }
      />
      {ts.length ? (
        <Grid n={big ? 2 : 3}>
          {values.map(([t, reason]) => (
            <Slot
              key={t}
              a={'slot:' + f.d + ':' + t}
              primary={time(t)}
              sub={reason || 'آزاد'}
              busy={!!reason}
              on={t === f.t}
            />
          ))}
        </Grid>
      ) : (
        <Empty icon="calendar-off" title="زمانی برای این روز نمانده است" sub="روز دیگری را انتخاب کنید.">
          <Link a={'bookDay:' + (f.d + 1)} end="arrow-left">
            روز بعد
          </Link>
        </Empty>
      )}
    </Wizard>
  );
}
export function ReviewScreen() {
  const { draft: f, db, series, ap, service } = useClinic(),
    group = series(f.d, f.t);
  return (
    <Wizard
      n={4}
      title="مرور و تأیید"
      foot={
        <Button a="commit" icon="check">
          {f.edit ? 'ثبت تغییر' : 'تأیید و ثبت نوبت'}
        </Button>
      }
    >
      <Stack>
        <Brief />
        <Panel>
          <Lines
            rows={[
              ['شعبه', db.branches[f.b]],
              ['خدمت', service(f.s)],
              f.edit && ['زمان قبلی', dt(ap(f.edit).d, ap(f.edit).t)],
              ...group.map((x, i) => [
                group.length > 1 ? 'جلسهٔ ' + fa(i + 1) : 'تاریخ و ساعت',
                dt(x.d, x.t),
                true,
              ]),
              ['هزینهٔ هر جلسه', money(db.services[f.s].fee)],
            ]}
          />
        </Panel>
        {!!f.edit && (
          <Note tone="gray">
            تا تأیید نهایی، نوبت قبلی محفوظ است. پرداخت‌های قبلی روی همین نوبت باقی می‌ماند.
          </Note>
        )}
        <Note tone="teal" icon="shield-check">
          زمان در ثبت نهایی دوباره بررسی می‌شود. همگام‌سازی با مراجع و کاردرمانگر نمایشی است.
        </Note>
        <Check id="race" value={f.race}>
          شبیه‌سازی پر شدن زمان هنگام ثبت
        </Check>
      </Stack>
    </Wizard>
  );
}
export function SuccessScreen() {
  const { screen, ap, db, client, provider } = useClinic(),
    a = ap(screen.id);
  return (
    <Page
      title="نتیجهٔ ثبت"
      foot={
        <Button a="root:home" icon="house">
          بازگشت به امروز
        </Button>
      }
    >
      <V style={[center, { marginVertical: 14 }]}>
        <Tile icon="circle-check" large size={38} />
        <H level={1} style={{ marginTop: 14 }}>
          {screen.count > 1 ? fa(screen.count) + ' جلسه' : 'نوبت'} {screen.edit ? 'جابه‌جا شد' : 'ثبت شد'}
        </H>
        <Small>شمارهٔ نوبت {fa(a.id)}</Small>
      </V>
      <Stack>
        <Panel>
          <Lines
            rows={[
              ['مراجع', client(a.c)],
              ['کاردرمانگر', provider(a.p)],
              ['شعبه', db.branches[a.b]],
              ['زمان', dt(a.d, a.t)],
            ]}
          />
        </Panel>
        <Note icon="cloud-check" tone="teal">
          همگام‌سازی نمایشی با اپ مراجع و کاردرمانگر. هیچ پیامی ارسال نشد.
        </Note>
        <Button a={'details:' + a.id} variant="outline">
          جزئیات نوبت
        </Button>
        <Button a={'pay:' + a.id} variant="subtle">
          ثبت پیش‌پرداخت
        </Button>
      </Stack>
    </Page>
  );
}
