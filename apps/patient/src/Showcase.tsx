import { ArrowRight, Shirt, Utensils, ChevronLeft } from 'lucide-react'
import { Player, labels, type Demo } from '@arama/animations'

export function Showcase({ id }: { id: Demo }) {
  return (
    <div className="app gallery">
      <main>
        <header>
          <a href="#" aria-label="اپ بیمار">
            <ArrowRight size={21} /> آراما
          </a>
          <h1>راهنمای تصویری</h1>
        </header>
        <div className="segments">
          {(['buttons', 'table'] as const).map((x) => (
            <button key={x} aria-pressed={id === x} onClick={() => (location.hash = 'motion/' + x)}>
              {x === 'table' ? <Utensils size={19} /> : <Shirt size={19} />}
              {labels[x]}
            </button>
          ))}
        </div>
        <article className="card">
          <Player key={id} id={id} />
        </article>
        <small className="center">برای مرور هر مرحله، پیکان‌های کنار پخش را بزن.</small>
        <a href="#" className="secondary">
          رفتن به برنامهٔ امروز <ChevronLeft size={20} />
        </a>
      </main>
    </div>
  )
}
