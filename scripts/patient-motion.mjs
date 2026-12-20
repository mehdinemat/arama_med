// Build only the shared interactive exercise player, with zero remote requests.
import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../', import.meta.url))
const out = root + 'apps/patient-mobile/android/app/build/generated/arama/assets/'
mkdirSync(out, { recursive: true })
const result = await build({
  absWorkingDir: root,
  bundle: true,
  minify: true,
  write: false,
  outfile: 'motion.js',
  jsx: 'automatic',
  target: 'chrome80',
  loader: { '.mp3': 'dataurl', '.woff2': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
  stdin: {
    resolveDir: root,
    loader: 'tsx',
    contents:
      "import {createRoot} from 'react-dom/client';" +
      "import '@fontsource-variable/vazirmatn';" +
      "import {Player} from './packages/animations/Player';" +
      "const root=document.getElementById('player');" +
      'const report=()=>Arama.height(Math.ceil(root.getBoundingClientRect().height));' +
      'new ResizeObserver(report).observe(root);' +
      "document.addEventListener('playing',()=>Arama.started(),true);" +
      'createRoot(root).render(<Player id={root.dataset.exercise}/>);',
  },
})
const asset = (ext) => result.outputFiles.find((file) => file.path.endsWith(ext)).text
const html =
  '<!doctype html><html lang="fa" dir="rtl"><head>' +
  '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src data:; font-src data:\">" +
  '<style>*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}' +
  'body{margin:0;overflow:hidden;--teal:#096a5c;--mint:#e0f2e9;color:#152f2c;font:__SIZE__px/1.7 "Vazirmatn Variable",sans-serif}' +
  'button{display:flex;align-items:center;justify-content:center;gap:8px;background:none;color:inherit;font:inherit;font-weight:650;border:none;padding:0;touch-action:manipulation}button:active{transform:scale(.98)}svg{flex:none}' +
  asset('.css').replaceAll('365px', '285px') +
  '</style></head><body><div id="player" data-exercise="__CLIP__"></div><script>' +
  asset('.js').replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
writeFileSync(out + 'motion.html', html)
for (const id of Object.keys(JSON.parse(readFileSync(root + 'apps/patient/src/voice.json')))) {
  if (!readFileSync(root + 'apps/patient/src/assets/voice/' + id + '.mp3').length)
    throw Error('Missing guide: ' + id)
}
