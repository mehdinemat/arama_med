import { ArtDefs, Wood, Hand, Halo, Tick, ease, windowed, point } from './art'
function ClothDefs() {
  return (
    <defs>
      <linearGradient id="fabric" x1=".06" y1=".1" x2="1" y2=".6">
        <stop stopColor="#b1d3e5" />
        <stop offset=".8" stopColor="#80b0ce" />
        <stop offset="1" stopColor="#6496b5" />
      </linearGradient>
      <linearGradient id="band">
        <stop stopColor="#699aba" />
        <stop offset=".1" stopColor="#8bbad6" />
        <stop offset=".8" stopColor="#95bcd6" />
        <stop offset="1" stopColor="#6392b2" />
      </linearGradient>
      <linearGradient id="shell" x2=".67" y2="1">
        <stop stopColor="#fffcde" />
        <stop offset=".5" stopColor="#ffedba" />
        <stop offset="1" stopColor="#efba77" />
      </linearGradient>
      <pattern id="stripe" width="68" height="64" patternUnits="userSpaceOnUse">
        <path d="M30 0V64M39 0V64" stroke="#f2fbfc" strokeWidth="3" opacity=".45" />
      </pattern>
      <pattern id="thread" width="7" height="7" patternUnits="userSpaceOnUse">
        <path d="M0 0H7M0 3.5H7M3 0V7" stroke="#355e8e" opacity=".08" strokeWidth="1.5" />
      </pattern>
      <g id="disk">
        <circle r="45" cy="5" fill="#bc8757" />
        <circle r="45" fill="url(#shell)" stroke="#a57343" strokeWidth="1.8" />
        <circle r="35" fill="#ffdf9f" stroke="#fff9d3" strokeWidth="3.5" />
        <path d="M-34 0A34 34 0 0 1 31 -14" stroke="#d59657" strokeWidth="3" fill="none" />
        <path
          d="M-36 -18Q-28 -37 -9 -39"
          stroke="white"
          strokeWidth="4"
          fill="none"
          strokeLinecap="round"
        />
        {[-1, 1].flatMap((x) =>
          [-1, 1].map((y) => (
            <g transform={point(x * 12, y * 12)} key={x + ':' + y}>
              <circle r="6.7" cy="1.6" fill="#fff3bf" />
              <circle r="6.5" fill="#875531" />
            </g>
          )),
        )}
        <path d="M-12 -12L12 12M12 -12 -12 12" stroke="#356889" strokeWidth="6" strokeLinecap="round" />
        <path d="M-12 -14L12 10" stroke="#91b9cf" strokeWidth="1.7" strokeLinecap="round" />
      </g>
    </defs>
  )
}
function ShirtSide({ side, edge }: { side: number; edge: number }) {
  const outline = 'M0 -227L-220 -250L-523 -144L-805 248L-577 394L-455 228L-460 843Q-246 924 0 876Z'
  return (
    <g transform={'translate(' + edge + ' 0) scale(' + -side + ' 1)'}>
      <path d={outline} fill="#734e2b" opacity=".16" transform="translate(6 20)" />
      <path d={outline} fill="url(#fabric)" stroke="#477d9c" strokeWidth="5" />
      <path d={outline} fill="url(#stripe)" />
      <path
        d="M-523 -144Q-407 0 -455 228L-395 48M-110 90L-380 145L-112 75M-124 457L-290 385L-115 476"
        fill="#417897"
        opacity=".16"
      />
      <path
        d="M-523 -144Q-407 0 -455 228M-783 219L-551 363"
        fill="none"
        stroke="#5986a1"
        strokeWidth="6"
      />
      <path d="M-142 -184V875" stroke="#274e74" strokeWidth="14" opacity=".2" />
      <path d="M-139 -208H0V875L-139 888Z" fill="url(#band)" stroke="#5687a5" strokeWidth="3" />
      <path
        d="M-125 -164V868M-14 -154V866"
        fill="none"
        stroke="#e1f3f9"
        strokeWidth="3"
        strokeDasharray="10 8"
        strokeLinecap="round"
      />
      <path d={outline} fill="url(#thread)" />
      <path
        d="M0 -120L-143 -16L-266 -226L-206 -284Q-100 -195 0 -157Z"
        fill="#457797"
        opacity=".45"
        transform="translate(4 15)"
      />
      <path
        d="M0 -120L-143 -16L-266 -226L-206 -284Q-100 -195 0 -157Z"
        fill="url(#fabric)"
        stroke="#497896"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M-12 -126L-139 -39L-249 -223"
        stroke="#e0f3fa"
        strokeWidth="5"
        fill="none"
        strokeDasharray="14 9"
      />
    </g>
  )
}
function slitShape(w: number) {
  return 'M0 -52Q' + (-14 - w * 32) + ' 0 0 52Q' + (14 + w * 32) + ' 0 0 -52Z'
}
function Slot({ x, y, w = 0 }: { x: number; y: number; w?: number }) {
  const slit = slitShape(w)
  return (
    <g transform={point(x, y)}>
      <path d={slit} stroke="#cadae8" strokeWidth="14" strokeLinejoin="round" fill="none" />
      <path d={slit} stroke="#366087" strokeWidth="11" fill="#244a69" strokeLinejoin="round" />
      <path
        d={slit}
        stroke="#779cb6"
        strokeWidth="8"
        strokeLinejoin="round"
        strokeDasharray="1.6 2.2"
        fill="#183d5a"
      />
      <path d="M-9 -55H9M-9 55H9" stroke="#3a6082" strokeWidth="7" strokeLinecap="round" />
    </g>
  )
}
function Button({
  x,
  y,
  width = 1,
  turn = 0,
}: {
  x: number
  y: number
  width?: number
  turn?: number
}) {
  return (
    <g transform={point(x, y, 1, turn)}>
      <ellipse cy="8" cx="3" rx={width * 46} ry="46" opacity=".32" fill="#1a405e" />
      <g transform={'scale(' + width + ' 1)'}>
        <use href="#disk" />
      </g>
    </g>
  )
}
export default function Buttons({ t }: { t: number }) {
  const zoom = windowed(t, 0.76, 1.25, 4.27, 4.78)
  const size = 0.248 + 0.752 * zoom
  const spread = ease(t, 0.02, 0.53),
    join = ease(t, 2.72, 3.37)
  const flare = 11.7 * join
  const bx = 157 + 83 * join,
    slot = 323 - 83 * join
  const tilt = windowed(t, 2.74, 3.34, 3.65, 4.18),
    pass = ease(t, 3.32, 3.85)
  const gap = windowed(t, 2.78, 3.3, 3.87, 4.22)
  const left = windowed(t, 2, 2.39, 3.36, 3.84),
    right = windowed(t, 2.22, 2.62, 4.01, 4.45)
  const upper = windowed(t, 2.34, 2.56, 3.26, 3.57),
    pinch = windowed(t, 2.53, 2.74, 3.93, 4.14)
  const faceWidth = 1 - 0.68 * tilt
  const push = bx + 12 * Math.sin(pass * Math.PI)
  const disk = <Button x={push} y={0} width={faceWidth} turn={-5 * tilt} />
  const next = ease(t, 4.61, 4.9)
  return (
    <svg viewBox="0 0 480 336" aria-hidden="true">
      <ArtDefs />
      <ClothDefs />
      <Wood />
      <defs>
        <clipPath id="shoulders">
          <rect x="-1200" y="-500" width="2600" height="501" />
        </clipPath>
        <clipPath id="tails">
          <rect x="-1200" width="2600" height="1200" />
        </clipPath>
        <g id="leftPanel">
          <ShirtSide side={-1} edge={bx + 69} />
        </g>
        <g id="rightPanel">
          <ShirtSide side={1} edge={slot - 69} />
        </g>
        <clipPath id="opening">
          <path transform={point(slot, 0, 0.94)} d={slitShape(gap)} />
        </clipPath>
        <clipPath id="through">
          <rect x={slot - 50 + 100 * (1 - pass)} width="150" y="-61" height="130" />
        </clipPath>
      </defs>
      <g transform={'translate(240 ' + (104 + 64 * zoom) + ') scale(' + size + ') translate(-240 0)'}>
        <g transform={'translate(240 0) scale(' + (1 - 0.39 * join) + ' 1) translate(-240 0)'}>
          <path
            d="M37 -259Q240 -311 443 -259L352 -129L128 -129Z"
            fill="#507e9c"
            stroke="#416d8b"
            strokeWidth="5"
          />
          <path d="M45 -259Q240 -229 435 -259" fill="none" stroke="#b2d1df" strokeWidth="6" />
          <rect x="193" y="-235" width="94" height="44" rx="7" fill="#fff0d4" />
          <path d="M222 -221L240 -203 258 -221" fill="none" stroke="#559389" strokeWidth="8" />
        </g>
        <g transform={'rotate(' + (1 - spread) * -5 + ' 220 -160)'}>
          <use href="#leftPanel" clipPath="url(#shoulders)" />
          <g transform={'skewX(' + -flare + ')'}>
            <use href="#leftPanel" clipPath="url(#tails)" />
          </g>
          {[272, 544].map((y) => (
            <Button key={y} x={bx - y * Math.tan((flare * Math.PI) / 180)} y={y} />
          ))}
          {pass < 1 && disk}
        </g>
        <g transform={'rotate(' + (1 - spread) * 5 + ' 260 -160)'}>
          <use href="#rightPanel" clipPath="url(#shoulders)" />
          <g transform={'skewX(' + flare + ')'}>
            <use href="#rightPanel" clipPath="url(#tails)" />
            {[272, 544].map((y) => (
              <Slot key={y} x={slot} y={y} />
            ))}
          </g>
          <Slot x={slot} y={0} w={gap} />
        </g>
        {join > 0.5 && pass < 1 && (
          <g clipPath="url(#opening)" opacity={0.55 + 0.45 * pass}>
            {disk}
          </g>
        )}
        {pass > 0 && <g clipPath="url(#through)">{disk}</g>}
        <Halo x={bx} y={1} r={58} opacity={windowed(t, 1.17, 1.29, 1.96, 2.12)} t={t} />
        <g opacity={windowed(t, 1.43, 1.57, 1.96, 2.1)}>
          <rect
            x={slot - 33}
            y="-72"
            width="66"
            height="144"
            rx="33"
            stroke="#fffef3"
            strokeWidth="7"
            fill="none"
          />
          <rect
            x={slot - 33}
            y="-72"
            width="66"
            height="144"
            rx="33"
            stroke="#148266"
            strokeWidth="3.5"
            strokeDasharray="10 7"
            strokeDashoffset={-t * 35}
            fill="none"
          />
        </g>
        {t > 1 && t < 2.1 && (
          <path
            d={'M225 0H' + (225 + 53 * ease(t, 1.49, 1.83))}
            stroke="#fffbed"
            strokeWidth="5"
            strokeDasharray="4 10"
            strokeLinecap="round"
            opacity={windowed(t, 1.46, 1.52, 1.96, 2.07)}
          />
        )}
        {next > 0 && (
          <g opacity={next}>
            <circle
              cx="240"
              cy="272"
              r="118"
              stroke="#fffdf4"
              strokeWidth="15"
              fill="none"
              strokeDasharray="25 18"
            />
            <path
              d={'M240 61v' + 53 * next + 'm-29 -26 29 29 29 -29'}
              stroke="#175f56"
              fill="none"
              strokeWidth="18"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}
        {left > 0 && (
          <Hand
            x={bx - 25 * faceWidth - 220 * (1 - left)}
            y={-2 + 147 * (1 - left)}
            side={-1}
            size={0.98}
            turn={3}
            grip={upper}
          />
        )}
        {right > 0 && (
          <Hand
            x={slot + 29 - 5 * gap + 220 * (1 - right)}
            y={5 + 150 * (1 - right)}
            turn={-3}
            grip={pinch}
          />
        )}
      </g>
      <rect width="480" height="336" fill="url(#light)" />
      <Tick x={240 + 79 * zoom + 23 * (1 - zoom)} y={76} amount={ease(t, 4.14, 4.32)} />
    </svg>
  )
}
