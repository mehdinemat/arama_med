import { useEffect, useState } from 'react'
import { loadMedia } from '@arama/services/plans'

export function Attachment({ id }: { id: string }) {
  const [asset, set] = useState<{ url: string; mime: string }>()
  useEffect(() => {
    let live = true,
      url = ''
    set(undefined)
    loadMedia(id).then((blob) => {
      if (!live) return
      if (blob) url = URL.createObjectURL(blob)
      set({ url, mime: blob?.type || '' })
    })
    return () => {
      live = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [id])
  const style = { maxWidth: '100%', width: '100%', maxHeight: 320, borderRadius: 16 }
  if (!asset) return <small>در حال دریافت پیوست…</small>
  if (!asset.url) return <small>این پیوست روی دستگاه در دسترس نیست.</small>
  if (asset.mime.startsWith('audio/')) return <audio controls src={asset.url} style={style} />
  if (asset.mime.startsWith('video/'))
    return <video controls playsInline src={asset.url} style={style} />
  return <img alt="تصویر پیوست" style={{ ...style, objectFit: 'contain' }} src={asset.url} />
}
