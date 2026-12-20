import { Plant } from './Plant'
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
        <Plant
          kind={kind}
          stage={stage}
          watered={g.watered === today}
          label={stageLabels[stage] + ' ' + g.plant}
        />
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
