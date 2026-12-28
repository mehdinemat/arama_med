import React from 'react';
import { View as V, StyleSheet } from 'react-native';
import {
  C,
  useClinic,
  focusNode,
  grow,
  center,
  Row,
  Stack,
  Small,
  H,
  Button,
  IB,
  Panel,
  Box,
  Status,
  Item,
  Lines,
  Note,
  Choice,
  Field,
  Grid,
  Slot,
} from './ui';
import {
  fa,
  money,
  readValue,
  clock,
  time,
  range,
  date,
  dt,
  statusNames,
  kindLabel,
  methodLabel,
} from './format';

import { Pressable, ScrollView, Animated, AccessibilityInfo, Platform, Easing } from 'react-native';
import { BlurView } from 'expo-blur';
import { diffs, estimate } from './Cash';
function Sheet({ title, children }) {
  const { act, pad, bottom, trigger } = useClinic();
  const value = React.useRef(new Animated.Value(1)).current;
  const titleRef = React.useRef();
  React.useEffect(() => {
    const prev = trigger.current;
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (!live || reduced) return;
      value.setValue(0);
      Animated.timing(value, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }).start();
    });
    const id = setTimeout(() => focusNode(titleRef.current), 230);
    return () => {
      live = false;
      clearTimeout(id);
      value.stopAnimation();
      requestAnimationFrame(() => focusNode(prev));
    };
  }, []);
  return (
    <V accessibilityViewIsModal aria-modal style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
      <BlurView
        tint="default"
        experimentalBlurMethod="dimezisBlurView"
        intensity={Platform.OS === 'web' ? 10 : 12}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <Pressable
        accessible={false}
        onPress={() => act('dismiss')}
        style={[StyleSheet.absoluteFill, { backgroundColor: '#0a272c70' }]}
      />
      <Animated.View
        style={{
          maxHeight: '93%',
          backgroundColor: C.bg,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          overflow: 'hidden',
          opacity: value,
          transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
        }}
      >
        <ScrollView
          testID="sheet"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: pad, paddingTop: 10, paddingBottom: 20 + bottom }}
        >
          <V
            style={{
              alignSelf: 'center',
              height: 4,
              width: 40,
              borderRadius: 4,
              backgroundColor: '#c4d2d3',
              marginBottom: 6,
            }}
          />
          <Row between wrap={false} style={{ marginBottom: 8 }}>
            <V
              ref={titleRef}
              accessible
              accessibilityRole="header"
              accessibilityLabel={title}
              style={grow}
              {...(Platform.OS === 'web' ? { tabIndex: -1 } : null)}
            >
              <H>{title}</H>
            </V>
            <IB a="dismiss" icon="x" label="بستن" />
          </Row>
          <Stack>{children}</Stack>
        </ScrollView>
      </Animated.View>
    </V>
  );
}
function Confirm({ a, title, children, label, danger }) {
  return (
    <Sheet title={title}>
      {children}
      <Row style={{ marginTop: 8 }}>
        <Button style={grow} a={a} variant={danger ? 'danger' : 'primary'}>
          {label}
        </Button>
        <Button style={grow} a="dismiss" variant="outline">
          انصراف
        </Button>
      </Row>
    </Sheet>
  );
}
function Demo() {
  const { online, screen, scenario, large } = useClinic();
  return (
    <Sheet title="تنظیمات نمونه">
      <Note tone="gray">
        این نمونه با داده‌های ساختگی کار می‌کند. اعلان و همگام‌سازی نمایشی است. با بارگذاری دوباره، تغییرات
        پاک می‌شوند.
      </Note>
      <Box>
        <Item
          a="network"
          tone="orange"
          icon={online ? 'wifi-off' : 'wifi'}
          title={online ? 'قطع اتصال' : 'برقراری اتصال'}
          sub={online ? 'نمایش وضعیت پیش‌نویس' : 'هیچ پیش‌نویسی خودکار ثبت نمی‌شود'}
        />
        {screen.name === 'home' && !scenario && (
          <Item a="todayClock" icon="clock-3" title="تغییر ساعت نمونه" sub="آزمون تأخیر و بازهٔ بعدی" />
        )}
        {screen.name === 'home' && !scenario && (
          <Item a="seven" icon="users-round" title="۷ نوبت هم‌زمان" sub="شعبهٔ سعادت‌آباد" />
        )}
        <Item
          a="scale"
          icon="type"
          title="اندازهٔ متن"
          sub={large ? 'بازگشت به ۱۰۰٪' : 'بزرگ‌نمایی تا ۱۵۰٪'}
        />
        <Item
          a="racePath"
          icon="clock-alert"
          title="تداخل هنگام ثبت نهایی"
          sub="مرور نوبت نمونه و پر شدن زمان"
        />
        <Item a="example:empty" icon="inbox" title="صف خالی" />
        <Item a="example:loading" icon="loader-circle" title="بارگذاری" />
        <Item a="example:error" icon="cloud-alert" title="خطا و تلاش دوباره" />
      </Box>
      <Button variant="outline" a="reset" icon="rotate-ccw">
        شروع دوباره با دادهٔ اولیه
      </Button>
    </Sheet>
  );
}
export function Sheets() {
  const state = useClinic();
  const {
    modal: m,
    db,
    branch,
    field,
    currentVisits,
    roster,
    provider,
    branchName,
    client,
    cal,
    todayProvider,
    todayGroups,
    big,
    draft,
    currentGroup,
    due,
    sh,
    finance: f,
    ap,
    screen,
    byMethod,
    countDraft: x,
    sum,
    todayTx,
  } = state;
  const { a } = m;
  switch (m.key) {
    case 'select':
      return (
        <Sheet title={m.label}>
          {m.options.map(([k, v]) => (
            <Choice key={k} a={() => field(m.id, k)} title={v} on={m.selected === k} />
          ))}
        </Sheet>
      );
    case 'demo':
      return <Demo />;
    case 'branches':
      return (
        <Sheet title="انتخاب شعبه">
          {db.branches.map((name, i) => (
            <Choice
              key={i}
              a={'switch:' + i}
              title={name}
              sub="تقویم، شیفت و صندوق"
              icon="building-2"
              on={i === branch}
            />
          ))}
        </Sheet>
      );
    case 'todayFilter':
    case 'pickProvider': {
      const home = m.key === 'todayFilter';
      return (
        <Sheet title="فیلتر کاردرمانگر">
          {home && <Small>{branchName()} · برنامهٔ امروز</Small>}
          {[-1, ...roster()].map((p) => {
            const visits = currentVisits().filter((x) => p === -1 || x.p === p);
            return (
              <Choice
                key={p}
                a={(home ? 'todayProvider:' : 'provider:') + p}
                title={p === -1 ? (home ? 'همهٔ کاردرمانگرها' : 'همهٔ درمانگرها') : provider(p)}
                on={p === (home ? todayProvider : cal.p)}
                icon={home ? (p === -1 ? 'users-round' : 'stethoscope') : null}
                sub={
                  home &&
                  (visits.length
                    ? fa(visits.length) +
                      ' نوبت فعال · ' +
                      fa(visits.filter((x) => x.status === 'set').length) +
                      ' منتظر ورود'
                    : 'بدون نوبت فعال')
                }
              />
            );
          })}
        </Sheet>
      );
    }
    case 'todayClock': {
      const start = todayGroups().group[0]?.t;
      const picks = new Set([590, 600, 610, 660, 1050, 1060, db.now]);
      if (start != null) {
        picks.add(start);
        picks.add(start + 10);
      }
      return (
        <Sheet title="ساعت نمونه">
          <Note icon="clock-3" tone="gray">
            ساعت را تغییر دهید تا صف ورود و نوبت‌های بعدی را ببینید. وضعیت ورود و پرداخت مراجعان حفظ می‌شود.
          </Note>
          <Grid n={big ? 2 : 3}>
            {[...picks]
              .sort((a, b) => a - b)
              .map((t) => (
                <Slot
                  key={t}
                  a={'clockAt:' + t}
                  primary={time(t)}
                  on={t === db.now}
                  sub={
                    t === db.now ? 'اکنون' : t === start ? 'شروع نوبت' : t === start + 10 ? 'پس از شروع' : ''
                  }
                />
              ))}
          </Grid>
        </Sheet>
      );
    }
    case 'arrive':
      return (
        <Sheet title="ورود ثبت شد">
          <Panel>
            <Lines
              rows={[
                ['مراجع', client(a.c)],
                ['نوبت', dt(a.d, a.t)],
                ['وضعیت', <Status a={a} />],
                ['مانده', money(due(a))],
              ]}
            />
          </Panel>
          <Note tone="teal" icon="bell">
            اطلاع ورود به کاردرمانگر · نمایشی
          </Note>
          <Button a={'pay:' + a.id} icon="wallet">
            {due(a) ? 'ثبت پرداخت' : 'مشاهدهٔ رسید'}
          </Button>
          <Button variant="outline" a="dismiss">
            بازگشت
          </Button>
        </Sheet>
      );
    case 'conflict':
      return (
        <Sheet title={m.race ? 'این زمان دیگر آزاد نیست' : 'تداخل نوبت'}>
          <Note tone="orange" icon="clock-alert" title={dt(m.d, m.t) + ' · ' + m.reason}>
            {m.race ? 'در فاصلهٔ مرور تا ثبت، این زمان پر شد. ' : ''}اطلاعات شما حفظ شد.{' '}
            {draft.edit ? 'نوبت قبلی برقرار است.' : 'نوبتی ثبت نشد.'}
          </Note>
          {m.alt.length ? (
            <>
              <H level={3}>زمان‌های آزاد جایگزین</H>
              <Box>
                {m.alt.map(([d, t]) => (
                  <Item
                    key={d + '-' + t}
                    a={'alt:' + d + ':' + t}
                    icon="clock-3"
                    title={dt(d, t)}
                    sub={provider(draft.p) + ' · ' + fa(draft.m) + ' دقیقه'}
                  />
                ))}
              </Box>
            </>
          ) : (
            <Note>در دو هفتهٔ پیش رو زمان مناسبی پیدا نشد. روز دیگری را بررسی کنید.</Note>
          )}
          <Button variant="outline" a="dismiss">
            بازگشت به انتخاب زمان
          </Button>
        </Sheet>
      );
    case 'scope':
      return (
        <Sheet title="تکرار هفتگی">
          <Note tone="gray">
            {client(a.c)} · {dt(a.d, a.t)}
          </Note>
          <Box>
            <Item a={m.act + ':' + a.id + ':0'} icon="calendar-days" title="فقط همین جلسه" />
            <Item
              a={m.act + ':' + a.id + ':1'}
              icon="repeat-2"
              title="این جلسه و جلسه‌های آینده"
              sub={fa(currentGroup(a, true).length) + ' جلسهٔ قطعی'}
            />
          </Box>
        </Sheet>
      );
    case 'status':
      return (
        <Confirm
          title={'ثبت وضعیت «' + statusNames[m.status] + '»'}
          a={'statusOk:' + a.id + ':' + m.status}
          label="ثبت وضعیت"
        >
          <Panel>
            <Lines rows={[[client(a.c), dt(a.d, a.t)]]} />
          </Panel>
          <Note tone="gray">وضعیت پرداخت جداگانه حفظ می‌شود.</Note>
        </Confirm>
      );
    case 'cancel':
      return (
        <Confirm title="لغو نوبت" label="تأیید لغو" danger a={'cancelOk:' + a.id + ':' + m.future}>
          <Panel>
            <Lines rows={currentGroup(a, m.future).map((z) => [client(z.c), dt(z.d, z.t)])} />
          </Panel>
          <Note tone="orange">واریزی قبلی خودکار بازپرداخت نمی‌شود. درخواست باز این نوبت بسته می‌شود.</Note>
        </Confirm>
      );
    case 'reject':
      return (
        <Sheet title="رد درخواست تغییر">
          <Field
            id="rejectReason"
            value={state.rejection}
            label="دلیل قابل نمایش به مراجع"
            ph="مثلاً زمان پیشنهادی آزاد نیست"
            max={120}
            mb={2}
          />
          <Note tone="gray">نوبت اصلی برقرار می‌ماند.</Note>
          <Button variant="danger" a={'saveReject:' + a.id}>
            ثبت پاسخ
          </Button>
        </Sheet>
      );
    case 'impact':
      return m.list.length ? (
        <Sheet title={fa(m.list.length) + ' نوبت تحت تأثیر'}>
          <Note tone="orange" icon="triangle-alert">
            ابتدا این نوبت‌ها را از صفحهٔ جزئیات تعیین تکلیف کنید. شیفت هنوز ذخیره نشده است.
          </Note>
          <Box>
            {m.list.map((z) => (
              <Item
                key={z.id}
                a={'details:' + z.id}
                icon="calendar-days"
                title={client(z.c)}
                sub={range(z.t, z.m)}
                tail={<Status a={z} />}
              />
            ))}
          </Box>
          <Button variant="outline" a="dismiss">
            اصلاح شیفت
          </Button>
        </Sheet>
      ) : (
        <Confirm a="saveShift" label="ذخیرهٔ شیفت" title="مرور تغییر شیفت">
          <Panel>
            <Lines
              rows={[
                [provider(sh.p), date(sh.d)],
                ['شیفت جدید', sh.h.leave ? 'مرخصی' : range(sh.h.start, sh.h.end - sh.h.start)],
              ]}
            />
          </Panel>
          <Note tone="teal">هیچ نوبت قطعی یا ورودی تحت تأثیر نیست.</Note>
        </Confirm>
      );
    case 'reviewPay': {
      const visit = ap(screen.id);
      return (
        <Confirm title={'تأیید ' + kindLabel[f.kind]} a="commitTx" label="ثبت و صدور رسید">
          <Panel>
            <Lines
              rows={[
                ['مراجع', client(visit.c)],
                ['صندوق', branchName()],
                ['روش', methodLabel[f.method]],
                ['مبلغ', money(readValue(f.amount)), true],
                estimate(state, visit),
                f.reason && ['دلیل', f.reason],
              ]}
            />
          </Panel>
          <Note tone="gray">این عملیات فقط در نمونه ثبت می‌شود.</Note>
        </Confirm>
      );
    }
    case 'checkClose':
      return (
        <Confirm title={'بستن صندوق ' + branchName()} a="saveClose" label="بستن صندوق">
          <Panel>
            <Lines
              rows={[
                ['خالص ثبت‌شده', money(sum(todayTx()))],
                ['مجموع واقعی', money(x.cash + x.pos)],
                ...diffs(x, byMethod),
                x.reason && ['شرح', x.reason],
              ]}
            />
          </Panel>
        </Confirm>
      );
    case 'reset':
      return (
        <Confirm title="شروع دوباره" label="شروع دوباره" a="doReset">
          <Note tone="orange">تغییرات این نمونه پاک می‌شود و داده‌های اولیه برمی‌گردد.</Note>
        </Confirm>
      );
    default:
      return null;
  }
}
