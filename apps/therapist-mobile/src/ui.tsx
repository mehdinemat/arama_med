import React from 'react'
import { Image, Pressable, Text, TextInput, View, StyleSheet, type TextInputProps } from 'react-native'
import type { PropsWithChildren } from 'react'
export const color = {
  ink: '#173b36',
  muted: '#536e66',
  mint: '#e0f1e7',
  accent: '#096a5c',
  surface: '#fff',
  line: '#dce6df',
  bg: '#f4f7f3',
}
export function Label({
  children,
  bold = false,
  size = 15,
  tone = color.ink,
}: { bold?: boolean; size?: number; tone?: string } & PropsWithChildren) {
  return (
    <Text
      style={{
        fontFamily: bold ? 'VazirBold' : 'Vazir',
        textAlign: 'right',
        writingDirection: 'rtl',
        fontSize: size,
        color: tone,
      }}
    >
      {children}
    </Text>
  )
}
export function Card({ children }: PropsWithChildren) {
  return <View style={s.card}>{children}</View>
}
export function Action({
  title,
  onPress,
  primary = false,
  disabled = false,
}: {
  title: string
  onPress: () => void
  primary?: boolean
  disabled?: boolean
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.action,
        {
          backgroundColor: primary ? color.accent : color.mint,
          opacity: disabled ? 0.45 : pressed ? 0.72 : 1,
        },
      ]}
    >
      <Label bold tone={primary ? 'white' : color.accent}>
        {title}
      </Label>
    </Pressable>
  )
}
export function Field({ title, ...props }: TextInputProps & { title: string }) {
  return (
    <View style={{ gap: 5 }}>
      <Label bold>{title}</Label>
      <TextInput
        {...props}
        accessibilityLabel={title}
        placeholderTextColor={color.muted}
        style={[s.input, props.multiline && { minHeight: 86, textAlignVertical: 'top' }]}
      />
    </View>
  )
}
const photos = [
  require('../assets/person0.jpg'),
  require('../assets/person1.jpg'),
  require('../assets/person2.jpg'),
  require('../assets/person3.jpg'),
  require('../assets/person4.jpg'),
  require('../assets/person5.jpg'),
  require('../assets/person6.jpg'),
  require('../assets/person7.jpg'),
  require('../assets/person8.jpg'),
]
export function Avatar({ n }: { n?: number }) {
  return n === undefined ? (
    <View
      style={[
        s.avatar,
        { backgroundColor: color.mint, alignItems: 'center', justifyContent: 'center' },
      ]}
    >
      <Label>❀</Label>
    </View>
  ) : (
    <Image style={s.avatar} source={photos[n]} />
  )
}
export function Item({
  title,
  detail,
  action,
  n,
}: {
  title: string
  detail?: string
  action: () => void
  n?: number
}) {
  return (
    <Pressable accessibilityRole="button" onPress={action} style={[s.card, s.row]}>
      {n !== undefined && <Avatar n={n} />}
      <View style={{ flex: 1 }}>
        <Label bold>{title}</Label>
        {detail && (
          <Label tone={color.muted} size={13}>
            {detail}
          </Label>
        )}
      </View>
      <Label tone={color.accent} size={21}>
        ‹
      </Label>
    </Pressable>
  )
}
export const s = StyleSheet.create({
  card: {
    padding: 16,
    borderRadius: 20,
    backgroundColor: color.surface,
    borderColor: color.line,
    borderWidth: 1,
    gap: 8,
  },
  row: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  wrap: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 7 },
  avatar: { height: 46, width: 46, borderRadius: 23 },
  input: {
    backgroundColor: '#fafcf9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#b2c9bc',
    paddingHorizontal: 12,
    minHeight: 46,
    fontFamily: 'Vazir',
    textAlign: 'right',
    color: color.ink,
    fontSize: 16,
  },
  action: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    paddingHorizontal: 13,
    minHeight: 46,
  },
})
