import { useEffect, useState, useRef } from 'react'
import { Mic, Paperclip, Square, Send, X } from 'lucide-react'
import { saveMedia } from '@arama/services/plans'
import { load, save } from '@arama/services/store'
import { Attachment } from '@arama/ui/Attachment'
import type { DB, Feedback, Patient } from '@arama/types'
import { dateText, today, uid, pad } from '@arama/utils'
import { Avatar, silence } from './ui'
import { exerciseArt } from './model'
import { stamp } from '@arama/services/followups'

export function Messages({
  db,
  person,
  title,
  sender,
  commit,
  toast,
}: {
  db: DB
  person: Patient
  title: string
  sender: string
  commit: (db: DB) => void
  toast: (s: string) => void
}) {
  const [body, write] = useState(''),
    [file, attach] = useState<File>(),
    [busy, wait] = useState(false),
    [recording, setRec] = useState(false)
  const recorder = useRef<MediaRecorder | null>(null)
  const live = useRef(true)
  useEffect(
    () => () => {
      live.current = false
      recorder.current?.stream.getTracks().forEach((t) => t.stop())
    },
    [],
  )
  const items = db.feedback.filter(
    (f) => f.patientId === person.id && ['message', 'feedback', 'missed'].includes(f.kind),
  )
  const notes = db.notes.filter((n) => n.patientId === person.id && n.shared)
  async function record() {
    if (recording) {
      recorder.current?.stop()
      return
    }
    let stream: MediaStream | undefined
    try {
      silence()
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!live.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const rec = new MediaRecorder(stream)
      recorder.current = rec
      const chunks: Blob[] = []
      rec.ondataavailable = (evt) => {
        if (evt.data.size) chunks.push(evt.data)
      }
      const limit = setTimeout(() => {
        if (rec.state === 'recording') rec.stop()
      }, 60000)
      rec.onstop = () => {
        clearTimeout(limit)
        rec.stream.getTracks().forEach((t) => t.stop())
        if (live.current) {
          setRec(false)
          if (chunks.length)
            attach(new File(chunks, 'پیام صوتی', { type: rec.mimeType || 'audio/webm' }))
        }
      }
      rec.start()
      setRec(true)
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      toast('میکروفن در دسترس نیست. می‌توانی فایل صدا را پیوست کنی.')
    }
  }
  async function send() {
    if (
      file &&
      (!/^(image\/(jpeg|png|webp|heic)|audio\/|video\/)/.test(file.type) ||
        file.size > 20 * 1024 * 1024)
    ) {
      toast('عکس، ویدئو یا صدای کمتر از ۲۰ مگابایت انتخاب کن.')
      return
    }
    wait(true)
    try {
      const media = file ? await saveMedia(file) : undefined
      const latest = load(),
        d = new Date()
      const msg: Feedback = {
        id: uid(),
        date: today,
        patientId: person.id,
        kind: 'message',
        title: title || 'پیام ' + sender,
        body: body.trim() || file?.name || '',
        sender,
        read: false,
        media,
        time: pad(d.getHours()) + ':' + pad(d.getMinutes()),
      }
      const next = { ...latest, feedback: [msg, ...latest.feedback] }
      if (!save(next)) throw Error()
      commit(next)
      write('')
      attach(undefined)
      toast('پیام در صندوق درمانگر روی همین دستگاه ثبت شد.')
    } catch {
      toast('پیام ذخیره نشد. فضای دستگاه را بررسی کن.')
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="row">
        <Avatar />
        <div>
          <b>{db.profile.name}</b>
          <small>کاردرمانگر · گفت‌وگوی آزمایشی روی این دستگاه</small>
        </div>
      </div>
      <section className="card stack">
        {title && <b>{title}</b>}
        <textarea
          value={body}
          onChange={(e) => write(e.target.value)}
          aria-label="متن پیام"
          placeholder="برای درمانگرت بنویس…"
        />
        {file && (
          <div className="between">
            <span>{file.name}</span>
            <button className="round" aria-label="حذف پیوست" onClick={() => attach(undefined)}>
              <X />
            </button>
          </div>
        )}
        {recording && <small role="status">در حال ضبط صدا · حداکثر یک دقیقه</small>}
        <div className="row">
          <button
            className="round"
            disabled={busy}
            aria-label={recording ? 'توقف ضبط' : 'ضبط صدا'}
            onClick={record}
          >
            {recording ? <Square fill="currentColor" /> : <Mic />}
          </button>
          <label className="round paper" aria-label="پیوست فایل">
            <input
              type="file"
              aria-label="پیوست فایل"
              disabled={recording || busy}
              accept="audio/*,video/*,image/png,image/jpeg,image/webp"
              onChange={(e) => {
                if (e.target.files?.[0]) attach(e.target.files[0])
                e.target.value = ''
              }}
            />
            <Paperclip />
          </label>
          <button
            className="primary grow"
            disabled={busy || recording || (!body.trim() && !file)}
            onClick={send}
          >
            <Send />
            ثبت پیام
          </button>
        </div>
      </section>
      {notes.map((n) => (
        <section key={n.id} className="card reply">
          <small>یادداشت درمانگر · {dateText(n.date)}</small>
          {n.body}
        </section>
      ))}
      {!items.length && !notes.length && <p className="center">هنوز پیامی نداری.</p>}
      {items.map((f) => (
        <div key={f.id} className="card stack">
          <small>
            {f.title} · {stamp(f)}
          </small>
          <div className="pre">{f.body}</div>
          {f.media === 'photo' ? (
            <img className="art" src={exerciseArt('buttons')} alt="عکس نمونه" />
          ) : f.media === 'video' ? (
            <small>ویدئوی نمونهٔ تمرین</small>
          ) : (
            f.media && <Attachment id={f.media} />
          )}
          {f.reply ? (
            <div className="reply pre">
              <b>پاسخ {db.profile.name}</b>
              <br />
              {f.reply}
            </div>
          ) : (
            <small>{f.read ? 'دیده شده' : 'در انتظار بررسی'}</small>
          )}
        </div>
      ))}
    </>
  )
}
