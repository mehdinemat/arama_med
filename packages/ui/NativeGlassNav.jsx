import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Image,
  Keyboard,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native'
import icons from './nav-art/icons'

const fill = StyleSheet.absoluteFillObject
const ease = Easing.bezier(0.25, 0.1, 0.25, 1)
const spring = Easing.bezier(0.22, 1.42, 0.39, 1)
const materials = {
  4: [require('./nav-art/lens4.png'), require('./nav-art/drag4.png')],
  5: [require('./nav-art/lens5.png'), require('./nav-art/drag5.png')],
}
function useValue(initial) {
  const [v] = useState(() => new Animated.Value(initial))
  return v
}
function animate(value, toValue, duration, easing = ease, useNativeDriver = true) {
  value.stopAnimation()
  if (!duration) return value.setValue(toValue)
  Animated.timing(value, { toValue, duration, easing, useNativeDriver }).start()
}
function Tab({ item, active, near, pressed, compact, motion, onSelect, fonts }) {
  const [focus, setFocus] = useState(false)
  const lift = useValue(active ? 1 : 0)
  const tint = useValue(active ? 1 : 0)
  useLayoutEffect(() => {
    animate(lift, near ? 2 : active ? 1 : 0, motion ? 280 : 0)
    animate(tint, active || near ? 1 : 0, motion ? 190 : 0, ease, false)
  }, [active, near, motion])
  const color = tint.interpolate({ inputRange: [0, 1], outputRange: ['#506763', '#096a5c'] })
  const size = compact ? 19 : 23
  return (
    <Pressable
      testID={item.testId}
      accessibilityRole="tab"
      accessibilityLabel={item.title + (item.unread ? '، پیام خوانده‌نشده' : '')}
      accessibilityState={{ selected: active }}
      onPress={() => onSelect(item.id)}
      onFocus={() => setFocus(true)}
      onBlur={() => setFocus(false)}
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingTop: compact ? 0 : 2,
        gap: 1,
        borderWidth: 2,
        borderColor: focus ? '#096a5c' : 'transparent',
        borderRadius: 44,
        transform: [{ scale: pressed ? 0.965 : 1 }],
      }}
    >
      <Animated.View
        style={{
          transform: [
            { translateY: lift.interpolate({ inputRange: [0, 1, 2], outputRange: [0, -1, -3] }) },
            { scale: lift.interpolate({ inputRange: [0, 1, 2], outputRange: [1, 1.07, 1.2] }) },
          ],
        }}
      >
        <Animated.Image
          fadeDuration={0}
          source={icons[item.icon][Number(active)]}
          style={{ width: size, height: size, tintColor: color }}
        />
      </Animated.View>
      <Animated.Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.15}
        style={{
          fontFamily: fonts[Number(active)],
          fontSize: 11.5,
          lineHeight: 18,
          includeFontPadding: false,
          color,
        }}
      >
        {item.title}
      </Animated.Text>
      {item.unread && (
        <View
          style={{
            position: 'absolute',
            top: 1.5,
            left: '50%',
            marginLeft: 4.5,
            width: 10,
            height: 10,
            borderRadius: 5,
            borderWidth: 1.5,
            borderColor: 'white',
            backgroundColor: '#a7353c',
          }}
        />
      )}
    </Pressable>
  )
}

export function NativeGlassNav({
  items,
  active,
  onSelect,
  Blur,
  bottom = 0,
  fonts = ['Vazir', 'VazirBold'],
  motion = true,
}) {
  const { width, height } = useWindowDimensions()
  const compact = height <= 500,
    side = width <= 365 ? 10 : 15,
    h = compact ? 61.8 : 69.8
  const [shell, setShell] = useState(Math.min(width, 440))
  const surface = useRef(null),
    left = useRef((width - shell) / 2)
  const [keyboard, setKeyboard] = useState(Keyboard.isVisible())
  const [reduce, setReduce] = useState(false)
  const [pressed, press] = useState(-1),
    [near, preview] = useState(-1)
  const input = useRef(null),
    previous = useRef(active)
  const count = items.length,
    w = shell - 2 * side,
    slot = (w - 14) / count
  const target = count - 1 - items.findIndex((item) => item.id === active)
  const x = useValue(target),
    scale = useValue(0),
    glint = useValue(1),
    drag = useValue(0)
  const enabled = motion && !reduce
  useEffect(() => {
    let mounted = true
    AccessibilityInfo.isReduceMotionEnabled().then((value) => {
      if (mounted) setReduce(value)
    })
    const listeners = [
      AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce),
      Keyboard.addListener('keyboardDidShow', () => setKeyboard(true)),
      Keyboard.addListener('keyboardDidHide', () => setKeyboard(false)),
    ]
    return () => {
      mounted = false
      listeners.forEach((sub) => sub.remove())
    }
  }, [])
  function settle() {
    input.current = null
    press(-1)
    preview(-1)
    animate(x, target, enabled ? 480 : 0, spring)
    animate(scale, 0, enabled ? 480 : 0, spring)
    animate(drag, 0, enabled ? 300 : 0)
  }
  useLayoutEffect(() => {
    settle()
    if (!enabled) glint.setValue(1)
    else if (previous.current !== active) {
      glint.setValue(0)
      animate(glint, 1, 620, Easing.bezier(0, 0, 0.58, 1))
    }
    previous.current = active
  }, [active, slot, enabled, keyboard])
  function point(touch) {
    return Math.min(count - 1, Math.max(0, (touch.pageX - left.current - side - 7) / slot - 0.5))
  }
  function start({ nativeEvent: e }) {
    input.current = { id: e.identifier, start: e.pageX, moving: false }
    press(count - 1 - Math.round(point(e)))
  }
  function move({ nativeEvent: e }) {
    const info = input.current
    const finger = e.touches.find((t) => t.identifier === info?.id)
    if (!finger || !info) return
    if (!info.moving) {
      if (Math.abs(finger.pageX - info.start) <= 4) return
      info.moving = true
      press(-1)
      scale.setValue(1)
      drag.setValue(1)
    }
    const next = point(finger)
    x.setValue(next)
    preview(count - 1 - Math.round(next))
  }
  function rememberEnd({ nativeEvent: e }) {
    const finger = e.changedTouches.find((t) => t.identifier === input.current?.id)
    if (!finger) return
    input.current.released = count - 1 - Math.round(point(finger))
  }
  // RN fires responderEnd even for cancellation. Commit only on responderRelease.
  function release(e) {
    rememberEnd(e)
    const index = input.current?.released
    settle()
    if (index !== undefined) onSelect(items[index].id)
  }
  if (keyboard) return null
  return (
    <View
      ref={surface}
      collapsable={false}
      pointerEvents="box-none"
      onLayout={(e) => {
        setShell(e.nativeEvent.layout.width)
        surface.current?.measureInWindow((x) => {
          left.current = x
        })
      }}
      style={{
        position: 'absolute',
        bottom: 0,
        width: '100%',
        maxWidth: 440,
        alignSelf: 'center',
        height: bottom + 120,
        direction: 'ltr',
      }}
    >
      <Image
        pointerEvents="none"
        source={require('./nav-art/shade.png')}
        resizeMode="stretch"
        fadeDuration={0}
        style={{ position: 'absolute', bottom: 0, width: '100%', height: 85 + bottom }}
      />
      <View
        onStartShouldSetResponderCapture={() => true}
        onResponderGrant={start}
        onResponderMove={move}
        onResponderEnd={rememberEnd}
        onResponderTerminate={settle}
        onResponderRelease={release}
        style={{
          position: 'absolute',
          left: side,
          right: side,
          bottom: bottom + (compact ? 8 : 17),
          height: h,
          padding: 7,
          flexDirection: 'row-reverse',
        }}
      >
        <View pointerEvents="none" style={fill}>
          <View style={{ ...fill, borderRadius: 100, overflow: 'hidden' }}>
            <Blur key={active} style={fill} />
          </View>
          <Image
            source={require('./nav-art/glass.png')}
            resizeMode="stretch"
            fadeDuration={0}
            style={{ position: 'absolute', left: -40, top: -40, width: w + 80, height: h + 80 }}
          />
          <Animated.View
            style={{
              position: 'absolute',
              left: 7,
              top: 7,
              width: slot,
              height: h - 14,
              transform: [
                { translateX: Animated.multiply(x, slot) },
                { scaleX: scale.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] }) },
                { scaleY: scale.interpolate({ inputRange: [0, 1], outputRange: [1, 1.09] }) },
              ],
            }}
          >
            {materials[count].map((source, i) => (
              <Animated.Image
                key={i}
                source={source}
                fadeDuration={0}
                resizeMode="stretch"
                style={{
                  position: 'absolute',
                  left: -36,
                  top: -36,
                  width: slot + 72,
                  height: h - 14 + 72,
                  opacity: i ? drag : Animated.subtract(1, drag),
                }}
              />
            ))}
            <View style={{ ...fill, margin: 1, borderRadius: 46, overflow: 'hidden' }}>
              <Animated.Image
                fadeDuration={0}
                source={require('./nav-art/glint.png')}
                resizeMode="stretch"
                style={{
                  width: (slot - 2) * 2.3,
                  height: '100%',
                  opacity: glint.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 0] }),
                  transform: [
                    {
                      translateX: glint.interpolate({
                        inputRange: [0, 1],
                        outputRange: [-1.3 * (slot - 2), 0],
                      }),
                    },
                  ],
                }}
              />
            </View>
          </Animated.View>
          <Animated.Image
            source={require('./nav-art/shine.png')}
            fadeDuration={0}
            resizeMode="stretch"
            style={{
              position: 'absolute',
              width: w * 0.4,
              height: h,
              left: w * (0.5 / count - 0.2),
              transform: [{ translateX: Animated.multiply(x, w / count) }],
            }}
          />
        </View>
        {items.map((item, i) => (
          <Tab
            key={item.id}
            item={item}
            active={active === item.id}
            pressed={pressed === i}
            near={near === i}
            compact={compact}
            motion={enabled}
            fonts={fonts}
            onSelect={onSelect}
          />
        ))}
      </View>
    </View>
  )
}
