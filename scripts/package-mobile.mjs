import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'

const app = process.argv[2]
if (!['patient', 'therapist'].includes(app)) throw Error('Specify patient or therapist')
const patient = app === 'patient'
const dist = new URL('../apps/' + app + '/dist/', import.meta.url)
if (patient) {
  const path = new URL('manifest.webmanifest', dist)
  const json = JSON.parse(await readFile(path, 'utf8'))
  await writeFile(
    path,
    JSON.stringify({
      ...json,
      name: 'آراما | همراه تمرین من',
      short_name: 'تمرین من',
      description: 'برنامه و گزارش تمرین‌های کاردرمانی من',
    }),
  )
}
const index = new URL('index.html', dist)
const source = await readFile(index, 'utf8')
const assets = [
  './',
  './index.html',
  './manifest.webmanifest',
  './mark.svg',
  './icon-192.png',
  './icon-512.png',
]
const hash = createHash('sha256').update(source)
for (const asset of assets.slice(2)) hash.update(await readFile(new URL(asset, dist)))
const buildId = hash.digest('hex').slice(0, 16)

// The portable file keeps all application assets inline and does not require a server.
await writeFile(new URL(patient ? 'Arama-Patient.html' : 'Arama.html', dist), source)
const metadata = [
  '<link rel="manifest" href="./manifest.webmanifest">',
  '<link rel="icon" href="./mark.svg">',
  '<link rel="apple-touch-icon" href="./icon-192.png">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-title" content="آراما">',
].join('\n')
const register = [
  '<script>',
  'if ("serviceWorker" in navigator && isSecureContext) {',
  '  window.addEventListener("load", () => {',
  '    navigator.serviceWorker.register("./sw.js").catch(console.warn);',
  '  });',
  '}',
  '</script>',
].join('\n')
await writeFile(
  index,
  source.replace('</head>', metadata + '\n</head>').replace('</body>', register + '\n</body>'),
)

// Cache only public app resources under this app's scope. Keep records and uploads out of the cache.
const worker = [
  'const assets = ' + JSON.stringify(assets) + ';',
  'const prefix = "arama-' +
    (patient ? 'patient' : 'therapist') +
    ':" + self.registration.scope + ":";',
  'const cacheName = prefix + ' + JSON.stringify(buildId) + ';',
  'self.addEventListener("install", event => {',
  '  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));',
  '});',
  'self.addEventListener("activate", event => {',
  '  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)))).then(() => self.clients.claim()));',
  '});',
  'self.addEventListener("fetch", event => {',
  '  if (event.request.method !== "GET") return;',
  '  const known = assets.find(asset => new URL(asset, self.registration.scope).href === event.request.url.split("#")[0]);',
  '  if (!known) return;',
  '  event.respondWith(fetch(event.request).catch(async () => (await caches.open(cacheName)).match(known)));',
  '});',
].join('\n')
await writeFile(new URL('sw.js', dist), worker)
