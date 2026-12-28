import React from 'react';
import { View as V } from 'react-native';
import {
  C,
  tones,
  useClinic,
  grow,
  center,
  edge,
  Row,
  Stack,
  T,
  Small,
  H,
  Icon,
  Press,
  Button,
  Link,
  Panel,
  Box,
  Section,
  Pill,
  Status,
  Item,
  Lines,
  Note,
  Empty,
  Seg,
  Check,
  Select,
  Hatch,
} from './ui';
import { fa, clock, time, range, shortDate, date } from './format';
import { Page, NewButton } from './Page';

import { RangePicker } from './Booking';
function Week({ ps, d }) {
  const { times, intervals, branch, getSlots, blocked } = useClinic(),
    first = Math.floor(d / 7) * 7;
  return (
    <>
      <RangePicker d={d} step={7} label={shortDate(first) + ' تا ' + shortDate(first + 6)} />
      <Box>
        {times(first, first + 7, 1).map((day) => {
          const count = ps.flatMap((k) => intervals(k, day)).filter((x) => x.mode === 'booked').length;
          const free = ps
            .flatMap((k) => getSlots(branch, k, day, 30).filter((t) => !blocked(branch, k, day, t, 30)))
            .sort((a, b) => a - b)[0];
          return (
            <Item
              key={day}
              a={'toDay:' + day}
              icon="calendar-days"
              tone={day === 0 ? 'teal' : 'gray'}
              title={date(day)}
              sub={fa(count) + ' نوبت' + (free ? ' · اولین زمان آزاد ' + time(free) : ' · بدون زمان آزاد')}
            />
          );
        })}
      </Box>
      <Link a="toDay:0" style={{ alignSelf: 'flex-end' }}>
        بازگشت به امروز
      </Link>
    </>
  );
}
function Event({ a }) {
  const { provider, client, big, cal, db } = useClinic();
  const open = a.mode === 'open',
    booked = a.mode === 'booked',
    past = cal.d < 0 || (!cal.d && a.t + a.m <= db.now),
    color = open ? C.dark : booked ? C.ink : C.muted;
  const body = (
    <Row gap={12} wrap={false} style={{ minHeight: 70 }}>
      <V style={{ minWidth: big ? 72 : 48 }}>
        <T s={15} w={650} h={1.55} align="center">
          {time(a.t)}
        </T>
        <Small s={12.5} align="center">
          {time(a.t + a.m)}
        </Small>
      </V>
      <Row
        gap={6}
        style={[
          grow,
          { paddingVertical: 11, paddingHorizontal: 12, borderRadius: 14, overflow: 'hidden', minHeight: 68 },
          open
            ? { borderWidth: 1, borderStyle: 'dashed', borderColor: '#68aea2', backgroundColor: '#e5f7f2' }
            : booked
              ? { ...edge, borderRightColor: '#649ad0', borderRightWidth: 4, backgroundColor: 'white' }
              : { backgroundColor: '#eaf0f0' },
        ]}
      >
        {!open && !booked && <Hatch />}
        <V style={[grow, big && { flexBasis: '65%' }]}>
          <T w={750} h={1.55} c={color}>
            {booked ? client(a.c) : open ? 'زمان آزاد' : a.mode}
          </T>
          <Small s={12.5} h={1.55}>
            {provider(a.p)}
          </Small>
        </V>
        {booked ? (
          <Status a={a} />
        ) : (
          <Icon name={open ? 'plus' : past ? 'history' : 'lock-keyhole'} size={18} color={color} />
        )}
      </Row>
    </Row>
  );
  return booked || open ? (
    <Press a={booked ? 'details:' + a.id : 'fromTime:' + a.p + ':' + a.t}>{body}</Press>
  ) : (
    body
  );
}
function Day({ ps, d }) {
  const { cal, intervals, shift, db, provider, branch, big } = useClinic();
  let list = ps
    .flatMap((k) => intervals(k, d))
    .sort((a, b) => a.t - b.t)
    .map((a) => {
      if (a.mode !== 'open' || d || a.t >= db.now) return a;
      const start = Math.ceil(db.now / 15) * 15;
      return { ...a, t: start, m: a.t + a.m - start };
    })
    .filter((a) => (a.mode === 'open' ? d >= 0 && a.m >= 30 : !cal.free));
  return (
    <>
      <RangePicker d={d} />
      <Row wrap gap={6} style={{ marginTop: 8 }}>
        {ps.map((k) => {
          const h = shift(branch, k, d),
            [color, bg] = tones[h.leave ? 'orange' : 'teal'];
          return (
            <Press
              key={k}
              a={'provider:' + (cal.p === k ? -1 : k)}
              label={
                'شیفت ' +
                provider(k) +
                '، ' +
                (h.leave ? 'مرخصی' : clock(h.start) + ' تا ' + clock(h.end)) +
                (cal.p === k ? '، نمایش همه' : '، اعمال فیلتر')
              }
              style={[
                grow,
                center,
                {
                  minWidth: big ? 150 : 94,
                  borderRadius: 13,
                  backgroundColor: bg,
                  paddingHorizontal: 2,
                  paddingVertical: 8,
                  gap: 2,
                },
              ]}
            >
              <T w={750} h={1.55} s={13} c={color}>
                {provider(k)}
              </T>
              <Small h={1.55} s={12.3} c={color}>
                {h.leave ? 'مرخصی' : range(h.start, h.end - h.start)}
              </Small>
            </Press>
          );
        })}
      </Row>
      <Section
        title="برنامهٔ روز"
        tail={
          d ? (
            <Link a="day:0">امروز</Link>
          ) : (
            <Link a="freeOnly" end="clock-3">
              {cal.free ? 'همهٔ زمان‌ها' : 'زمان‌های آزاد'}
            </Link>
          )
        }
      />
      {!!d && cal.free && <Link a="freeOnly">همهٔ زمان‌ها</Link>}
      <Stack gap={9}>
        {list.length ? (
          list.map((a, i) => <Event key={i} a={a} />)
        ) : (
          <Empty icon="calendar-off" title="برنامه‌ای پیدا نشد" sub="تاریخ یا فیلتر درمانگر را تغییر دهید." />
        )}
      </Stack>
    </>
  );
}
export function CalendarScreen() {
  const {
    cal: { d, p, view },
    provider,
    pending,
    roster,
  } = useClinic();
  const ps = p === -1 ? roster() : [p];
  return (
    <Page root title="نوبت‌ها" action={<NewButton />}>
      <Seg a="view" items={['روزانه', 'هفتگی']} selected={view} />
      <Row between wrap gap={6}>
        <Link a="pickProvider" icon="list-filter" end="chevron-down">
          {p === -1 ? 'همهٔ درمانگرها' : provider(p)}
        </Link>
        <Link a="shifts" icon="clock-3">
          شیفت‌ها
        </Link>
        <Link a="requests">درخواست‌ها {pending().length ? fa(pending().length) : ''}</Link>
      </Row>
      {view ? <Week ps={ps} d={d} /> : <Day ps={ps} d={d} />}
    </Page>
  );
}
export function ShiftsScreen() {
  const {
    cal: { d },
    branch,
    branchName,
    provider,
    roster,
    shift,
    intervals,
  } = useClinic();
  return (
    <Page title="شیفت‌های شعبه">
      <Section title={branchName()} tail={<Link a="day:0">امروز</Link>} />
      <RangePicker d={d} />
      <Stack>
        {roster().map((k) => {
          const h = shift(branch, k, d);
          return (
            <Panel key={k}>
              <Row between>
                <H>{provider(k)}</H>
                {d >= 0 && (
                  <Link a={'editShift:' + k} end="pencil">
                    ویرایش
                  </Link>
                )}
              </Row>
              {h.leave ? (
                <V style={{ alignSelf: 'flex-end' }}>
                  <Pill tone="orange">مرخصی</Pill>
                </V>
              ) : (
                <Lines
                  style={{ paddingTop: 11 }}
                  rows={[
                    ['شیفت', range(h.start, h.end - h.start)],
                    h.rest && ['استراحت', range(h.rest, 30)],
                    h.block && ['زمان مسدود', range(h.block, h.length || 60)],
                    ...intervals(k, d)
                      .filter((a) => a.mode === 'در دسترس نیست')
                      .map((a) => [a.mode, range(a.t, a.m)]),
                  ]}
                />
              )}
            </Panel>
          );
        })}
      </Stack>
    </Page>
  );
}
export function ShiftFormScreen() {
  const {
    sh: { h, p, d },
    times,
    provider,
    branch,
    db,
  } = useClinic();
  const options = times(420, 1261).map((t) => [t, clock(t)]),
    optional = [[0, 'ندارد'], ...options];
  return (
    <Page title="ویرایش شیفت" foot={<Button a="impact">بررسی تأثیر تغییر</Button>}>
      <Panel>
        <Lines
          rows={[
            [provider(p), date(d)],
            ['شعبه', db.branches[branch]],
          ]}
        />
      </Panel>
      <Check id="leave" value={h.leave}>
        مرخصی تمام‌روز
      </Check>
      {!h.leave && (
        <>
          <Row>
            <V style={grow}>
              <Select id="start" label="شروع" options={options} value={h.start} />
            </V>
            <V style={grow}>
              <Select id="end" label="پایان" options={options} value={h.end} />
            </V>
          </Row>
          <Select id="rest" label="شروع استراحت ۳۰ دقیقه‌ای" options={optional} value={h.rest || 0} />
          <Select id="block" label="شروع زمان مسدود" options={optional} value={h.block || 0} />
          {!!h.block && (
            <Select
              id="length"
              label="مدت انسداد"
              options={[30, 45, 60, 90, 120].map((n) => [n, fa(n) + ' دقیقه'])}
              value={h.length || 60}
            />
          )}
        </>
      )}
      <Note tone="gray">
        پیش از ذخیره، نوبت‌های تحت تأثیر نمایش داده می‌شوند. هیچ نوبتی خودکار حذف نمی‌شود.
      </Note>
    </Page>
  );
}
