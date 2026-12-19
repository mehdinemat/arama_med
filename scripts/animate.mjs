// Render the same SVG components at deterministic frame times, with Persian captions.
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFile, mkdir } from 'node:fs/promises'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { chromium } from 'playwright'

const source = 'packages/animations/'
const out = process.env.MOVIE_DIR || 'apps/patient/dist'
await mkdir(out, { recursive: true })
const steps = JSON.parse(await readFile(source + 'steps.json'))
const durations = JSON.parse(await readFile(source + 'timing.json'))
const family = (
  await readFile('node_modules/@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2')
).toString('base64')
const mark = (await readFile('packages/theme/assets/mark.svg')).toString('base64')
const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE_PATH })
const page = await browser.newPage()
await page.setContent('<canvas width="960" height="960"></canvas>')
await page.evaluate(
  async ({ family, mark }) => {
    const font = new FontFace('Vazir', 'url(data:font/woff2;base64,' + family + ')', {
      weight: '100 900',
    })
    document.fonts.add(await font.load())
    const icon = new Image()
    icon.src = 'data:image/svg+xml;base64,' + mark
    await icon.decode()
    const canvas = document.querySelector('canvas'),
      c = canvas.getContext('2d')
    window.frame = async ({ svg, title, caption, step, n, frac }) => {
      const image = new Image()
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
      await image.decode()
      c.fillStyle = '#f8faf5'
      c.fillRect(0, 0, 960, 960)
      c.drawImage(icon, 36, 23, 60, 60)
      c.direction = 'rtl'
      c.fillStyle = '#126457'
      c.font = '800 35px Vazir'
      c.textAlign = 'left'
      c.fillText('آراما', 105, 67)
      c.font = '780 42px Vazir'
      c.textAlign = 'right'
      c.fillStyle = '#193d39'
      c.fillText(title, 916, 68)
      c.save()
      c.beginPath()
      c.roundRect(30, 104, 900, 630, 36)
      c.clip()
      c.drawImage(image, 30, 104, 900, 630)
      c.restore()
      const unit = 888 / n
      for (let i = 0; i < n; i++) {
        const x = 924 - i * unit
        c.fillStyle = '#d7e5dc'
        c.beginPath()
        c.roundRect(x - unit + 9, 761, unit - 9, 10, 5)
        c.fill()
        const f = i < step ? 1 : i === step ? frac : 0
        if (f > 0) {
          c.fillStyle = '#248571'
          c.beginPath()
          c.roundRect(x - (unit - 9) * f, 761, (unit - 9) * f, 10, 5)
          c.fill()
        }
      }
      c.fillStyle = '#dff0e5'
      c.beginPath()
      c.arc(879, 852, 42, 0, 2 * Math.PI)
      c.fill()
      c.fillStyle = '#166654'
      c.font = '750 40px Vazir'
      c.textAlign = 'center'
      c.fillText('۱۲۳۴۵'[step], 879, 867)
      c.font = '650 38px Vazir'
      c.fillStyle = '#183f38'
      c.textAlign = 'right'
      const lines = ['']
      for (const word of caption.split(' ')) {
        const line = (lines.at(-1) + ' ' + word).trim()
        if (c.measureText(line).width > 760) lines.push(word)
        else lines[lines.length - 1] = line
      }
      lines.forEach((v, i) => c.fillText(v, 808, 867 + 57 * (i - (lines.length - 1) / 2)))
      return canvas.toDataURL('image/jpeg', 0.96).split(',')[1]
    }
  },
  { family, mark },
)
try {
  for (const id of ['buttons', 'table']) {
    const result = await build({
      entryPoints: [source + (id === 'buttons' ? 'Buttons' : 'Table') + '.tsx'],
      format: 'esm',
      write: false,
      bundle: true,
      jsx: 'automatic',
      define: { 'process.env.NODE_ENV': '"production"' },
    })
    const { default: Scene } = await import(
      'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
    )
    const fps = 24,
      title = id === 'buttons' ? 'بستن دکمه‌ها' : 'چیدن میز'
    const encoder = spawn(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-vcodec',
        'mjpeg',
        '-i',
        '-',
        '-i',
        source + id + '.mp3',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        '-c:v',
        'libx264',
        '-threads',
        '2',
        '-crf',
        '17',
        '-preset',
        'veryfast',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        out + '/' + id + '.mp4',
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    )
    const done = once(encoder, 'exit')
    for (const [step, d] of durations[id].entries()) {
      console.log(id, step)
      for (let i = 0; i < d * fps; i++) {
        const frac = i / (d * fps)
        const svg = renderToStaticMarkup(createElement(Scene, { t: step + frac })).replace(
          '<svg ',
          '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="672" ',
        )
        const frame = await page.evaluate((params) => window.frame(params), {
          svg,
          title,
          step,
          caption: steps[id][step],
          n: steps[id].length,
          frac,
        })
        if (!encoder.stdin.write(Buffer.from(frame, 'base64'))) await once(encoder.stdin, 'drain')
      }
    }
    encoder.stdin.end()
    if ((await done)[0] !== 0) throw Error('Video encoding failed')
  }
} finally {
  await browser.close()
}
