import { ArtDefs, Wood, Hand, Halo, Tick, point, ease, windowed } from './art'
function TableDefs() {
  return (
    <defs>
      <linearGradient id="mat" x2=".5" y2="1">
        <stop stopColor="#a5d0ba" />
        <stop offset="1" stopColor="#76b2a4" />
      </linearGradient>
      <pattern id="weave" width="7" height="7" patternUnits="userSpaceOnUse">
        <path d="M0 0H7M0 0V7" fill="none" stroke="#22594c" strokeOpacity=".17" />
        <path d="M0 3H7M3 0V7" stroke="white" opacity=".15" />
      </pattern>
      <pattern id="checked" width="32" height="32" patternUnits="userSpaceOnUse">
        <rect width="32" height="32" fill="#fff0db" />
        <path d="M0 8H32M8 0V32" stroke="#dc734e" strokeWidth="16" opacity=".39" />
      </pattern>
      <linearGradient id="glaze" x2=".65" y2="1">
        <stop stopColor="#ffe5bb" />
        <stop offset=".36" stopColor="#fff8e6" />
        <stop offset="1" stopColor="#fffdfa" />
      </linearGradient>
      <linearGradient id="silver" x2=".77" y2=".75">
        <stop stopColor="#3f6769" />
        <stop offset=".28" stopColor="#78a0a4" />
        <stop offset=".54" stopColor="#f0f9f5" />
        <stop offset=".75" stopColor="#bdd7d9" />
        <stop offset="1" stopColor="#739a9d" />
      </linearGradient>
      <linearGradient id="handle">
        <stop stopColor="#668e94" />
        <stop offset=".34" stopColor="#efffff" />
        <stop offset="1" stopColor="#74a2a5" />
      </linearGradient>
      <linearGradient id="fruit" x2=".6" y2=".9">
        <stop stopColor="#fca876" />
        <stop offset="1" stopColor="#d75637" />
      </linearGradient>
      <g id="plate">
        <circle r="74" cy="5" fill="#bda688" />
        <circle r="74" fill="#fffcf1" stroke="#f9edda" strokeWidth="2" />
        <circle r="68" fill="none" stroke="#cd7149" strokeWidth="2" />
        <circle
          r="62"
          stroke="#e19266"
          strokeWidth="5"
          strokeDasharray="1 12"
          strokeLinecap="round"
          fill="none"
        />
        <circle r="56" fill="url(#glaze)" stroke="#ecd9ba" strokeWidth="1.8" />
        <path
          d="M-44 -22Q-36 -42 -14 -47"
          fill="none"
          stroke="white"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <g transform="scale(.82)">
          <path
            d="M0 -11Q-29 -25 -29 3C-29 21 -15 36 -6 30Q0 27 6 30C16 36 29 19 29 2Q29 -24 0 -11Z"
            fill="url(#fruit)"
          />
          <path
            d="M0 -8Q1 -24 -8 -30"
            stroke="#704e32"
            fill="none"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path d="M0 -18Q0 -37 22 -33Q18 -16 0 -18" fill="#368869" />
          <path
            d="M-21 3Q-22 -7 -14 -8"
            stroke="#ffdda3"
            strokeWidth="5"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      </g>
      <path
        id="spoon-shape"
        d="M-4 -14C-20 -17 -18 -58 0 -60C18 -58 20 -17 4 -14Q2 -8 7 54C8 67 -8 67 -7 54Q-2 -8 -4 -14Z"
      />
      <g id="spoon">
        <use href="#spoon-shape" fill="url(#handle)" stroke="#436a71" strokeWidth="2.1" />
        <path d="M0 -55C12 -54 17 -19 0 -19C-17 -19 -12 -54 0 -55" fill="url(#silver)" />
        <path d="M-1 -9 -3 46" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
      </g>
    </defs>
  )
}
function Mat({ x }: { x: number }) {
  return (
    <g transform={point(x, 60)}>
      <rect width="208" height="213" rx="22" y="5" fill="#754425" opacity=".2" />
      <rect width="208" height="213" rx="22" fill="url(#mat)" />
      <rect width="208" height="213" rx="22" fill="url(#weave)" />
      <rect
        x="7"
        y="7"
        width="194"
        height="199"
        rx="16"
        fill="none"
        stroke="#f1f7d9"
        strokeWidth="1.8"
        strokeDasharray="6 4"
      />
    </g>
  )
}
function Place({
  x,
  y,
  lift = 0,
  spoon = false,
  angle = 0,
}: {
  x: number
  y: number
  lift?: number
  spoon?: boolean
  angle?: number
}) {
  return (
    <g transform={point(x, y, 1 + 0.04 * lift, angle)}>
      <g transform={point(3 + lift * 6, 6 + lift * 8)} fill="#224e44" opacity=".22">
        {spoon ? <use href="#spoon-shape" /> : <circle r="75" />}
      </g>
      <use href={spoon ? '#spoon' : '#plate'} />
    </g>
  )
}
export default function Table({ t }: { t: number }) {
  const p = ease(t, 1.07, 1.71),
    q = ease(t, 2.08, 2.7)
  const plateLift = windowed(t, 1, 1.17, 1.58, 1.75),
    spoonLift = windowed(t, 2, 2.17, 2.57, 2.75)
  const px = 337 - 55 * (1 - p) + 9 * Math.sin(Math.PI * p),
    py = 166 + 266 * (1 - p)
  const sx = 430 - 63 * (1 - q),
    sy = 166 + 261 * (1 - q)
  const release = ease(t, 1.72, 1.98),
    releaseS = ease(t, 2.71, 2.99)
  const focus = windowed(t, 0.05, 0.32, 0.78, 1.05)
  const camera = 1 + 0.1 * focus
  return (
    <svg viewBox="0 0 480 336" aria-hidden="true">
      <ArtDefs />
      <TableDefs />
      <g transform={'translate(' + -5 * focus + ' ' + -23 * focus + ') scale(' + camera + ')'}>
        <Wood />
        <rect
          x="-54"
          y="260"
          width="216"
          height="188"
          rx="8"
          fill="url(#checked)"
          transform="rotate(21 0 260)"
        />
        <g transform="translate(472 2) rotate(4)">
          <path d="M10 -7Q-41 -8 -100 49" fill="none" stroke="#546639" strokeWidth="3" />
          {[-12, -39, -69, -91].map((x, i) => (
            <g key={i} transform={point(x, [0, 6, 22, 41][i], 1, -i * 10)}>
              <path d="M0 0Q-45 -28 -56 -1Q-18 17 0 0" fill={i % 2 ? '#568964' : '#75964a'} />
              <path d="M0 0Q-5 36 -43 37Q-38 2 0 0" fill={i % 2 ? '#387760' : '#649150'} />
              <path d="M0 0 -31 26M0 0 -44 -2" stroke="#d0e6a4" opacity=".5" strokeWidth="1.6" />
            </g>
          ))}
        </g>
        <Mat x={16} />
        <Mat x={252} />
        <Place x={101} y={166} />
        <Place x={194} y={166} spoon />
        <g opacity={focus}>
          <rect
            x="12"
            y="56"
            width="216"
            height="221"
            rx="26"
            stroke="white"
            strokeWidth="5"
            fill="none"
          />
        </g>
        <g opacity={1 - p}>
          <circle
            cx="337"
            cy="166"
            r="74"
            stroke="#f5fff0"
            fill="#ecf8e8"
            fillOpacity=".22"
            strokeDasharray="8 6"
            strokeWidth="3"
          />
        </g>
        <g opacity={1 - q} transform={point(430, 166)}>
          <use
            href="#spoon-shape"
            fill="#eef8e6"
            fillOpacity=".35"
            stroke="#faffea"
            strokeDasharray="6 4"
            strokeWidth="2.4"
          />
        </g>
        <Halo
          x={101}
          y={166}
          r={81}
          opacity={windowed(t, 0.15, 0.28, 0.44, 0.56) + windowed(t, 0.99, 1.12, 1.54, 1.68)}
          t={t}
        />
        <g opacity={windowed(t, 0.5, 0.62, 0.83, 0.95) + windowed(t, 1.97, 2.12, 2.51, 2.63)}>
          <rect
            x="173"
            y="92"
            width="42"
            height="150"
            rx="21"
            stroke="#fffdf6"
            strokeWidth="5"
            fill="none"
          />
          <rect
            x="173"
            y="92"
            width="42"
            height="150"
            rx="21"
            stroke="#138063"
            strokeWidth="3"
            strokeDasharray="7 6"
            strokeDashoffset={-t * 42}
            fill="none"
          />
        </g>
        {t > 1 && <Place x={px} y={py} lift={plateLift} angle={-15 * (1 - p)} />}
        {t > 1 && t < 1.99 && (
          <Hand
            x={px - 1 - 176 * release}
            y={py + 70 + 90 * release}
            side={-1}
            size={0.61}
            turn={-6}
            grip={1 - release}
          />
        )}
        {t > 2 && <Place x={sx} y={sy} lift={spoonLift} angle={-24 * (1 - q)} spoon />}
        {t > 2 && t < 3 && (
          <Hand
            x={sx + 4 + 140 * releaseS}
            y={sy + 23 + 84 * releaseS}
            size={0.54}
            turn={13}
            grip={1 - releaseS}
          />
        )}
        <rect width="480" height="336" fill="url(#light)" pointerEvents="none" />
        <Tick x={122} y={274} amount={ease(t, 3.12, 3.37)} />
        <Tick x={356} y={274} amount={ease(t, 3.48, 3.73)} />
      </g>
    </svg>
  )
}
