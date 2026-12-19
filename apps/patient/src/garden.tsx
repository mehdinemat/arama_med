import { Check, Droplets, Leaf } from 'lucide-react'
import { fa, today } from '@arama/utils'
import { gardenFor, gardenStage, stageLabels } from './model'
type Garden = ReturnType<typeof gardenFor>
const plants = ['ریحان', 'نعناع', 'شبدر']
export function GardenView({ g, update }: { g: Garden; update: (patch: Partial<Garden>) => void }) {
  const n = g.credited.length,
    stage = gardenStage(n),
    kind = plants.indexOf(g.plant)
  return (
    <>
      <div className="card center garden">
        <svg
          viewBox="0 0 300 243"
          role="img"
          aria-label={stageLabels[stage] + ' ' + g.plant}
          style={{ width: '100%', maxHeight: 265 }}
        >
          <defs>
            <linearGradient id="pot">
              <stop stopColor="#f6be8c" />
              <stop offset="1" stopColor="#c87355" />
            </linearGradient>
            <linearGradient id="leaf">
              <stop stopColor={['#9db94b', '#87c39e', '#82b25b'][kind]} />
              <stop offset="1" stopColor={['#477540', '#247467', '#28674a'][kind]} />
            </linearGradient>
          </defs>
          <ellipse cx="148" cy="220" rx="86" ry="10" fill="#465833" opacity=".13" />
          <path d="M100 148H200L188 212Q150 231 112 212Z" fill="url(#pot)" />
          <rect x="94" y="139" width="112" height="24" rx="7" fill="url(#pot)" />
          <ellipse cx="150" cy="144" rx="54" ry="10" fill="#805839" stroke="#fac797" strokeWidth="5" />
          {!stage ? (
            <ellipse cx="150" cy="141" rx="10" ry="5" fill="#e8ce86" />
          ) : (
            <g key={kind + '-' + stage} className="sprout">
              <path
                d={'M150 146 q-8 -30 3 -' + stage * 32}
                stroke="#557740"
                fill="none"
                strokeWidth="5"
                strokeLinecap="round"
              />
              {Array.from({ length: stage * 2 }, (_, i) => (
                <g
                  key={i}
                  transform={
                    'translate(' +
                    (i < 3 ? 146 : 151) +
                    ' ' +
                    (125 - i * 15) +
                    ') scale(' +
                    (i % 2 ? -1 : 1) +
                    ' 1) rotate(' +
                    i * 4 +
                    ')'
                  }
                >
                  {kind === 2 ? (
                    <path fill="url(#leaf)" d="M0 0Q-66 12 -50 -15Q-52 -49 -20 -30Q-10 -27 0 0" />
                  ) : (
                    <path
                      fill="url(#leaf)"
                      d={
                        kind === 0
                          ? 'M0 0Q-46 16 -65 -28Q-13 -52 0 0'
                          : 'M0 0Q-49 20 -50 -33Q-5 -45 0 0'
                      }
                    />
                  )}
                  <path d="M0 0Q-15 -14 -41 -20" stroke="#d6e899" strokeWidth="1.7" fill="none" />
                </g>
              ))}
            </g>
          )}
          {g.watered === today &&
            [110, 142, 170].map((x, i) => (
              <path
                key={x}
                className="drop"
                d="M0 0Q-10 12 0 13Q9 12 0 0"
                transform={'translate(' + x + ' ' + (32 + 18 * (i % 2)) + ')'}
                fill="#7ab9db"
              />
            ))}
        </svg>
        <h1>{g.plant} من</h1>
        <p>
          {stageLabels[stage]} · {fa(n)} تلاش ثبت‌شده
        </p>
        <div className="stages">
          {stageLabels.map((s, i) => (
            <span key={s} className={i <= stage ? 'green' : ''}>
              <Leaf fill={i <= stage ? 'currentColor' : 'none'} />
              {s}
            </span>
          ))}
        </div>
      </div>
      <button
        className="primary"
        disabled={g.watered === today}
        onClick={() => update({ watered: today })}
      >
        {g.watered === today ? (
          <>
            <Check />
            امروز آب دادی
          </>
        ) : (
          <>
            <Droplets />
            آب دادن به گیاه
          </>
        )}
      </button>
      <section className="card stack">
        <b>گیاهت را انتخاب کن</b>
        <div className="segments">
          {plants.map((p) => (
            <button key={p} aria-pressed={g.plant === p} onClick={() => update({ plant: p })}>
              {p}
            </button>
          ))}
        </div>
        <p>
          حتی اگر بخشی از تمرین را انجام بدهی، گیاهت رشد می‌کند.{' '}
          {stage < 3 ? fa([1, 3, 6][stage] - n) + ' تلاش دیگر تا مرحلهٔ بعد. ' : ''}روزهای استراحت هم
          گیاهت سالم می‌ماند.
        </p>
      </section>
    </>
  )
}
