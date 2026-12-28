import React, { createContext, useContext, useState, useRef } from 'react';
import {
  View as V,
  Text,
  Image,
  Pressable,
  TextInput,
  Platform,
  StyleSheet,
  AccessibilityInfo,
  findNodeHandle,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import icons from './icons.json';
import tokens from '../assets/arama-tokens.json';
import { fa, phone, readValue, num, money, statusNames } from './format';
export const Clinic = createContext(null);
export const useClinic = () => useContext(Clinic);
export const C = { ...tokens.color, dark: '#07584d', white: '#ffffff' };
export const tones = {
  teal: [C.teal, C.mint],
  blue: [C.blue, '#e6f0fb'],
  purple: [C.purple, '#eeeaf9'],
  orange: [C.amber, '#fff0d8'],
  red: [C.red, '#fce9e8'],
  gray: [C.muted, C.haze],
  neutral: ['#466167', '#ebf0f1'],
  count: ['#33565b', '#dfecec'],
};
export const grow = { flex: 1, minWidth: 0 };
export const center = { alignItems: 'center', justifyContent: 'center' };
export const edge = { borderColor: C.line, borderWidth: 1 };
export const shadow = { boxShadow: '0px 2px 5px #193c3310' };
export const card = { ...edge, ...shadow, backgroundColor: 'white', borderRadius: 18 };
const horizontal = { flexDirection: 'row-reverse', alignItems: 'center' };
export const split = { justifyContent: 'space-between' };
export function Row({ children, gap = 10, wrap, style, between = false, ...props }) {
  const { big } = useClinic();
  return (
    <V
      {...props}
      style={[horizontal, { gap }, between && split, (wrap ?? big) && { flexWrap: 'wrap' }, style]}
    >
      {children}
    </V>
  );
}
export function Stack({ gap = 12, style, children }) {
  return <V style={[{ gap }, style]}>{children}</V>;
}
export function T({ children, s = 15, w = 500, c = C.ink, h = 1.7, align = 'right', style, ...props }) {
  const { scale } = useClinic();
  return (
    <Text
      {...props}
      style={[
        {
          fontSize: s * scale,
          fontFamily: 'V' + w,
          lineHeight: s * scale * h,
          color: c,
          textAlign: align,
          writingDirection: 'rtl',
          includeFontPadding: false,
          flexShrink: 1,
        },
        Platform.OS === 'web' && { direction: 'rtl', overflowWrap: 'anywhere' },
        style,
      ]}
    >
      {'\u200f'}
      {React.Children.map(children, (child) => {
        // Apply tabular digits to isolated clocks and phone numbers only.
        if (typeof child !== 'string' || !child.includes('\u2066')) return child;
        return child.split(/(\u2066[^\u2069]+\u2069)/).map((part, i) =>
          part.startsWith('\u2066') && /[: ]/.test(part) ? (
            <Text key={i} style={{ fontVariant: ['tabular-nums'] }}>
              {part}
            </Text>
          ) : (
            part
          ),
        );
      })}
    </Text>
  );
}
export const Small = (props) => <T s={13} c={C.muted} {...props} />;
export const H = ({ level = 2, ...props }) => (
  <T
    accessibilityRole="header"
    s={level === 1 ? 21 : level === 2 ? 18 : 16}
    h={level === 1 ? 1.58 : 1.7}
    w={level === 1 ? 810 : 750}
    {...props}
  />
);
export const Icon = React.memo(function Icon({ name, size = 21, color = C.ink, weight = 1.8 }) {
  const brand = name === 'brand';
  return (
    <V
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{ width: size, height: size }}
    >
      <SvgXml
        width={size}
        height={size}
        xml={
          '<svg viewBox="0 0 ' +
          (brand ? '80 80' : '24 24') +
          '" fill="none" stroke="' +
          (brand ? 'none' : color) +
          '" stroke-width="' +
          weight +
          '" stroke-linecap="round" stroke-linejoin="round">' +
          icons[name] +
          '</svg>'
        }
      />
    </V>
  );
});
export function focusNode(node) {
  if (!node) return;
  if (Platform.OS === 'web') node.focus?.({ preventScroll: true });
  else {
    const handle = findNodeHandle(node);
    if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
  }
}
export function Press({
  focusOnMount = false,
  a,
  label,
  style,
  children,
  disabled = false,
  selected,
  expanded,
  checked,
  role = 'button',
  ...props
}) {
  const { act, online, trigger } = useClinic();
  const blocked = disabled || (!online && ['commit', 'reviewPay', 'checkClose', 'saveClient'].includes(a));
  const ref = useRef(null);
  React.useEffect(() => {
    if (!focusOnMount) return;
    const frame = requestAnimationFrame(() => focusNode(ref.current));
    return () => cancelAnimationFrame(frame);
  }, [focusOnMount]);
  return (
    <Pressable
      ref={ref}
      testID={typeof a === 'string' ? a : undefined}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled: blocked, expanded, checked }}
      disabled={blocked}
      onPress={() => {
        trigger.current = ref.current;
        typeof a === 'function' ? a() : act(a);
      }}
      style={({ pressed }) => [
        { minHeight: 48, minWidth: 48 },
        style,
        blocked && { opacity: 0.52 },
        pressed && { opacity: 0.76, transform: [{ translateY: 1 }] },
      ]}
      {...props}
    >
      {children}
    </Pressable>
  );
}
export function Button({ a, children, icon, end, variant = 'primary', style, s, size, txtColor, ...props }) {
  const { small } = useClinic();
  const link = variant === 'link';
  const [bg, fg] = {
    primary: [C.teal, 'white'],
    danger: [C.red, 'white'],
    outline: ['white', C.dark],
    subtle: ['#e4f6f2', C.dark],
    link: ['transparent', C.teal],
    white: ['white', C.teal],
  }[variant];
  const color = txtColor || fg;
  return (
    <Press
      a={a}
      style={[
        horizontal,
        center,
        {
          gap: link ? 5 : 7,
          borderRadius: link ? 10 : 14,
          backgroundColor: bg,
          paddingHorizontal: link ? 0 : small ? 11 : 16,
          paddingVertical: link ? 0 : 9,
          flexShrink: 1,
        },
        variant === 'primary' && { boxShadow: '0px 3px 7px #087a721b' },
        variant === 'outline' && { borderWidth: 1, borderColor: '#bddbd7' },
        style,
      ]}
      {...props}
    >
      {icon && <Icon name={icon} size={size || (link ? 18 : 21)} color={color} />}
      <T align="center" s={s || (link ? 14 : 15)} h={1.55} w={link ? 650 : 700} c={color}>
        {children}
      </T>
      {end && <Icon name={end} size={17} color={color} />}
    </Press>
  );
}
export const Link = (props) => <Button variant="link" {...props} />;
export const IB = ({ a, icon, label, ring, dot }) => (
  <Press
    label={label}
    a={a}
    style={[
      center,
      { width: 48, height: 48, borderRadius: 24 },
      ring && { ...edge, backgroundColor: 'white' },
    ]}
  >
    <Icon size={22} name={icon} />
    {dot && (
      <V
        style={{
          position: 'absolute',
          top: 9,
          right: 10,
          width: 11,
          height: 11,
          borderRadius: 6,
          borderWidth: 2,
          borderColor: 'white',
          backgroundColor: '#f47f56',
        }}
      />
    )}
  </Press>
);
export function Panel({ style, children }) {
  const { small } = useClinic();
  return <V style={[card, { padding: small ? 12 : 15 }, style]}>{children}</V>;
}
export const Box = ({ children, style }) => (
  <V style={[card, { overflow: 'hidden' }, style]}>
    {React.Children.toArray(children).map((child, i) => (
      <V key={child.key ?? i} style={i ? { borderTopColor: '#e8efef', borderTopWidth: 1 } : null}>
        {child}
      </V>
    ))}
  </V>
);
export const Section = ({ title, tail, count, late }) => (
  <Row between style={{ minHeight: 44, marginTop: 8, marginBottom: 4 }}>
    <Row gap={6}>
      <H>{title}</H>
      {count != null && (
        <Pill tone={late ? 'orange' : 'count'} compact>
          {fa(count)}
        </Pill>
      )}
    </Row>
    {tail}
  </Row>
);
export function Tile({ icon, tone = 'teal', large = false, size }) {
  let n = large ? 64 : 40;
  return (
    <V
      style={[
        center,
        { width: n, height: n, borderRadius: large ? 22 : 13, backgroundColor: tones[tone][1] },
      ]}
    >
      <Icon name={icon} size={size || (large ? 30 : 21)} color={tones[tone][0]} />
    </V>
  );
}
const portraits = [
  require('../assets/people/person2.jpg'),
  require('../assets/people/person1.jpg'),
  require('../assets/people/person8.jpg'),
  require('../assets/people/person7.jpg'),
  require('../assets/people/person4.jpg'),
  null,
  null,
  require('../assets/people/person5.jpg'),
];
export function Avatar({ id, size = 44 }) {
  const { client } = useClinic();
  const st = { width: size, height: size, borderRadius: size / 2, backgroundColor: C.mint };
  return portraits[id] ? (
    <Image accessible={false} source={portraits[id]} style={st} />
  ) : (
    <V style={[st, center]}>
      <T s={16} w={750} c={C.teal}>
        {client(id)[0]}
      </T>
    </V>
  );
}
export function Pill({ tone = 'neutral', icon, children, compact = false }) {
  const [fg, bg] = tones[tone];
  return (
    <Row
      wrap={false}
      gap={5}
      style={{
        alignSelf: 'center',
        backgroundColor: bg,
        borderRadius: 9,
        paddingVertical: 4,
        paddingHorizontal: compact ? 6 : 9,
        minWidth: compact ? 25 : 0,
        minHeight: 26,
        justifyContent: 'center',
        maxWidth: '100%',
      }}
    >
      {icon && <Icon name={icon} size={15} color={fg} />}
      <T s={12} w={650} c={fg} h={1.55}>
        {children}
      </T>
    </Row>
  );
}
export const Status = ({ a, compact }) => (
  <Pill
    compact={compact}
    icon={a.status === 'in' ? 'user-round-check' : null}
    tone={{ set: 'blue', in: 'teal', cancel: 'red', absent: 'orange' }[a.status]}
  >
    {statusNames[a.status]}
  </Pill>
);
export function Paid({ a, compact }) {
  const { paid, due } = useClinic();
  const n = due(a);
  return n < 0 ? (
    <Pill tone="purple">قابل بازپرداخت</Pill>
  ) : !n ? (
    <Pill compact={compact} icon="check" tone="teal">
      {a.status === 'cancel' ? 'بدون مانده' : 'تسویه'}
    </Pill>
  ) : paid(a) ? (
    <Small>{'مانده ' + money(n)}</Small>
  ) : (
    <Pill compact={compact} tone="orange">
      {['done', 'absent'].includes(a.status) ? 'بدهکار' : 'پرداخت نشده'}
    </Pill>
  );
}
export function Item({ a, icon, tone, title, sub, tail, avatar, style, label }) {
  const { big } = useClinic();
  return (
    <Press
      label={label}
      a={a}
      style={[
        horizontal,
        { paddingVertical: 10, paddingHorizontal: 14, minHeight: 66, gap: 11 },
        big && { flexWrap: 'wrap' },
        style,
      ]}
    >
      {avatar != null ? <Avatar id={avatar} /> : icon && <Tile icon={icon} tone={tone} />}
      <V style={[grow, big && { flexBasis: '45%' }]}>
        <T w={750} h={1.55}>
          {title}
        </T>
        {!!sub && (
          <Small h={1.55} style={{ marginTop: 2 }}>
            {sub}
          </Small>
        )}
      </V>
      {tail ?? <Icon name="chevron-left" size={18} color="#6b8186" />}
    </Press>
  );
}
export function ClientItem({ id, book }) {
  const { db } = useClinic(),
    u = db.clients[id];
  return (
    <Item
      a={(book ? 'pick:' : 'profile:') + id}
      avatar={id}
      title={u.name}
      sub={phone(u.phone) + (u.guardian ? ' · همراه' : '')}
      tail={
        <Row wrap={false} gap={11}>
          <Small>{fa(u.age)} سال</Small>
          <Icon name="chevron-left" size={17} color={C.muted} />
        </Row>
      }
    />
  );
}
export function Lines({ rows, compact = false, trim = true, style }) {
  const entries = rows.filter(Boolean);
  return (
    <V style={style}>
      {entries.map(([key, value, em], i) => (
        <Row
          between
          key={i}
          style={{
            paddingTop: !i && trim ? 0 : compact ? 6 : 11,
            paddingBottom: i === entries.length - 1 && trim ? 0 : compact ? 6 : 11,
            borderTopWidth: i ? 1 : 0,
            borderTopColor: '#e8efef',
          }}
        >
          <T s={em ? 16 : 14} c={C.muted} w={em ? 750 : 400}>
            {key}
          </T>
          {React.isValidElement(value) ? (
            value
          ) : (
            <T style={{ flexShrink: 1 }} s={em ? 16 : 14} align="left" w={750} c={em ? C.dark : C.ink}>
              {value}
            </T>
          )}
        </Row>
      ))}
    </V>
  );
}
export function Note({ children, tone = 'blue', title, icon = 'info', style }) {
  const [color, bg] = tones[tone];
  return (
    <Row
      wrap={false}
      gap={9}
      style={[
        {
          alignItems: 'flex-start',
          backgroundColor: bg,
          paddingVertical: 12,
          paddingHorizontal: 13,
          borderRadius: 14,
        },
        style,
      ]}
    >
      <V style={{ marginTop: 3 }}>
        <Icon name={icon} color={color} size={19} />
      </V>
      <V style={grow}>
        {!!title && (
          <T s={13.5} w={750} h={1.85} c={color}>
            {title}
          </T>
        )}
        <T s={13.5} h={1.85} w={400} c={color}>
          {children}
        </T>
      </V>
    </Row>
  );
}
export const Empty = ({ icon, title, sub, children }) => (
  <Stack gap={9} style={{ paddingVertical: 32, paddingHorizontal: 16, alignItems: 'center' }}>
    <Tile large icon={icon} />
    <H align="center">{title}</H>
    {!!sub && (
      <T s={14} h={1.9} align="center" c={C.muted}>
        {sub}
      </T>
    )}
    {children}
  </Stack>
);
export function Choice({ a, title, sub, icon, on }) {
  return (
    <Press
      a={a}
      selected={on}
      style={[
        horizontal,
        {
          padding: 12,
          borderWidth: 1,
          borderColor: on ? C.teal : '#d7e4e3',
          borderRadius: 14,
          backgroundColor: on ? '#e9f9f5' : 'white',
          minHeight: 58,
          gap: 11,
        },
      ]}
    >
      {icon && <Tile icon={icon} />}
      <V style={grow}>
        <T h={1.55} w={750} c={on ? C.dark : C.ink}>
          {title}
        </T>
        {!!sub && (
          <Small h={1.55} style={{ marginTop: 2 }}>
            {sub}
          </Small>
        )}
      </V>
      <V
        style={{
          width: 19,
          height: 19,
          borderRadius: 10,
          borderWidth: on ? 6 : 1.5,
          borderColor: on ? C.teal : '#a1b9b6',
        }}
      />
    </Press>
  );
}
export function Seg({ a, items, selected, icons }) {
  const { big } = useClinic();
  return (
    <Row gap={2} style={{ backgroundColor: '#e6eeee', borderRadius: 15, padding: 4, alignItems: 'stretch' }}>
      {items.map((v, i) => (
        <Button
          key={i}
          a={a + ':' + i}
          selected={i === selected}
          variant="link"
          icon={icons?.[i]}
          txtColor={i === selected ? C.dark : C.muted}
          style={[
            grow,
            { padding: 5, borderRadius: 12 },
            big && { flexBasis: '39%' },
            i === selected && { backgroundColor: 'white', boxShadow: '0px 1px 5px #163b4415' },
          ]}
        >
          {v}
        </Button>
      ))}
    </Row>
  );
}
export function Chips({ items, selected, a, style }) {
  const { small } = useClinic();
  return (
    <Row gap={8} wrap style={style}>
      {items.map(([id, text], i) => (
        <Button
          variant="link"
          key={i}
          a={a + ':' + id}
          selected={selected === id}
          txtColor={selected === id ? C.dark : C.ink}
          s={13.5}
          style={{
            paddingHorizontal: small ? 11 : 13,
            paddingVertical: 8,
            flexGrow: 1,
            borderWidth: 1,
            borderRadius: 13,
            borderColor: selected === id ? C.teal : '#d5e4e3',
            backgroundColor: selected === id ? '#e9f9f5' : 'white',
          }}
        >
          {text}
        </Button>
      ))}
    </Row>
  );
}
export function Check({ id, value, children }) {
  const { field } = useClinic();
  return (
    <Press
      testID={id}
      role="checkbox"
      checked={!!value}
      a={() => field(id, !value)}
      style={[horizontal, { gap: 10 }]}
    >
      <V
        style={[
          center,
          {
            width: 22,
            height: 22,
            borderWidth: 1,
            borderColor: value ? C.teal : '#81938d',
            backgroundColor: value ? C.teal : 'white',
            borderRadius: 3,
          },
        ]}
      >
        {value && <Icon name="check" color="white" size={18} />}
      </V>
      <T w={550} s={14}>
        {children}
      </T>
    </Press>
  );
}
const fieldStyle = {
  ...horizontal,
  borderWidth: 1,
  borderColor: '#c9dada',
  borderRadius: 13,
  paddingHorizontal: 13,
  gap: 10,
  backgroundColor: 'white',
  minHeight: 52,
};
export function Select({ id, label, options, value }) {
  const { select } = useClinic();
  const v = options.find(([k]) => k === value)?.[1];
  return (
    <Stack gap={5} style={{ marginBottom: 14, flexGrow: 1 }}>
      <T s={14} w={650}>
        {label}
      </T>
      <Press
        testID={id}
        a={() => select(id, label, options, value)}
        label={label + '، ' + v}
        style={[fieldStyle, { paddingVertical: 10, paddingLeft: 3 }]}
      >
        <T s={16} style={grow}>
          {v}
        </T>
        <Icon name="chevron-down" size={16} />
      </Press>
    </Stack>
  );
}
export function Field({ id, label, value, ph, suffix, numeric, tel, currency, max = 55, mb = 14 }) {
  const { field, scale } = useClinic();
  const [focused, set] = useState(false);
  const search = id === 'query';
  const change = (v) => field(id, currency && v && Number.isFinite(readValue(v)) ? num(readValue(v)) : v);
  return (
    <Stack gap={5} style={{ marginBottom: mb }}>
      {!!label && (
        <T s={14} w={650}>
          {label}
        </T>
      )}
      <V
        style={[
          fieldStyle,
          { minHeight: search ? 57 : id === 'amount' ? 50 : 52 },
          focused && { borderColor: C.teal, boxShadow: '0px 0px 0px 2px #087a7216' },
        ]}
      >
        {search && <Icon name="search" color={C.muted} />}
        <TextInput
          testID={'input-' + id}
          value={value ?? ''}
          placeholder={ph}
          accessibilityLabel={label || ph}
          placeholderTextColor="#6a8085"
          onChangeText={change}
          maxLength={currency ? 16 : tel ? 15 : max}
          keyboardType={tel ? 'phone-pad' : numeric || currency ? 'number-pad' : 'default'}
          onFocus={() => set(true)}
          onBlur={() => {
            set(false);
            if (id === 'age') field('ageBlur');
          }}
          autoCorrect={false}
          style={[
            grow,
            {
              minHeight: 48,
              fontFamily: value ? 'V500' : 'V400',
              fontSize: (value ? 16 : 14) * scale,
              padding: 0,
              color: C.ink,
              textAlign: tel ? 'left' : 'right',
              writingDirection: currency || tel ? 'ltr' : 'rtl',
            },
            Platform.OS === 'web' && { outlineStyle: 'none', direction: currency || tel ? 'ltr' : 'rtl' },
          ]}
        />
        {!!suffix && <Small>{suffix}</Small>}
      </V>
    </Stack>
  );
}
export const Rule = () => (
  <V
    style={{ height: 1, borderWidth: 0.6, borderStyle: 'dashed', borderColor: '#cfdfde', marginVertical: 10 }}
  />
);
export function Grid({ children, n = 3, gap = 8 }) {
  const list = React.Children.toArray(children);
  return (
    <Stack gap={gap}>
      {Array.from({ length: Math.ceil(list.length / n) }, (_, i) => (
        <Row key={i} gap={gap} wrap={false} style={{ alignItems: 'stretch' }}>
          {Array.from({ length: n }, (_, j) => (
            <V key={j} style={grow}>
              {list[i * n + j]}
            </V>
          ))}
        </Row>
      ))}
    </Stack>
  );
}
const stripes =
  '<svg width="100%" height="100%" fill="none"><path d="' +
  Array.from({ length: 110 }, (_, i) => 'M' + i * 8 + ' 0l-210 250').join(' ') +
  '" stroke="#dbe6e4" opacity=".53" stroke-width="2"/></svg>';
export const Hatch = React.memo(() => (
  <V pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
    <SvgXml width="100%" height="100%" xml={stripes} />
  </V>
));
export function Slot({ a, primary, sub, busy, on }) {
  const color = busy ? '#536963' : on ? 'white' : C.dark;
  return (
    <Press
      a={a}
      selected={on}
      style={[
        center,
        {
          overflow: 'hidden',
          flexGrow: 1,
          minHeight: 64,
          padding: 2,
          borderWidth: 1,
          borderColor: busy ? '#dde4e4' : on ? C.teal : '#d5e4e3',
          backgroundColor: busy ? '#f2f5f5' : on ? C.teal : 'white',
          borderRadius: 13,
        },
      ]}
    >
      {busy && <Hatch />}
      <T s={16} w={650} h={1.55} c={color}>
        {primary}
      </T>
      {!!sub && (
        <T s={12} h={1.65} c={color} align="center">
          {sub}
        </T>
      )}
    </Press>
  );
}
