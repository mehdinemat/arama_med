import React from 'react';
import { View as V, StyleSheet, Image } from 'react-native';
import {
  C,
  useClinic,
  grow,
  center,
  card,
  Row,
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
  Tile,
  Avatar,
  Pill,
  Status,
  Paid,
} from './ui';
import { fa, clock, time, date } from './format';
import { Page, NewButton } from './Page';

const hero = {
  backgroundColor: 'white',
  borderRadius: 23,
  overflow: 'hidden',
  boxShadow: '0px 4px 14px #18382c0c, 0px 1px 4px #18382c09',
};
function Lake({ children, solo = false }) {
  const { big, tight, small } = useClinic();
  return (
    <V
      style={{
        backgroundColor: '#105d55',
        overflow: 'hidden',
        minHeight: solo ? (small ? 151 : 160) : 0,
        paddingHorizontal: (solo ? small : tight) ? 15 : 19,
        paddingVertical: solo ? (small ? 12 : 16) : tight ? 11 : 14,
        paddingBottom: solo ? (small ? 12 : 16) : tight ? 11 : 15,
      }}
    >
      <Image
        source={require('../assets/lake.png')}
        accessible={false}
        resizeMode="cover"
        style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity: big ? 0.48 : 1 }]}
      />
      {children}
    </V>
  );
}
const Headline = ({ children, solo }) => (
  <Row gap={10} wrap={false}>
    <V
      style={{
        width: 7,
        height: 7,
        borderRadius: 4,
        backgroundColor: '#a2e8c1',
        boxShadow: '0px 0px 0px 4px #b1f5d01a',
      }}
    />
    <T s={solo ? 13 : 14} w={550} c="#e3fcf4">
      {children}
    </T>
  </Row>
);
function Solo({ a }) {
  const { client, provider, service, due, relativeTime, big, small } = useClinic();
  const here = a.status === 'in',
    receipt = due(a) <= 0;
  return (
    <V style={hero}>
      <Press a={'details:' + a.id}>
        <Lake solo>
          <Headline solo>نوبت بعدی · {here ? 'وارد شده' : relativeTime(a.t)}</Headline>
          <H s={small ? 22.6 : 24} w={810} h={1.6} c="white" style={{ marginTop: 5, marginBottom: 3 }}>
            {client(a.c)}
          </H>
          <Row gap={6}>
            <Icon name="clock-3" size={16} color="white" />
            <T s={14} h={1.9} c="white">
              {time(a.t)} تا {time(a.t + a.m)}
            </T>
          </Row>
          <Row gap={6} wrap={false} style={!big && { paddingLeft: 44 }}>
            <Icon name="stethoscope" size={16} color="white" />
            <T s={13} h={1.9} c="white">
              {service(a.s)} · {provider(a.p)}
            </T>
          </Row>
          {!big && (
            <V
              style={{
                position: 'absolute',
                bottom: 15,
                left: small ? 10 : 16,
                backgroundColor: '#f9fffa',
                padding: 9,
                borderRadius: 24,
              }}
            >
              <Icon name="arrow-left" color={C.teal} />
            </V>
          )}
        </Lake>
      </Press>
      <Row gap={0}>
        <Button
          a={(here ? 'details:' : 'arrive:') + a.id}
          icon={here ? 'calendar-days' : 'user-round-check'}
          size={20}
          variant="white"
          style={[grow, { minHeight: 52 }]}
        >
          {here ? 'جزئیات' : 'ثبت ورود'}
        </Button>
        <V style={{ height: 22, width: 1, backgroundColor: C.line }} />
        <Button
          a={'pay:' + a.id}
          icon={receipt ? 'receipt-text' : 'wallet'}
          size={20}
          variant="white"
          style={[grow, { minHeight: 52 }]}
        >
          {receipt ? 'رسید' : 'پرداخت'}
        </Button>
      </Row>
    </V>
  );
}
function Visit({ a, i }) {
  const { tight, big, client, provider, service, due } = useClinic();
  const here = a.status === 'in',
    state = here ? 'وارد شده' : 'منتظر ورود',
    pay = due(a) > 0 ? 'پرداخت' : 'رسید',
    name = client(a.c);
  return (
    <Row
      gap={tight ? 3 : 5}
      between
      style={[
        { minHeight: tight ? 72 : 77, borderTopWidth: i ? 1 : 0, borderTopColor: C.line },
        big && { paddingTop: 6, paddingBottom: 12 },
      ]}
    >
      <Press
        a={'details:' + a.id}
        focusOnMount={i === 3}
        label={[name, provider(a.p), service(a.s), clock(a.t), state, 'جزئیات نوبت'].join('، ')}
        style={[
          big ? { width: '100%' } : grow,
          { flexDirection: 'row-reverse', alignItems: 'center', gap: tight ? 6 : 9, paddingVertical: 9 },
        ]}
      >
        <Avatar size={tight ? 34 : 39} id={a.c} />
        <V style={grow}>
          <Row gap={6} wrap style={{ rowGap: 2 }}>
            <T w={750} s={tight ? 14.5 : 15.5} h={1.55}>
              {name}
            </T>
            <Row gap={4} wrap={false}>
              <V
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: here ? '#0fa17e' : '#df9134',
                }}
              />
              <T s={11.5} w={550} h={1.6} c={here ? C.teal : C.amber}>
                {state}
              </T>
            </Row>
          </Row>
          <Small h={1.55} style={{ marginTop: 3 }}>
            {provider(a.p)}
          </Small>
        </V>
      </Press>
      <Row gap={big ? 10 : tight ? 1 : 3} wrap={false} style={big && { width: '100%' }}>
        {!here && (
          <Button
            a={'arrive:' + a.id}
            label={'ثبت ورود ' + name}
            variant="subtle"
            txtColor={C.teal}
            s={13.5}
            style={[
              { borderRadius: 13, backgroundColor: C.mint, paddingHorizontal: tight ? 9 : 13 },
              big && grow,
            ]}
          >
            ثبت ورود
          </Button>
        )}
        {here ? (
          <Button
            a={'pay:' + a.id}
            label={pay + ' ' + name}
            s={13.5}
            icon={due(a) > 0 ? 'wallet' : 'receipt-text'}
            size={19}
            style={[{ width: tight ? 111 : 121, borderRadius: 13, boxShadow: 'none' }, big && grow]}
          >
            {pay}
          </Button>
        ) : (
          <Press a={'pay:' + a.id} label={pay + ' ' + name} style={[center, big && grow]}>
            <Icon name={due(a) > 0 ? 'wallet' : 'receipt-text'} size={19} color={C.teal} />
          </Press>
        )}
      </Row>
    </Row>
  );
}
function Upcoming({ group }) {
  const { tight, big, expandedAt, relativeTime, todayProvider: p, provider, branchName } = useClinic();
  if (!group.length)
    return (
      <Panel>
        <Row>
          <Tile icon="calendar-check-2" />
          <V style={grow}>
            <H s={15}>نوبت دیگری در پیش نیست</H>
            <Small>{p === -1 ? branchName() : provider(p)}</Small>
          </V>
          {p === -1 ? (
            <Link a="root:calendar" end="arrow-left">
              تقویم
            </Link>
          ) : (
            <Link a="todayProvider:-1">نمایش همه</Link>
          )}
        </Row>
      </Panel>
    );
  if (group.length === 1) return <Solo a={group[0]} />;
  const t = group[0].t,
    open = t === expandedAt;
  return (
    <V style={hero}>
      <Lake>
        <Headline>نوبت‌های پیش رو</Headline>
        <Row gap={big ? 6 : 12} wrap style={{ marginTop: 3, marginBottom: 4 }}>
          <T s={tight ? 28 : 30.4} c="white" w={810} h={1.45}>
            {time(t)}
          </T>
          <V
            style={{
              borderRadius: 9,
              borderWidth: 1,
              borderColor: '#ffffff25',
              backgroundColor: '#ffffff22',
              paddingHorizontal: 9,
              paddingVertical: 3,
            }}
          >
            <T s={tight ? 12 : 12.5} w={550} c="white">
              {relativeTime(t)}
            </T>
          </V>
        </Row>
        <Row gap={big ? 6 : 11} wrap>
          {[
            ['c', 'users-round', 'مراجع'],
            ['p', 'stethoscope', 'کاردرمانگر'],
          ].map(([key, icon, title], i) => (
            <React.Fragment key={key}>
              {i === 1 && !big && <V style={{ width: 1, height: 13, backgroundColor: '#ffffff65' }} />}
              <Row gap={6} wrap={false}>
                <Icon name={icon} color="white" size={16} />
                <T s={tight ? 13 : 13.5} c="white" w={550}>
                  {fa(new Set(group.map((v) => v[key])).size)} {title}
                </T>
              </Row>
            </React.Fragment>
          ))}
        </Row>
      </Lake>
      <V style={{ paddingHorizontal: tight ? 10 : 14 }}>
        {(open ? group : group.slice(0, 3)).map((a, i) => (
          <Visit key={a.id} a={a} i={i} />
        ))}
      </V>
      {group.length > 3 && (
        <Link
          expanded={open}
          a={'expandGroup:' + t}
          end={open ? 'chevron-up' : 'chevron-down'}
          style={{ borderTopWidth: 1, borderTopColor: C.line, borderRadius: 0 }}
        >
          {open ? 'نمایش کمتر' : 'مشاهدهٔ هر ' + fa(group.length) + ' نوبت'}
        </Link>
      )}
    </V>
  );
}
function Appt({ a, i, late }) {
  const { small, big, db, provider, client, due } = useClinic();
  return (
    <V style={{ paddingHorizontal: small ? 11 : 14, paddingVertical: small ? 11 : 13 }}>
      <Press
        a={'details:' + a.id}
        style={{
          flexDirection: 'row-reverse',
          alignItems: 'center',
          gap: small ? 6 : 9,
          flexWrap: big ? 'wrap' : 'nowrap',
        }}
      >
        <V
          style={{
            minWidth: small ? 56 : 66,
            paddingLeft: small ? 6 : 12,
            borderLeftWidth: 3,
            borderLeftColor: i % 2 ? '#469987' : '#5a89cc',
          }}
        >
          <T align="center" h={1.55} s={17} w={810}>
            {time(a.t)}
          </T>
          <Small h={1.55} align="center" s={12}>
            {fa(a.m)} دقیقه
          </Small>
        </V>
        <Avatar id={a.c} size={small ? 35 : 40} />
        <V style={[grow, big && { flexBasis: '45%' }]}>
          <T s={small ? 15 : 16} w={700}>
            {client(a.c)}
          </T>
          <Small h={1.55}>{provider(a.p)}</Small>
        </V>
        {late ? (
          <Pill compact={small} tone="orange">
            {fa(db.now - a.t)} دقیقه تأخیر
          </Pill>
        ) : (
          <Status a={a} compact={small} />
        )}
        <Icon name="chevron-left" size={17} color={C.muted} />
      </Press>
      <Row between gap={5} style={{ marginTop: 7 }}>
        <Paid a={a} compact={small} />
        <Row gap={8}>
          {a.status === 'set' && (
            <Button
              a={'arrive:' + a.id}
              label={'ثبت ورود ' + client(a.c)}
              variant="subtle"
              s={13}
              style={{ paddingHorizontal: 10 }}
            >
              ثبت ورود
            </Button>
          )}
          <Link
            a={'pay:' + a.id}
            label={(due(a) > 0 ? 'پرداخت ' : 'رسید ') + client(a.c)}
            s={13}
            icon="wallet"
            size={17}
            style={{ paddingHorizontal: 10 }}
          >
            {due(a) > 0 ? 'پرداخت' : 'رسید'}
          </Link>
        </Row>
      </Row>
    </V>
  );
}
export function Home() {
  const { todayGroups, todayProvider: p, pending, provider, db, small, tight, big } = useClinic();
  const { group, late, arrived, later } = todayGroups(),
    n = pending().length;
  return (
    <Page root>
      <Row between style={{ marginTop: 2 }}>
        <V>
          <H level={1} s={tight ? 21 : 23.2} style={{ letterSpacing: -0.6 }}>
            امروز
          </H>
          <Small s={14} w={400} h={1.5}>
            {date(0, true)}
          </Small>
        </V>
        <NewButton />
      </Row>
      <Row between gap={4} style={{ marginTop: tight ? 0 : 1, marginBottom: tight ? 5 : 8 }}>
        <Link
          a="todayFilter"
          icon="list-filter"
          end="chevron-down"
          style={[{ gap: 7 }, p !== -1 && { backgroundColor: C.mint, paddingHorizontal: 12 }]}
        >
          {p === -1 ? 'همهٔ کاردرمانگرها' : provider(p)}
        </Link>
        <Link
          icon="clock-3"
          a="todayClock"
          label={'تغییر ساعت نمونه، ' + clock(db.now)}
          txtColor={C.muted}
          size={16}
          style={{ paddingHorizontal: 6 }}
        >
          {time(db.now)}
        </Link>
      </Row>
      <Upcoming group={group} />
      <Press
        a="requests"
        style={[
          card,
          {
            flexDirection: 'row-reverse',
            alignItems: 'center',
            gap: small ? 7 : 10,
            marginTop: tight ? 12 : 14,
            minHeight: tight ? 66 : 72,
            paddingHorizontal: small ? 9 : 13,
            paddingVertical: small ? 9 : 10,
            flexWrap: big ? 'wrap' : 'nowrap',
          },
        ]}
      >
        <Tile icon="calendar-sync" tone="orange" />
        <T w={650} style={[grow, big && { flexBasis: '50%' }]}>
          {p === -1 ? 'درخواست تغییر زمان' : 'درخواست‌های شعبه'}
        </T>
        <Pill tone={n ? 'orange' : 'teal'}>{n ? fa(n) + ' در انتظار' : 'بررسی شده'}</Pill>
        <Icon name="chevron-left" size={18} color={C.muted} />
      </Press>
      {[
        ['در انتظار ورود', late],
        ['واردشده‌ها', arrived],
        ['ادامهٔ امروز', later],
      ]
        .filter((x) => x[1].length)
        .map(([title, list], i) => (
          <V key={title}>
            <Section
              title={title}
              count={list.length}
              late={list === late}
              tail={
                !i && (
                  <Link a="allToday" end="arrow-left">
                    همهٔ نوبت‌ها
                  </Link>
                )
              }
            />
            <Box>
              {list.map((a, j) => (
                <Appt a={a} key={a.id} i={j} late={list === late} />
              ))}
            </Box>
          </V>
        ))}
      <Small align="center" style={{ marginTop: 14 }}>
        آخرین به‌روزرسانی {time(db.updated)} · دادهٔ نمونه
      </Small>
    </Page>
  );
}
