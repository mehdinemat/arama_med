import React, { createContext, useContext, useEffect, useState, type PropsWithChildren } from 'react'
import {
  Alert,
  AppState,
  DeviceEventEmitter,
  Image,
  NativeModules,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputProps,
  type ViewStyle,
  type TextStyle,
  type StyleProp,
} from 'react-native'
import { fa, dateText } from '@arama/utils'
import { art } from './art'
import type { Activity } from './model'
import type { Appointment } from '@arama/types'
export const c = {
  ink: '#152f2c',
  muted: '#506763',
  teal: '#096a5c',
  mint: '#e0f2e9',
  bg: '#f6f8f5',
  line: '#dfe8e4',
  white: '#ffffff',
  violet: '#705c99',
}
export const s = StyleSheet.create({
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 12 },
  between: {
    flexDirection: 'row-reverse',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  card: {
    borderWidth: 1,
    borderColor: '#e5ece6',
    backgroundColor: 'white',
    borderRadius: 22,
    padding: 17,
    gap: 13,
    elevation: 1,
    shadowColor: '#90aa9a',
  },
  task: { paddingVertical: 11, paddingHorizontal: 12, borderRadius: 20 },
  center: { justifyContent: 'center', alignItems: 'center' },
  grow: { flex: 1 },
  stack: { gap: 13 },
  heading: { minHeight: 48, marginTop: 1, marginBottom: 4, gap: 9 },
  tile: {
    width: 54,
    height: 54,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: c.mint,
  },
  section: { marginHorizontal: 1, marginTop: 5, marginBottom: -3, minHeight: 29 },
  field: {
    textAlign: 'right',
    fontFamily: 'Vazir',
    fontSize: 16,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#bdcec6',
    backgroundColor: 'white',
    borderRadius: 14,
    color: c.ink,
    minHeight: 46,
  },
  notice: { backgroundColor: '#fdf1dd', borderRadius: 16, padding: 13 },
})
export const Display = createContext({ large: false, simple: false, motion: true })
export type IconName = keyof typeof art
export function Icon({
  name,
  size = 23,
  color = c.teal,
}: {
  name: IconName
  size?: number
  color?: string
}) {
  return (
    <Image
      accessible={false}
      source={art[name]}
      resizeMode="contain"
      fadeDuration={0}
      style={{ width: size, height: size, tintColor: color }}
    />
  )
}
export function Txt({
  children,
  bold = false,
  size = 15,
  tone = c.ink,
  center = false,
  style,
  fixed = false,
}: PropsWithChildren<{
  bold?: boolean
  size?: number
  tone?: string
  center?: boolean
  fixed?: boolean
  style?: StyleProp<TextStyle>
}>) {
  const { large } = useContext(Display)
  const fontSize = large && !fixed ? size * 1.2 : size
  return (
    <Text
      style={[
        {
          fontSize,
          fontFamily: bold ? 'VazirBold' : 'Vazir',
          lineHeight: Math.ceil(fontSize * (bold ? 1.55 : 1.7)),
          includeFontPadding: false,
          textAlign: center ? 'center' : 'right',
          color: tone,
          writingDirection: 'rtl',
        },
        style,
      ]}
    >
      {children}
    </Text>
  )
}
export function Small({
  children,
  center,
  tone = c.muted,
}: PropsWithChildren<{ center?: boolean; tone?: string }>) {
  return (
    <Txt center={center} tone={tone} size={13}>
      {children}
    </Txt>
  )
}
export function Card({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const { width } = useWindowDimensions()
  return <View style={[s.card, width <= 375 && { padding: 12 }, style]}>{children}</View>
}
export function Tap({
  onPress,
  children,
  style,
  label,
  disabled = false,
  selected,
}: PropsWithChildren<{
  onPress: () => void
  style?: StyleProp<ViewStyle>
  label?: string
  disabled?: boolean
  selected?: boolean
}>) {
  const { motion } = useContext(Display)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        style,
        disabled && { opacity: 0.55 },
        pressed && { opacity: 0.75 },
        motion && pressed && { transform: [{ scale: 0.98 }] },
      ]}
    >
      {children}
    </Pressable>
  )
}
export function Button({
  title,
  onPress,
  icon,
  disabled,
  variant = 'primary',
  style,
}: {
  title: string
  onPress: () => void
  icon?: IconName
  disabled?: boolean
  variant?: 'primary' | 'secondary' | 'link'
  style?: StyleProp<ViewStyle>
}) {
  const { simple } = useContext(Display)
  const link = variant === 'link',
    main = variant === 'primary',
    tone = main ? 'white' : link ? c.teal : '#125b51'
  return (
    <Tap
      disabled={disabled}
      onPress={onPress}
      style={[
        s.row,
        s.center,
        {
          backgroundColor: main ? c.teal : link ? 'transparent' : '#e1f0ea',
          borderRadius: 16,
          gap: link ? 4 : 8,
          minHeight: link ? 35 : main && simple ? 65 : 53,
          paddingVertical: link ? 0 : 10,
          paddingHorizontal: link ? 0 : 12,
        },
        style,
      ]}
    >
      {icon && <Icon name={icon} size={link ? 19 : 22} color={tone} />}
      <Txt style={{ flexShrink: 1 }} center bold tone={tone} size={link ? 13.8 : 16.2}>
        {title}
      </Txt>
    </Tap>
  )
}
export function Round({
  icon,
  label,
  onPress,
  sound,
  active,
  disabled,
}: {
  icon: IconName
  label: string
  onPress: () => void
  sound?: boolean
  active?: boolean
  disabled?: boolean
}) {
  const size = useContext(Display).simple ? 50 : 45
  return (
    <Tap
      label={label}
      disabled={disabled}
      onPress={onPress}
      style={[
        s.center,
        {
          width: size,
          height: size,
          borderRadius: 30,
          borderWidth: sound ? 0 : 1,
          borderColor: '#e2eae5',
          backgroundColor: active ? c.teal : sound ? c.mint : 'white',
        },
      ]}
    >
      <Icon name={icon} size={active ? 17 : 22} color={active ? 'white' : c.teal} />
    </Tap>
  )
}
export const media = NativeModules.AramaMedia as {
  play: (id: string) => Promise<void>
  stop: () => void
  record: () => Promise<void>
  finishRecording: () => Promise<string>
  cancelRecording: () => void
  discard: (name: string) => void
  attach: () => Promise<{ uri: string; type: string } | null>
  open: (url: string) => Promise<void>
  chooseTime: (hour: number, minute: number) => Promise<string | null>
  calendar: (title: string, time: number, duration: number, daily: boolean) => Promise<void>
}
let current = 0
export function silence(pauseClip = true) {
  ++current
  media.stop()
  DeviceEventEmitter.emit('voiceChanged', '')
  if (pauseClip) DeviceEventEmitter.emit('quietClip')
}
export function Speak({ name, label = 'شنیدن راهنما' }: { name: string; label?: string }) {
  const [playing, setPlaying] = useState(false)
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener('voiceChanged', (id: string) => setPlaying(name === id))
    return () => sub.remove()
  }, [name])
  async function speak() {
    silence()
    if (playing) return
    const token = current
    DeviceEventEmitter.emit('voiceChanged', name)
    try {
      await media.play(name)
    } catch {
      if (token === current) Alert.alert('صدا پخش نشد', 'دوباره تلاش کن.')
    } finally {
      if (token === current) DeviceEventEmitter.emit('voiceChanged', '')
    }
  }
  return (
    <Round
      label={playing ? 'توقف پخش' : label}
      icon={playing ? 'Square' : 'Volume2'}
      sound
      active={playing}
      onPress={speak}
    />
  )
}
export function Header({ title, back, sound }: { title: string; back: () => void; sound?: string }) {
  return (
    <View style={[s.between, s.heading]}>
      <Round label="بازگشت" icon="ChevronRight" onPress={back} />
      <Txt style={{ flex: 1 }} bold center size={18.5}>
        {title}
      </Txt>
      {sound ? (
        <Speak name={sound} />
      ) : (
        <View style={[s.center, { width: 45 }]}>
          <Icon name="LockKeyhole" />
        </View>
      )}
    </View>
  )
}
export function Field(props: TextInputProps) {
  const { large } = useContext(Display)
  const [focus, set] = useState(false)
  return (
    <TextInput
      {...props}
      accessibilityLabel={props.accessibilityLabel || props.placeholder}
      onFocus={() => set(true)}
      onBlur={() => set(false)}
      placeholderTextColor="#65746e"
      selectionColor={c.teal}
      style={[
        s.field,
        large && { fontSize: 18 },
        props.multiline && { minHeight: 84, textAlignVertical: 'top' },
        focus && { borderColor: '#b87426', borderWidth: 2 },
        props.style,
      ]}
    />
  )
}
export function Segments({
  labels,
  selected,
  change,
}: {
  labels: string[]
  selected: number
  change: (i: number) => void
}) {
  return (
    <View style={[s.row, { padding: 4, gap: 2, backgroundColor: '#e7efea', borderRadius: 16 }]}>
      {labels.map((l, i) => (
        <Tap
          key={l}
          selected={i === selected}
          onPress={() => change(i)}
          style={[
            s.row,
            s.center,
            { flex: 1, minHeight: 43, borderRadius: 13, gap: 3 },
            selected === i && { backgroundColor: 'white', elevation: 2, shadowColor: '#8da99a' },
          ]}
        >
          {l === 'گزارش' && <Icon name="ChartNoAxesColumn" color={c.muted} size={19} />}
          <Txt size={14} bold center tone={i === selected ? c.teal : c.muted}>
            {l}
          </Txt>
        </Tap>
      ))}
    </View>
  )
}
const faces = Array.from([
  require('../assets/person0.jpg'),
  require('../assets/person1.jpg'),
  require('../assets/person2.jpg'),
  require('../assets/person3.jpg'),
  require('../assets/person4.jpg'),
  require('../assets/person5.jpg'),
  require('../assets/person6.jpg'),
  require('../assets/person7.jpg'),
  require('../assets/person8.jpg'),
])
export function Avatar({ n = 0 }: { n?: number }) {
  return (
    <View
      style={{
        padding: 2,
        backgroundColor: 'white',
        borderRadius: 30,
        borderWidth: 1,
        borderColor: '#dee6de',
        margin: -3,
      }}
    >
      <Image source={faces[n % 9]} style={{ width: 49, height: 49, borderRadius: 25 }} />
    </View>
  )
}
export const hasDemo = (id: string) => id === 'table' || id === 'buttons'
export function Art({
  item,
  mode = 'small',
}: {
  item: Activity
  mode?: 'small' | 'feature' | 'detail'
}) {
  const { simple } = useContext(Display)
  const feature = mode === 'feature',
    full = mode === 'detail' || (feature && simple)
  const id = item.exercise.id
  const source = art[id as IconName]
  const size = feature ? 29 : 23
  return (
    <View
      style={[
        s.center,
        { backgroundColor: c.bg, borderRadius: 16, overflow: 'hidden' },
        full
          ? { width: '100%', height: feature ? 164 : 212 }
          : feature
            ? { width: '30%', aspectRatio: 1.14 }
            : { width: 64, height: 58 },
      ]}
    >
      {source ? (
        <Image
          source={source}
          accessibilityLabel={item.exercise.title}
          fadeDuration={0}
          resizeMode={full ? 'contain' : 'cover'}
          style={{ width: '100%', height: '100%' }}
        />
      ) : (
        <Icon name="Leaf" />
      )}
      {hasDemo(id) && (
        <View
          style={[
            s.center,
            {
              position: 'absolute',
              bottom: feature ? 6 : 4,
              left: feature ? 6 : 4,
              width: size,
              height: size,
              borderRadius: 17,
              borderWidth: 1,
              borderColor: 'white',
              backgroundColor: '#143f39d9',
            },
          ]}
        >
          <Icon name="Play" size={13} color="white" />
        </View>
      )}
    </View>
  )
}
export function Meta({ item: a, center }: { item: Activity; center?: boolean }) {
  return (
    <View
      style={[s.row, { flexWrap: 'wrap', gap: 5, justifyContent: center ? 'center' : 'flex-start' }]}
    >
      <Icon name="Clock3" size={15} color={c.muted} />
      <Small>{fa(a.item.duration)} دقیقه</Small>
      <View
        style={{
          height: 4,
          width: 4,
          borderRadius: 2,
          backgroundColor: '#b6c3bb',
          marginHorizontal: 3,
        }}
      />
      <Icon name="Repeat2" size={15} color={c.muted} />
      <Small>{fa(a.item.reps)} نوبت</Small>
    </View>
  )
}
export const outcomes = ['مستقل', 'با کمک', 'بخشی از تمرین', 'نتوانستم', 'انجام نشد', 'بدون گزارش']
export function Task({ a, open }: { a: Activity; open: (item: Activity) => void }) {
  return (
    <Tap onPress={() => open(a)} style={[s.card, s.row, s.task]}>
      <Art item={a} />
      <View style={[s.grow, { gap: 3 }]}>
        <Txt size={15.6} bold>
          {a.exercise.title}
        </Txt>
        {a.outcome === 5 ? (
          <Meta item={a} />
        ) : (
          <Small tone={c.teal}>{outcomes[a.outcome]} · ویرایش نتیجه</Small>
        )}
      </View>
      <Icon name="ChevronLeft" color="#7a9288" size={20} />
    </Tap>
  )
}
export function Visit({ a, open }: { a: Appointment; open: (visit: Appointment) => void }) {
  return (
    <Tap onPress={() => open(a)} style={[s.card, s.row, s.task]}>
      <View style={[s.tile, { backgroundColor: '#ece9f8' }]}>
        <Icon name="CalendarDays" color={c.violet} />
      </View>
      <View style={[s.grow, { gap: 3 }]}>
        <Txt bold>
          {dateText(a.date, true).slice(0, -5)}، ساعت {fa(a.time)}
        </Txt>
        <Small>
          {a.clinicId === 'private' ? 'جلسهٔ خصوصی' : a.location} · {a.visit || 'حضوری'}
          {['لغو شده', 'عدم حضور'].includes(a.status) ? ' · ' + a.status : ''}
        </Small>
      </View>
      <Icon name="ChevronLeft" color="#7a9288" size={20} />
    </Tap>
  )
}
