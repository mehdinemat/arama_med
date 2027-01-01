// Bundle the exported React Native Web app and all of its local resources into one HTML file.
const fs = require('node:fs');
const path = require('node:path');
const dist = path.resolve(__dirname, '../dist');
const index = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const script = /<script src="([^"]+)" defer><\/script>/;
const match = index.match(script);
if (!match) throw new Error('Expo export did not include a single app script');
const mime = { '.ttf': 'font/ttf', '.jpg': 'image/jpeg', '.png': 'image/png' };
let js = fs.readFileSync(path.join(dist, match[1]), 'utf8');
for (const name of fs.readdirSync(path.join(dist, 'assets'), { recursive: true })) {
  const source = '/assets/' + name.replaceAll('\\', '/');
  const file = path.join(dist, source);
  if (!fs.statSync(file).isFile()) continue;
  if (/^[0-9a-f]{32}$/.test(name)) continue; // Also support combined native and web exports.
  const type = mime[path.extname(source)];
  if (!type || !js.includes(source)) throw new Error('Cannot inline ' + name);
  js = js.replaceAll(source, 'data:' + type + ';base64,' + fs.readFileSync(file).toString('base64'));
}
const shell =
  '<style>body{margin:0;background:#e2efeb}@media(min-width:781px){body{display:grid;place-items:center;background:radial-gradient(ellipse at 38% 38%, #fff 0%, #f2f9f7 40%, #e1efed 100%)}#root{width:412px;height:min(calc(100dvh - 42px),892px);border:8px solid #183337;border-radius:42px;overflow:hidden;box-shadow:0 0 0 2px #718487,0 28px 80px -24px #143f4055}}</style>';
const html = index
  .replace(/<link rel="preload" href="[^"]+\.css" as="style">/g, '')
  .replace(/<link rel="stylesheet" href="([^"]+\.css)">/g, (_, css) =>
    '<style>' + fs.readFileSync(path.join(dist, css), 'utf8') + '</style>')
  .replace('shrink-to-fit=no', 'shrink-to-fit=no, viewport-fit=cover')
  .replace('lang="en"', 'lang="fa"')
  .replace('</head>', shell + '</head>')
  .replace(script, () => '<script>' + js.replaceAll('</script', '<\\/script') + '</script>');
fs.writeFileSync(path.join(dist, 'Arama-Preview.html'), html);
