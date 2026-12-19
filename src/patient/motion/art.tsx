export const clamp = (t: number) => Math.min(1, Math.max(0, t))
export function ease(t: number, a: number, b: number) {
  const f = clamp((t - a) / (b - a))
  return f * f * (3 - 2 * f)
}
export const windowed = (t: number, a: number, b: number, c: number, d: number) =>
  ease(t, a, b) - ease(t, c, d)
export const point = (x: number, y: number, s = 1, r = 0) =>
  'translate(' + x + ' ' + y + ') rotate(' + r + ') scale(' + s + ')'
export function ArtDefs() {
  return (
    <defs>
      <linearGradient id="wood" x2=".7" y2="1">
        <stop stopColor="#fce8c6" />
        <stop offset="1" stopColor="#eebf8e" />
      </linearGradient>
      <pattern id="grain" width="480" height="84" patternUnits="userSpaceOnUse">
        <path
          d="M0 4H480M0 35Q60 48 168 32T368 29T540 34M-10 28Q26 36 60 33M0 67C160 42 240 85 480 56M240 61Q288 67 320 60"
          stroke="#ad7446"
          strokeOpacity=".15"
          strokeWidth="1.6"
          fill="none"
        />
        <path
          d="M0 6H480M0 70Q100 56 182 65T480 62"
          stroke="#fff8d8"
          strokeOpacity=".45"
          strokeWidth="2"
          fill="none"
        />
      </pattern>
      <linearGradient id="skin" x1=".2" y1="0" x2=".55" y2="1">
        <stop stopColor="#ffd1a1" />
        <stop offset=".6" stopColor="#efac7e" />
        <stop offset="1" stopColor="#d7865f" />
      </linearGradient>
      <linearGradient id="thumb" x2="1" y2=".5">
        <stop stopColor="#ffd5ac" />
        <stop offset=".74" stopColor="#efa474" />
        <stop offset="1" stopColor="#e7996c" />
      </linearGradient>
      <linearGradient id="cuff" x1="0" y1=".6" x2=".7" y2=".2">
        <stop stopColor="#17645c" />
        <stop offset=".55" stopColor="#3f9684" />
        <stop offset="1" stopColor="#62ad92" />
      </linearGradient>
      <linearGradient id="light" x1="0" y1="0" x2="1" y2=".4">
        <stop stopColor="#fff6cd" stopOpacity=".35" />
        <stop offset=".55" stopColor="#fff6cd" stopOpacity="0" />
      </linearGradient>
    </defs>
  )
}
export function Wood() {
  return (
    <>
      <rect width="480" height="336" fill="url(#wood)" />
      <rect width="480" height="336" fill="url(#grain)" />
      <path d="M-130 336 100 0H160L-70 336ZM-39 336 191 0H306L76 336Z" fill="#fff9e9" opacity=".18" />
    </>
  )
}
export function Hand({
  x,
  y,
  side = 1,
  size = 1,
  turn = 0,
  grip = 1,
}: {
  x: number
  y: number
  side?: number
  size?: number
  turn?: number
  grip?: number
}) {
  const open = 1 - grip
  return (
    <g
      transform={
        'translate(' + x + ' ' + y + ') scale(' + side * size + ' ' + size + ') rotate(' + turn + ')'
      }
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path
        d="M-2 -19Q-17 -43 21 -54Q87 -86 137 -35L199 28L260 86L165 191L105 135Q45 125 1 49Q-16 19 10 11L49 11L69 -18Z"
        fill="#60331f"
        opacity=".13"
        transform="translate(1 10)"
      />
      <path
        d="M73 56Q63 33 74 -5L97 -46Q121 -49 146 -27Q176 -19 182 3Q204 11 210 43L229 74L288 132L191 221L133 136Q90 123 69 94Z"
        fill="url(#skin)"
        stroke="#bd7356"
        strokeWidth="2"
      />
      <path d="M66 49Q46 46 44 30L51 -8L111 -37L133 -13Q99 16 104 46Z" fill="#ba6e4e" />
      <g transform={'rotate(' + open * 16 + ' 121 4)'}>
        <path
          d="M134 82Q93 68 88 27L83 -2Q73 -25 51 -22L15 -11Q-6 -5 -11 -22Q-16 -39 7 -47L55 -64Q78 -72 98 -57L135 -28Q152 -18 154 4"
          fill="url(#skin)"
          stroke="#bf7353"
          strokeWidth="2"
        />
        <path
          d="M-4 -31Q-2 -40 10 -42L21 -44Q26 -41 27 -30Q17 -21 3 -23Z"
          fill="#ffe2c9"
          stroke="#df9473"
          strokeWidth="1.4"
        />
        <path
          d="M46 -54Q52 -52 54 -43M51 -57Q59 -54 60 -47M90 -46L101 -39"
          fill="none"
          stroke="#ce855e"
          strokeWidth="2.4"
        />
      </g>
      <path
        d="M155 51Q151 11 132 -7L110 -28Q96 -41 84 -29Q74 -18 88 -1L103 21M186 53Q179 16 157 -3L140 -15Q125 -19 122 -4Q120 3 133 16L147 32M202 68Q204 34 181 19Q165 6 156 18Q151 26 170 45"
        fill="url(#skin)"
        stroke="#c77e5c"
        strokeWidth="2.4"
      />
      <path d="M117 109Q112 71 79 63L35 43L29 13L61 13Q93 32 116 53" fill="#a4573a" opacity=".22" />
      <g transform={'rotate(' + -open * 19 + ' 127 85)'}>
        <path
          d="M159 120Q129 133 96 117Q70 106 57 83L31 55Q8 46 -3 36Q-18 22 -8 9Q0 -3 17 2L56 15Q72 20 92 43Q119 53 131 70"
          fill="url(#thumb)"
          stroke="#bd7251"
          strokeWidth="2.2"
        />
        <path
          d="M-3 16Q0 6 11 9L27 15Q32 24 23 32Q9 31 -1 23Z"
          fill="#ffe3ce"
          stroke="#d98a68"
          strokeWidth="1.6"
        />
        <path d="M44 26Q48 34 38 42M49 29Q52 36 46 41" stroke="#d18a61" strokeWidth="2.4" fill="none" />
      </g>
      <g transform="translate(187 107) rotate(-45)">
        <rect x="-69" width="138" height="370" y="-3" rx="18" fill="url(#cuff)" />
        <rect
          x="-72"
          width="144"
          height="36"
          y="-5"
          rx="11"
          fill="url(#cuff)"
          stroke="#286e60"
          strokeWidth="2"
        />
        {Array.from({ length: 17 }, (_, i) => (
          <path
            key={i}
            d={'M' + (i * 8 - 64) + ' 0v24'}
            stroke="#e4f5d2"
            strokeWidth="2"
            opacity=".3"
          />
        ))}
      </g>
    </g>
  )
}
export function Tick({ x, y, amount }: { x: number; y: number; amount: number }) {
  if (amount < 0.001) return null
  return (
    <g transform={point(x, y, amount + 0.13 * Math.sin(Math.PI * amount))}>
      <circle r="19" cy="3" fill="#245840" opacity=".18" />
      <circle r="19" fill="#15775d" stroke="#fffcf2" strokeWidth="3" />
      <path
        d="M-8 0 -2 6 9 -6"
        fill="none"
        stroke="white"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  )
}
export function Halo({
  x,
  y,
  r,
  t,
  opacity,
}: {
  x: number
  y: number
  r: number
  t: number
  opacity: number
}) {
  if (opacity <= 0) return null
  return (
    <g opacity={opacity} transform={point(x, y, 1 + 0.026 * Math.sin(t * 13))}>
      <circle r={r} stroke="#fffef3" fill="none" strokeWidth="7" />
      <circle
        r={r}
        stroke="#148266"
        fill="none"
        strokeWidth="3.5"
        strokeDasharray="10 7"
        strokeLinecap="round"
        strokeDashoffset={-t * 35}
      />
    </g>
  )
}
