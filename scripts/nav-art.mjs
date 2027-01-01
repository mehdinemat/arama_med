// Export only the transparent materials and strokes. RN draws type, blur, motion and input live.
import { chromium } from 'playwright'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
const root = new URL('../packages/ui/', import.meta.url)
const out = new URL('nav-art/', root)
await mkdir(out, { recursive: true })
const icons = JSON.parse(await readFile(new URL('nav-icons.json', root)))
const css = await readFile(new URL('GlassNav.css', root), 'utf8')
const browser = await chromium.launch({ executablePath: process.env.PW_EXECUTABLE_PATH })
try {
  const page = await browser.newPage({ viewport: { width: 520, height: 600 }, deviceScaleFactor: 3 })
  await page.setContent(`<style>${css}
 body{margin:0}
 .arama-dock,.arama-lens{position:absolute;inset:0;backdrop-filter:none}
 .arama-dock:after{background:none}
 .arama-lens{transition:none}
 .dragging{display:contents}
 .dragging:before,.dragging:after{display:none}
 </style><div id="art"></div>`)
  const save = async (name, width, height, markup) => {
    await page.locator('#art').evaluate((el, html) => (el.innerHTML = html), markup)
    await page.screenshot({
      path: new URL(name + '.png', out).pathname,
      clip: { x: 0, y: 0, width, height },
      omitBackground: true,
    })
  }
  await save(
    'glass',
    440,
    150,
    '<div class="arama-dock" style="inset:40px auto auto 40px;width:360px;height:70px"></div>',
  )
  for (const n of [4, 5]) {
    const w = Math.round(346 / n)
    for (const drag of [false, true]) {
      await save(
        (drag ? 'drag' : 'lens') + n,
        w + 72,
        128,
        `<div class="${drag ? 'arama-dock dragging' : ''}"><div class="arama-lens" style="inset:36px auto auto 36px;width:${w}px;height:56px"></div></div>`,
      )
    }
  }
  await save(
    'shine',
    144,
    70,
    '<div style="width:144px;height:70px;background:radial-gradient(ellipse 50% 65% at 50% 0%,#fff9,transparent)"></div>',
  )
  await save(
    'glint',
    180,
    56,
    '<div style="width:180px;height:56px;background:linear-gradient(112deg,transparent 15%,#ffffff75 45%,transparent 65%)"></div>',
  )
  await save('shade', 2, 85, '<div class="arama-nav-shade" style="inset:0;width:2px"></div>')
  for (const [key, path] of Object.entries(icons)) {
    for (const active of [false, true]) {
      await save(
        key + (active ? '-active' : ''),
        26,
        26,
        `<svg viewBox="0 0 24 24" width="26" height="26"><path d="${path}" stroke="white" stroke-linejoin="round" stroke-linecap="round" fill="${active ? '#ffffff24' : 'none'}" stroke-width="${active ? 2.1 : 1.85}"/></svg>`,
      )
    }
  }
  await writeFile(
    new URL('icons.js', out),
    'export default {\n' +
      Object.keys(icons)
        .map((k) => '  ' + k + ": [require('./" + k + ".png'), require('./" + k + "-active.png')],")
        .join('\n') +
      '\n}\n',
  )
} finally {
  await browser.close()
}
