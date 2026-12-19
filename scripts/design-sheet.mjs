import { readFileSync, writeFileSync } from 'node:fs'
const tokens = JSON.parse(readFileSync('packages/theme/design-tokens.json', 'utf8')),
  c = tokens.color
const rect = (x, y, w, h, r, fill, stroke = 'none') =>
  '<rect x="' +
  x +
  '" y="' +
  y +
  '" width="' +
  w +
  '" height="' +
  h +
  '" rx="' +
  r +
  '" fill="' +
  fill +
  '" stroke="' +
  stroke +
  '"/>'
const label = (v, x, y, s = 15, w = 600, color = c.ink, anchor = 'middle') =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" fill="' +
  color +
  '" font-size="' +
  s +
  '" font-weight="' +
  w +
  '" text-anchor="' +
  anchor +
  '">' +
  v +
  '</text>'
function vector(name, x, y, width = 24, color = c.ink) {
  const isBrand = name === 'brand'
  const body = readFileSync(
    isBrand ? 'packages/theme/assets/brand.svg' : 'design/icons/' + name + '.svg',
    'utf8',
  )
    .replace(/^<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .replaceAll(c.ink, color)
  return (
    '<g transform="translate(' +
    x +
    ' ' +
    y +
    ') scale(' +
    width / (isBrand ? 192 : 24) +
    ')">' +
    body +
    '</g>'
  )
}
const part = (name, body) => '<g id="' + name + '">' + body + '</g>'
const svg = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="864" height="974" viewBox="0 0 864 974" font-family="Vazirmatn, Vazirmatn Variable, sans-serif">',
  rect(0, 0, 864, 974, 0, c.bg),
]
svg.push(vector('brand', 680, 24, 144), label('راهنمای اجزای رابط کاربری', 173, 62, 20, 750))
const colors = ['ink', 'muted', 'teal', 'mint', 'blue', 'purple', 'amber', 'red']
svg.push(
  part(
    'Palette',
    colors
      .map((n, i) => rect(40 + 99 * i, 116, 91, 62, 14, c[n]) + label(c[n], 85 + 99 * i, 201, 13, 500))
      .join(''),
  ),
)
const btn = (name, x, y, w, text, fill, color) =>
  part(
    name,
    rect(x, y, w, tokens.targets.primary, tokens.radii.control, fill) +
      label(text, x + w / 2, y + 31, 15, 650, color),
  )
svg.push(
  part(
    'Actions',
    rect(434, 236, 390, 310, tokens.radii.radius, c.surface, c.line) +
      label('دکمه‌ها و وضعیت‌ها', 712, 280, 18, 750) +
      btn('Primary', 454, 308, 350, 'اختصاص برنامه', c.teal, c.surface) +
      btn('Secondary', 634, 374, 170, 'ذخیرهٔ پیش‌نویس', c.mint, c.teal) +
      btn('Danger', 454, 374, 166, 'حذف یادآوری', c.red, c.surface) +
      ['success', 'info', 'warning', 'danger', 'personal', 'inactive']
        .map((n, i) => {
          const [fg, bg] = tokens.semantic[n],
            x = 454 + (i % 3) * 120,
            y = 452 + Math.floor(i / 3) * 40
          return part(
            n,
            rect(x, y, 110, 30, 15, c[bg] || bg) +
              label(
                ['تأیید شده', 'زمان‌بندی شده', 'عدم حضور', 'لغو شده', 'در حال برگزاری', 'انجام شده'][i],
                x + 55,
                y + 20,
                tokens.font.scale.label,
                600,
                c[fg],
              ),
          )
        })
        .join(''),
  ),
)
svg.push(
  part(
    'Fields',
    rect(40, 236, 378, 310, tokens.radii.radius, c.surface, c.line) +
      label('ورود اطلاعات', 337, 280, 18, 750) +
      label('نام مراجع', 358, 317, 14) +
      rect(60, 327, 338, tokens.targets.primary, tokens.radii.control, c.surface, c.controlLine) +
      label('آراد محمدی', 335, 358, 16, 450) +
      label('شمارهٔ همراه', 349, 416, 14) +
      rect(60, 426, 338, tokens.targets.primary, tokens.radii.control, c.surface, c.red) +
      label('۰۹۰۰۰۰۰۰', 115, 457, 16, 450) +
      label('شمارهٔ همراه را با ۱۱ رقم وارد کنید.', 304, 503, 13, 450, c.red),
  ),
)
svg.push(
  part(
    'WeeklyPlan',
    rect(434, 562, 390, 248, tokens.radii.radius, c.surface, c.line) +
      label('برنامهٔ هفتگی', 733, 607, 18, 750) +
      ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']
        .map((name, i) => {
          const on = [0, 2, 4].includes(i),
            x = 758 - i * 50
          return part(
            'day-' + i,
            rect(x, 636, 46, 54, 15, on ? c.teal : c.surface, c.line) +
              label(name, x + 23, 668, 15, 600, on ? c.surface : c.muted),
          )
        })
        .join('') +
      rect(454, 722, 350, 55, 14, c.haze) +
      rect(630, 726, 170, 47, 11, c.surface) +
      label('هفتگی', 715, 756, 14, 650, c.teal) +
      label('هر روز', 542, 756, 14, 550, c.muted),
  ),
)
svg.push(
  part(
    'Rows',
    rect(40, 562, 378, 248, tokens.radii.radius, c.surface, c.line) +
      label('پیگیری‌ها', 345, 607, 18, 750) +
      ['MessageSquareText', 'ClipboardClock']
        .map((n, i) => {
          const y = 642 + i * 78
          return part(
            n,
            rect(350, y, 42, 42, 14, i ? '#fff0d8' : '#e6f0fb') +
              vector(n, 360, y + 10, 22, i ? c.amber : c.blue) +
              label(i ? 'تمدید برنامهٔ درمانی' : 'بازخورد و پیام جدید', 267, y + 16) +
              label(i ? 'آراد محمدی' : 'نازنین احمدی', 289, y + 40, 13, 450, c.muted) +
              vector('ChevronLeft', 62, y + 12, 18, c.muted),
          )
        })
        .join(''),
  ),
)
svg.push(
  part(
    'Navigation',
    rect(434, 832, 390, 100, tokens.radii.radius, c.surface, c.line) +
      ['Ellipsis', 'UsersRound', 'Plus', 'CalendarDays', 'House']
        .map((name, i) => {
          const x = 479 + 75 * i
          if (i === 2)
            return rect(x - 27, 852, 54, 54, 19, c.teal) + vector(name, x - 15, 864, 30, c.surface)
          const fg = i === 4 ? c.teal : c.muted
          return (
            vector(name, x - 12, 855, 24, fg) +
            label(
              ['بیشتر', 'مراجعان', '', 'جلسات', 'خانه'][i],
              x,
              902,
              tokens.font.scale.label,
              600,
              fg,
            )
          )
        })
        .join(''),
  ),
)
svg.push(
  part(
    'Type',
    label('جلسه بعدی', 332, 862, 23, 780) +
      label('برنامه امروز', 342, 897, 18, 750) +
      label('میزان انجام تمرین‌های خانگی در هفتهٔ اخیر', 261, 928, 14, 400, c.muted),
  ),
  '</svg>',
)
writeFileSync('design/components.svg', svg.join('\n'))
