import React, { useContext, useEffect, useRef } from 'react'
import { Animated, Image, StyleSheet, View, useWindowDimensions } from 'react-native'
import type { Appointment, Patient } from '@arama/types'
import { dateText, fa, today } from '@arama/utils'
import { gardenStage, stageNames, type Activity, type Garden, type Preferences } from './model'
import {
  Art,
  Avatar,
  Button,
  Card,
  Display,
  Icon,
  Meta,
  Round,
  Segments,
  Small,
  Speak,
  Tap,
  Task,
  Txt,
  Visit,
  c,
  s,
} from './ui'
import { art } from './art'
type HomeProps = {
  person: Patient
  prefs: Preferences
  list: Activity[]
  first?: Appointment
  open: (a: Activity) => void
  visit: (a: Appointment) => void
  go: (p: 'garden' | 'people' | 'lock' | 'progress') => void
  plan: (days: number) => void
}
export function Home({ person, prefs, list, first, open, visit, go, plan }: HomeProps) {
  const { large, simple } = useContext(Display),
    child = prefs.mode === 'child',
    care = prefs.caregiver && !child
  const name = person.name.split(' ')[0],
    small = useWindowDimensions().width <= 375
  const pending = list.filter((a) => a.outcome === 5),
    next = pending[0],
    done = list.filter((a) => a.outcome !== 5),
    count = done.length
  const speak = !list.length
    ? 'noActivity'
    : !next
      ? prefs.garden
        ? 'rest'
        : 'done'
      : child
        ? 'child'
        : 'today'
  return (
    <>
      <View style={[s.row, s.heading, { gap: small ? 6 : 9 }]}>
        {!child && (
          <Tap label="انتخاب پرونده" onPress={() => go('people')} style={{ marginLeft: 3 }}>
            <Avatar n={person.avatar} />
          </Tap>
        )}
        <View style={s.grow}>
          <Txt bold size={19.8} fixed>
            {care ? 'برنامهٔ ' + name : 'سلام ' + name + ' جان'}
          </Txt>
          <Txt size={12.6} tone={c.muted}>
            {care ? 'همراه · ' : ''}
            {dateText(today, true)}
          </Txt>
        </View>
        <Speak name={speak} />
        {child ? (
          <Round icon="LockKeyhole" label="خروج از حالت کودک" onPress={() => go('lock')} />
        ) : (
          <Round icon="ChartNoAxesColumn" label="روند تمرین‌ها" onPress={() => go('progress')} />
        )}
      </View>
      {prefs.garden ? (
        <Tap
          onPress={() => go('garden')}
          style={{
            minHeight: 161,
            paddingHorizontal: small ? 14 : 20,
            paddingVertical: 16,
            borderRadius: 25,
            overflow: 'hidden',
            backgroundColor: '#e4e9d0',
            alignItems: 'flex-end',
            justifyContent: 'center',
            gap: 1,
          }}
        >
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Image
              fadeDuration={0}
              source={art.hero}
              style={{ width: undefined, height: '100%', aspectRatio: 1.5, alignSelf: 'flex-start' }}
            />
          </View>
          <View style={[s.row, { gap: 5 }]}>
            <Icon name="Sprout" size={20} color="#2f5d41" />
            <Txt tone="#2f5d41" bold size={13}>
              باغ آراما
            </Txt>
          </View>
          <Txt
            bold
            fixed
            size={small ? 18 : large ? 20.7 : 20.4}
            tone="#254739"
            style={{ marginTop: 3 }}
          >
            {!list.length
              ? 'امروز وقت استراحته'
              : !pending.length
                ? 'همه را ثبت کردی!'
                : count
                  ? 'چه خوب پیش می‌ری!'
                  : 'با هم شروع کنیم'}
          </Txt>
          <Txt size={13} tone="#254739">
            {list.length ? fa(count) + ' از ' + fa(list.length) + ' تمرین ثبت شده' : 'گیاهت منتظرته'}
          </Txt>
          <View style={[s.row, { gap: 4, width: '43%', height: 6, marginTop: 6 }]}>
            {list.map((a) => (
              <View
                key={a.id}
                style={{
                  flex: 1,
                  height: 6,
                  borderRadius: 8,
                  backgroundColor: a.outcome === 5 ? '#fffaf0' : '#488358',
                }}
              />
            ))}
          </View>
          <View style={[s.row, { gap: 5, marginTop: 8 }]}>
            <Txt bold size={13} tone="#2f5d41">
              دیدن باغ من
            </Txt>
            <Icon name="ChevronLeft" size={16} color="#2f5d41" />
          </View>
        </Tap>
      ) : (
        <Card style={s.between}>
          <Txt bold>تمرین‌های امروز</Txt>
          <Txt>
            {fa(count)} از {fa(list.length)} ثبت شده
          </Txt>
        </Card>
      )}
      {next ? (
        <>
          <View style={[s.between, s.section]}>
            <Txt bold size={18.5}>
              {child ? 'بازی بعدی' : 'تمرین بعدی'}
            </Txt>
            {!child && (
              <Tap onPress={() => plan(0)} style={[s.row, { gap: 4, minHeight: 35 }]}>
                <Txt size={13.8} tone={c.teal} bold>
                  کل برنامه
                </Txt>
                <Icon name="ChevronLeft" size={17} />
              </Tap>
            )}
          </View>
          <Card style={{ padding: small ? 12 : 15, gap: 15 }}>
            <Tap
              onPress={() => open(next)}
              style={[s.row, { gap: small ? 10 : 17 }, simple && { flexDirection: 'column' }]}
            >
              <Art item={next} mode="feature" />
              <View style={simple ? { alignItems: 'center' } : s.grow}>
                <Small center={simple}>{next.plan.title}</Small>
                <Txt bold center={simple} size={20} style={{ marginTop: 1, marginBottom: 4 }}>
                  {next.exercise.title}
                </Txt>
                <Meta item={next} center={simple} />
              </View>
            </Tap>
            <Button title={child ? 'بزن بریم' : 'شروع تمرین'} icon="Play" onPress={() => open(next)} />
          </Card>
        </>
      ) : (
        <Card style={{ alignItems: 'center', paddingVertical: 38 }}>
          <View style={s.tile}>
            <Icon name={list.length ? 'CircleCheck' : 'Leaf'} />
          </View>
          <Txt size={18.5} bold>
            {list.length ? 'برنامهٔ امروز ثبت شد' : 'امروز تمرینی نداری'}
          </Txt>
          {!child && (
            <Button variant="link" title="دیدن برنامهٔ فردا" icon="ArrowLeft" onPress={() => plan(1)} />
          )}
        </Card>
      )}
      {!child && (!simple || !next) && list.length > Number(!!next) && (
        <>
          <View style={[s.between, s.section]}>
            <Txt bold size={18.5}>
              {pending.length > 1 ? 'دیگر تمرین‌ها' : 'نتیجه‌های امروز'}
            </Txt>
            {pending.length > 1 && (
              <View style={s.row}>
                <Icon name="Clock3" size={15} color={c.muted} />
                <Small>
                  {fa(pending.slice(1).reduce((n, a) => n + a.item.duration * a.item.reps, 0))} دقیقه
                </Small>
              </View>
            )}
          </View>
          {[...pending.slice(1), ...done].map((a) => (
            <Task key={a.id} a={a} open={open} />
          ))}
        </>
      )}
      {first && !child && (
        <>
          <Txt bold size={18.5} style={{ marginTop: 9 }}>
            جلسهٔ بعدی
          </Txt>
          <Visit a={first} open={visit} />
        </>
      )}
    </>
  )
}
const plants = ['ریحان', 'نعناع', 'شبدر']
export function GardenView({
  garden: g,
  update,
}: {
  garden: Garden
  update: (patch: Partial<Garden>) => void
}) {
  const n = g.credited.length,
    stage = gardenStage(n),
    kind = plants.indexOf(g.plant),
    watered = g.watered === today
  const { motion } = useContext(Display)
  const animation = useRef(new Animated.Value(0)).current
  useEffect(() => {
    if (!motion) return
    animation.setValue(0)
    const action = Animated.timing(animation, {
      toValue: 1,
      duration: watered ? 1150 : 540,
      useNativeDriver: true,
    })
    action.start()
    return () => action.stop()
  }, [motion, watered, kind, stage])
  return (
    <>
      <Card style={{ gap: 5, overflow: 'hidden' }}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Image
            source={art.background}
            style={{ width: '100%', height: '100%' }}
            resizeMode="stretch"
          />
        </View>
        <View style={{ alignSelf: 'center', width: '100%', maxWidth: 327, aspectRatio: 300 / 243 }}>
          <Animated.Image
            source={art[('plant' + kind + stage) as keyof typeof art]}
            resizeMode="contain"
            style={{
              width: '100%',
              height: '100%',
              transform: [
                {
                  scale: motion
                    ? animation.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.91, 1.02, 1] })
                    : 1,
                },
              ],
            }}
          />
          {watered &&
            motion &&
            [34, 47, 59].map((left, i) => (
              <Animated.View
                key={left}
                style={{
                  position: 'absolute',
                  top: 12,
                  left: (left + '%') as `${number}%`,
                  opacity: animation.interpolate({
                    inputRange: [0, 0.1, 0.7, 1],
                    outputRange: [0, 1, 0.8, 0],
                  }),
                  transform: [
                    {
                      translateY: animation.interpolate({
                        inputRange: [0, 1],
                        outputRange: [i * 11, 115 + i * 8],
                      }),
                    },
                  ],
                }}
              >
                <Icon name="Droplets" size={18} color="#509cc8" />
              </Animated.View>
            ))}
        </View>
        <Txt bold center size={22}>
          {g.plant} من
        </Txt>
        <Txt center tone={c.muted}>
          {stageNames[stage]} · {fa(n)} تلاش ثبت‌شده
        </Txt>
        <View style={[s.between, { marginTop: 16, gap: 3 }]}>
          {stageNames.map((l, i) => (
            <View key={l} style={{ alignItems: 'center', flexShrink: 1, gap: 2 }}>
              <Icon name={stage >= i ? 'LeafFilled' : 'Leaf'} color={stage >= i ? c.teal : c.muted} />
              <Txt size={12} center tone={stage >= i ? c.teal : c.muted}>
                {l}
              </Txt>
            </View>
          ))}
        </View>
      </Card>
      <Button
        icon={watered ? 'Check' : 'Droplets'}
        disabled={watered}
        title={watered ? 'امروز آب دادی' : 'آب دادن به گیاه'}
        onPress={() => update({ watered: today })}
      />
      <Card>
        <Txt bold>گیاهت را انتخاب کن</Txt>
        <Segments labels={plants} selected={kind} change={(i) => update({ plant: plants[i] })} />
        <Txt tone={c.muted}>
          حتی اگر بخشی از تمرین را انجام بدهی، گیاهت رشد می‌کند.{' '}
          {stage < 3 ? fa([1, 3, 6][stage] - n) + ' تلاش دیگر تا مرحلهٔ بعد. ' : ''}روزهای استراحت هم
          گیاهت سالم می‌ماند.
        </Txt>
      </Card>
    </>
  )
}
