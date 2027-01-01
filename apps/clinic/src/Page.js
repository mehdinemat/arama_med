import React from 'react';
import { View as V } from 'react-native';
import {
  C,
  useClinic,
  grow,
  center,
  Row,
  Stack,
  Small,
  H,
  Icon,
  Press,
  Button,
  Link,
  IB,
  Empty,
} from './ui';
import { time } from './format';

import { ScrollView, ActivityIndicator } from 'react-native';
export const NewButton = () => (
  <Button a="new" icon="plus">
    نوبت جدید
  </Button>
);
function Header({ title, action, root }) {
  const { branchName, pending, small, pad, big } = useClinic();
  return (
    <Row
      gap={4}
      between
      style={
        root
          ? { paddingTop: small ? 12 : 16, paddingHorizontal: pad, paddingBottom: 4 }
          : {
              paddingTop: 10,
              paddingHorizontal: 10,
              paddingBottom: 8,
              backgroundColor: 'white',
              borderBottomWidth: 1,
              borderBottomColor: C.line,
            }
      }
    >
      {root ? (
        <Press
          a="branches"
          label={'انتخاب شعبه، ' + branchName()}
          style={[
            grow,
            { flexDirection: 'row-reverse', gap: 7, alignItems: 'center' },
            big && { flexBasis: '48%' },
          ]}
        >
          {!title && <Icon name="brand" size={44} />}
          <V style={{ flexShrink: 1 }}>
            <H s={title ? 21 : 18} w={810} h={title ? 1.45 : 1.55} style={!title && { letterSpacing: -0.55 }}>
              {title || 'آراما کلینیک'}
            </H>
            <Row gap={4} wrap={false}>
              <Small w={550} h={1.55}>
                {branchName()}
              </Small>
              <Icon name="chevron-down" size={16} color={C.muted} />
            </Row>
          </V>
        </Press>
      ) : (
        <>
          <IB a="back" label="بازگشت" icon="arrow-right" />
          <H style={grow} w={810} h={1.58}>
            {title}
          </H>
        </>
      )}
      {action ||
        (root && <IB a="alerts" label="اعلان‌ها، نمایشی" icon="bell" ring dot={pending().length > 0} />)}
      <IB a="demo" label="تنظیمات نمونه" icon="ellipsis-vertical" />
    </Row>
  );
}
export function Page({ title, action, root = false, foot, children, nav = root }) {
  const { pad, small, screen, online, db, scenario, big, bottom, setScroll, scroll, jump } = useClinic();
  const ref = React.useRef(null);
  React.useLayoutEffect(() => {
    const id = requestAnimationFrame(() => ref.current?.scrollTo({ y: scroll, animated: false }));
    return () => cancelAnimationFrame(id);
  }, [jump]);
  return (
    <>
      <Header {...{ title, action, root }} />
      {!online && (
        <Row
          between
          wrap={false}
          style={{ paddingHorizontal: pad, paddingVertical: 7, backgroundColor: '#fff0d8' }}
        >
          <V style={grow}>
            <Small c="#753804" w={750}>
              قطع اتصال · آخرین به‌روزرسانی {time(db.updated)}
            </Small>
            <Small c="#753804">پیش‌نویس محلی · ثبت نهایی غیرفعال</Small>
          </V>
          <Link a="network" txtColor="#753804">
            اتصال
          </Link>
        </Row>
      )}
      <ScrollView
        testID={'page-' + (scenario || screen.name)}
        ref={ref}
        style={grow}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onScroll={(e) => setScroll(e.nativeEvent.contentOffset.y)}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: pad,
          paddingBottom: nav ? 135 + bottom : 24 + (foot ? 0 : bottom),
          paddingTop: screen.name === 'home' && !scenario ? 6 : 12,
        }}
      >
        {children}
      </ScrollView>
      {!nav && !!foot && (
        <V
          style={{
            borderTopWidth: 1,
            borderTopColor: C.line,
            backgroundColor: 'white',
            paddingBottom: bottom,
            boxShadow: '0px -4px 18px #18353704',
          }}
        >
          <Row
            style={{ paddingHorizontal: pad, paddingVertical: 12, alignItems: 'stretch' }}
            gap={small ? 8 : 10}
          >
            {React.Children.toArray(foot).map((child, i) =>
              React.cloneElement(child, {
                style: [{ flex: i ? 0.52 : 1 }, big && { flexBasis: '80%' }, child.props.style],
              }),
            )}
          </Row>
        </V>
      )}
    </>
  );
}
export function Scenario() {
  const { scenario, db } = useClinic();
  return (
    <Page
      root
      nav={false}
      foot={
        <Button variant="outline" a="endExample">
          خروج از وضعیت نمونه
        </Button>
      }
    >
      {scenario === 'loading' ? (
        <Stack gap={9} style={[center, { padding: 32 }]}>
          <ActivityIndicator size="large" color={C.teal} />
          <H>در حال دریافت برنامه…</H>
          <Small>آخرین به‌روزرسانی {time(db.updated)}</Small>
        </Stack>
      ) : scenario === 'empty' ? (
        <Empty icon="inbox" title="صف پذیرش خالی است" sub="هنوز نوبتی برای امروز ثبت نشده است.">
          <NewButton />
        </Empty>
      ) : (
        <Empty
          icon="cloud-alert"
          title="دریافت برنامه ناموفق بود"
          sub={'آخرین به‌روزرسانی ' + time(db.updated)}
        >
          <Button a="retry" icon="refresh-cw">
            تلاش دوباره
          </Button>
        </Empty>
      )}
    </Page>
  );
}
