import React from 'react';
import { View as V } from 'react-native';
import {
  C,
  useClinic,
  grow,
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
  Avatar,
  Pill,
  Status,
  Paid,
  Item,
  ClientItem,
  Lines,
  Note,
  Empty,
  Seg,
  Check,
  Field,
  Rule,
} from './ui';
import { fa, norm, phone, clock, time, range, date, dt } from './format';
import { Page } from './Page';

import { TxItem } from './Cash';
export function Directory({ book = false }) {
  const { db, query } = useClinic();
  const ids = db.clients
    .map((u, c) => (norm(u.name + u.phone + (u.guardian || '')).includes(norm(query)) ? c : -1))
    .filter((c) => c >= 0);
  return (
    <>
      <Field id="query" value={query} ph="نام یا شمارهٔ تماس" mb={8} />
      {book && (
        <Button a="addClient" icon="user-round-plus" variant="subtle" style={{ marginBottom: 14 }}>
          ثبت مراجع جدید
        </Button>
      )}
      {ids.length ? (
        <Box>
          {ids.map((id) => (
            <ClientItem id={id} book={book} key={id} />
          ))}
        </Box>
      ) : (
        <Empty icon="search" title="مراجعی پیدا نشد" sub="نام یا شماره را بررسی کنید.">
          <Link a="addClient" end="plus">
            ثبت مراجع جدید
          </Link>
        </Empty>
      )}
    </>
  );
}
export function PeopleScreen() {
  return (
    <Page
      root
      title="مراجعان"
      action={
        <Button a="addClient" icon="plus">
          مراجع جدید
        </Button>
      }
    >
      <Directory />
    </Page>
  );
}
export function RegisterScreen() {
  const { reg: r } = useClinic();
  return (
    <Page
      title="مراجع جدید"
      foot={
        <Button a="saveClient" icon="check">
          ثبت مراجع
        </Button>
      }
    >
      <H style={{ marginBottom: 14 }}>اطلاعات پذیرش</H>
      <Field id="name" label="نام و نام خانوادگی" value={r.name} ph="مثلاً نازنین احمدی" />
      <Field id="age" label="سن" numeric ph="مثلاً ۳۲" value={r.age} max={3} suffix="سال" />
      <Check id="guard" value={r.guard}>
        ثبت شمارهٔ همراه یا سرپرست
      </Check>
      {r.guard && (
        <Field id="guardian" label="نام همراه یا سرپرست" ph="نام و نام خانوادگی" value={r.guardian} />
      )}
      <Field
        id="phone"
        label={'شمارهٔ تماس ' + (r.guard ? 'همراه یا سرپرست' : 'مراجع')}
        ph="۰۹۰۰۰۰۰۰۰۰۰"
        tel
        value={r.phone}
      />
      <Note tone="gray" icon="shield-check">
        برای مراجع زیر ۱۸ سال، نام و شمارهٔ سرپرست را وارد کنید. برای بزرگسالان ثبت همراه اختیاری است.
      </Note>
    </Page>
  );
}
export function ProfileScreen() {
  const {
    db,
    screen: { id },
    current,
    records,
    ap,
    branchName,
    provider,
    tab,
  } = useClinic();
  const u = db.clients[id],
    list = current()
      .filter((a) => a.c === id)
      .sort((a, b) => b.d - a.d || b.t - a.t),
    tx = records()
      .filter((x) => ap(x.id).c === id)
      .reverse();
  return (
    <Page
      title="پروندهٔ اداری"
      foot={
        <Button a={'bookClient:' + id} icon="plus">
          نوبت جدید
        </Button>
      }
    >
      <Stack>
        <Panel>
          <Row>
            <Avatar id={id} />
            <V style={grow}>
              <H>{u.name}</H>
              <Small>
                {fa(u.age)} سال · {branchName()}
              </Small>
            </V>
          </Row>
          <Lines
            style={{ marginTop: 11 }}
            rows={[u.guardian && ['همراه یا سرپرست', u.guardian], ['شمارهٔ تماس', phone(u.phone)]]}
          />
        </Panel>
        <Seg a="tab" selected={tab} items={['نوبت‌ها', 'پرداخت‌ها']} />
        {tab ? (
          tx.length ? (
            <Box>
              {tx.map((x) => (
                <TxItem key={x.no} x={x} />
              ))}
            </Box>
          ) : (
            <Empty icon="wallet" title="پرداختی در این شعبه ندارد" />
          )
        ) : list.length ? (
          <Box>
            {list.map((a) => (
              <Item
                key={a.id}
                a={'details:' + a.id}
                icon="calendar-days"
                title={dt(a.d, a.t)}
                sub={provider(a.p)}
                tail={<Status a={a} />}
              />
            ))}
          </Box>
        ) : (
          <Empty icon="calendar-days" title="نوبتی در این شعبه ندارد" />
        )}
      </Stack>
    </Page>
  );
}
const RequestLabel = ({ r }) =>
  r ? (
    <Pill tone={{ open: 'orange', changed: 'teal', rejected: 'red' }[r.state]}>
      {{ open: 'در انتظار', changed: 'پذیرفته شد', rejected: 'رد شد', closed: 'بسته شد' }[r.state]}
    </Pill>
  ) : (
    <T w={750} s={14}>
      ندارد
    </T>
  );
export function DetailsScreen() {
  const {
      screen: { id },
      ap,
      req,
      provider,
      client,
      branchName,
      service,
      paid,
      due,
    } = useClinic(),
    a = ap(id),
    r = req(id);
  return (
    <Page
      title="جزئیات نوبت"
      foot={[
        a.status === 'set' && a.d === 0 && (
          <Button key="arrive" a={'arrive:' + id} icon="user-round-check">
            ثبت ورود
          </Button>
        ),
        <Button key="pay" a={'pay:' + id} style={{ flex: 1 }} variant="outline" icon="wallet" size={19}>
          {due(a) > 0 ? 'پرداخت' : 'امور مالی'}
        </Button>,
      ]}
    >
      <Stack>
        <Panel>
          <Row between>
            <V style={grow}>
              <H level={1}>{client(a.c)}</H>
              <Small>
                {branchName()} · نوبت {fa(id)}
              </Small>
            </V>
            <Link a={'profile:' + a.c} end="chevron-left">
              پروندهٔ اداری
            </Link>
          </Row>
          <Rule />
          <Lines
            style={{ paddingTop: 11 }}
            rows={[
              [date(a.d), range(a.t, a.m)],
              [service(a.s), provider(a.p)],
              a.series && ['تکرار', 'هفتگی'],
            ]}
          />
        </Panel>
        <Panel>
          <Lines
            rows={[
              ['وضعیت نوبت', <Status a={a} />],
              ['درخواست تغییر', <RequestLabel r={r} />],
              ['پرداخت', <Paid a={a} />],
            ]}
          />
        </Panel>
        {r && (
          <Box>
            <Item
              a={'request:' + id}
              icon="calendar-sync"
              tone="orange"
              title="درخواست مراجع"
              sub={r.state === 'open' ? 'بررسی درخواست تغییر' : 'مشاهدهٔ نتیجه'}
            />
          </Box>
        )}
        {['in', 'set'].includes(a.status) && (
          <Box>
            {a.status === 'in' ? (
              <Item a={'setStatus:' + id + ':done'} icon="circle-check" title="انجام‌شده" />
            ) : (
              <Item a={'move:' + id} icon="calendar-clock" title="جابه‌جایی نوبت" />
            )}
            {a.status === 'set' && (
              <Item a={'setStatus:' + id + ':absent'} icon="user-clock" title="عدم حضور" />
            )}
            <Item a={'cancel:' + id} icon="calendar-x-2" tone="red" title="لغو نوبت" />
          </Box>
        )}
        {a.status === 'cancel' && paid(a) > 0 && (
          <Note tone="orange">بازپرداخت ماندهٔ این نوبت را در امور مالی بررسی کنید.</Note>
        )}
        {a.changes?.map((t, i) => (
          <Note key={i} tone="gray" icon="history">
            {t}
          </Note>
        ))}
      </Stack>
    </Page>
  );
}
function RequestCard({ r, full = false }) {
  const { ap, client, service, provider } = useClinic(),
    a = ap(r.id);
  return (
    <Panel>
      <Row between>
        <H>{client(a.c)}</H>
        <RequestLabel r={r} />
      </Row>
      {full && (
        <>
          <Small>
            {service(a.s)} · {provider(a.p)}
          </Small>
          <Rule />
        </>
      )}
      <Lines
        style={{ paddingTop: 11 }}
        rows={[
          ['نوبت اصلی', dt(r.day, r.time)],
          ['پیشنهاد مراجع', dt(r.wantD, r.wantT), full],
        ]}
      />
      {!full && (
        <Row style={{ marginTop: 11 }}>
          <Small c={C.dark} w={650}>
            مشاهده و بررسی
          </Small>
          <Icon name="arrow-left" size={17} color={C.dark} />
        </Row>
      )}
    </Panel>
  );
}
export function RequestsScreen() {
  const { requests, pending, tab } = useClinic(),
    list = requests().filter((r) => (r.state === 'open') === (tab === 0));
  return (
    <Page title="درخواست‌های تغییر">
      <Seg a="tab" items={['در انتظار · ' + fa(pending().length), 'بررسی‌شده']} selected={tab} />
      <Stack style={{ marginTop: 14 }}>
        {list.length ? (
          list.map((r) => (
            <Press key={r.id} a={'request:' + r.id}>
              <RequestCard r={r} />
            </Press>
          ))
        ) : (
          <Empty
            icon="inbox"
            title="درخواستی وجود ندارد"
            sub="درخواست‌های این شعبه اینجا نمایش داده می‌شوند."
          />
        )}
      </Stack>
    </Page>
  );
}
export function RequestScreen() {
  const {
      screen: { id },
      ap,
      req,
    } = useClinic(),
    a = ap(id),
    r = req(id),
    open = r.state === 'open';
  return (
    <Page
      title="بررسی درخواست"
      foot={
        open && [
          <Button key="yes" a={'accept:' + id}>
            انتخاب زمان جایگزین
          </Button>,
          <Button key="no" a={'reject:' + id} variant="outline">
            رد درخواست
          </Button>,
        ]
      }
    >
      <Stack>
        <RequestCard r={r} full />
        <Box>
          <Item
            a={'details:' + id}
            icon="calendar-days"
            title={'نوبت ' + fa(id)}
            sub={dt(a.d, a.t)}
            tail={<Status a={a} />}
          />
          <Lines trim={false} style={{ paddingHorizontal: 14 }} rows={[['وضعیت پرداخت', <Paid a={a} />]]} />
        </Box>
        <Note tone={open ? 'blue' : 'gray'}>
          {open
            ? 'تا ثبت موفق تغییر، نوبت قبلی برقرار است. می‌توانید زمان پیشنهادی مراجع یا یک زمان آزاد دیگر را انتخاب کنید.'
            : r.reason
              ? 'دلیل رد درخواست‌ ' + r.reason
              : r.state === 'changed'
                ? 'زمان جایگزین ثبت شد.'
                : 'درخواست به‌دلیل تغییر وضعیت نوبت بسته شد.'}
        </Note>
      </Stack>
    </Page>
  );
}
export function AlertsScreen() {
  const { db, branch, ap, client, pending } = useClinic(),
    notes = db.notices.filter((n) => n.b === branch),
    list = pending();
  return (
    <Page title="اعلان‌ها">
      <Stack>
        <Note tone="teal" icon="cloud-check">
          اعلان‌ها و همگام‌سازی نمایشی‌اند. هیچ داده‌ای به اپ دیگری ارسال نشده است.
        </Note>
        {!!list.length && (
          <Box>
            {list.map((r) => (
              <Item
                key={r.id}
                a={'request:' + r.id}
                tone="orange"
                icon="calendar-clock"
                title="درخواست تغییر زمان"
                sub={client(ap(r.id).c) + ' · ' + dt(r.day, r.time)}
              />
            ))}
          </Box>
        )}
        {notes.length ? (
          <Panel>
            <Lines rows={notes.map((n) => ['نمایشی', n.text])} />
          </Panel>
        ) : (
          !list.length && <Empty icon="bell" title="اعلان تازه‌ای وجود ندارد" />
        )}
      </Stack>
    </Page>
  );
}
