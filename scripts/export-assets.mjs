import { readFileSync, readdirSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as Lucide from 'lucide-react'
const paths = ['design/icons', 'design/licenses', 'design/fonts']
paths.forEach((p) => mkdirSync(p, { recursive: true }))
const ink = JSON.parse(readFileSync('design-tokens.json', 'utf8')).color.ink
const used = new Set()
for (const path of readdirSync('src', { recursive: true }).filter((file) => file.endsWith('.tsx'))) {
  const source = readFileSync('src/' + path, 'utf8')
  for (const [, names] of source.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]/g)) {
    for (const name of names.split(',')) {
      const key = name.trim().split(/\s/)[0]
      if (key && Lucide[key]) used.add(key)
    }
  }
}
for (const name of used) {
  const svg = renderToStaticMarkup(
    createElement(Lucide[name], { size: 24, color: ink, strokeWidth: 1.8 }),
  )
  writeFileSync('design/icons/' + name + '.svg', svg + '\n')
}
for (const name of [
  'react',
  'react-dom',
  'scheduler',
  'jalaali-js',
  'lucide-react',
  '@fontsource-variable/vazirmatn',
]) {
  copyFileSync('node_modules/' + name + '/LICENSE', 'design/licenses/' + name.split('/').pop() + '.txt')
}
const fontRoot = 'node_modules/@fontsource-variable/vazirmatn/files/'
for (const file of readdirSync(fontRoot)) copyFileSync(fontRoot + file, 'design/fonts/' + file)
console.log(used.size + ' icons, fonts and licenses exported')
