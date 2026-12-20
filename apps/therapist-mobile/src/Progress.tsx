import React, { useState } from 'react'
import { View } from 'react-native'
import type { DB } from '@arama/types'
import { stats, reportRows, outcomeLabels } from '@arama/services/patients'
import { today, addDays, dateText, fa } from '@arama/utils'
import { Action, Card, Label, s, color } from './ui'
export function Progress({ db, id, save }: { db: DB; id: string; save: (next: DB) => void }) {
  const [date, setDate] = useState(today),
    [editing, select] = useState('')
  const plans = db.plans.filter((p) => p.patientId === id)
  const rows = reportRows(
    plans,
    db.reports.filter((r) => r.patientId === id),
    addDays(today, -6),
    today,
  )
  const summary = stats(rows)
  const batch = rows.filter((r) => r.date === date)
  return (
    <>
      <Card>
        <Label bold size={20}>
          روند هفت روز اخیر
        </Label>
        <Label>
          {fa(summary.complete)} انجام کامل از {fa(summary.reported)} گزارش
        </Label>
        <View
          style={{ height: 9, borderRadius: 6, backgroundColor: color.mint, alignItems: 'flex-end' }}
        >
          <View
            style={{
              height: 9,
              borderRadius: 6,
              backgroundColor: color.accent,
              width: ((summary.percent ?? 0) + '%') as `${number}%`,
            }}
          />
        </View>
        <Label size={13}>{fa(summary.missing)} تمرین بدون گزارش</Label>
      </Card>
      <View style={s.wrap}>
        {Array.from({ length: 7 }, (_, i) => addDays(today, -i)).map((d) => (
          <Action
            key={d}
            title={dateText(d)}
            primary={date === d}
            onPress={() => {
              setDate(d)
              select('')
            }}
          />
        ))}
      </View>
      {batch.map((r) => (
        <Card key={r.id}>
          <Label bold>{db.exercises.find((e) => e.id === r.exerciseId)?.title}</Label>
          <Label>{outcomeLabels[r.outcome]}</Label>
          <Action title="ثبت یا اصلاح نتیجه" onPress={() => select(editing === r.id ? '' : r.id)} />
          {editing === r.id && (
            <View style={s.wrap}>
              {outcomeLabels.slice(0, 5).map((o, i) => (
                <Action
                  key={o}
                  title={o}
                  primary={r.outcome === i}
                  onPress={() => {
                    save({
                      ...db,
                      reports: [...db.reports.filter((x) => x.id !== r.id), { ...r, outcome: i }],
                    })
                    select('')
                  }}
                />
              ))}
            </View>
          )}
        </Card>
      ))}
      {!batch.length && <Label>برای این روز تمرینی ثبت نشده است.</Label>}
    </>
  )
}
