import {
  ArrowLeft,
  ChartNoAxesCombined,
  ClipboardList,
  MessageCircleMore,
  LibraryBig,
  Building2,
  Settings2,
  LogIn,
  BellRing,
} from 'lucide-react'
import { Avatar, Badge, Header, Panel, Row } from '../components'
import { useApp } from '../hooks/useApp'
import { visibleItems, futureReminder } from '@arama/services/followups'
import { fa } from '@arama/utils'
import brand from '@arama/theme/assets/brand.svg'
const options = [
  ['followups', 'پیگیری‌ها و پیام‌ها', MessageCircleMore, 'blue'],
  ['plans', 'برنامه‌های درمانی', ClipboardList, 'teal'],
  ['library', 'کتابخانه تمرین‌ها', LibraryBig, 'purple'],
  ['reports', 'گزارش پیشرفت', ChartNoAxesCombined, 'amber'],
  ['clinics', 'مراکز همکاری من', Building2, 'teal'],
  ['notifications', 'اعلان‌ها و یادآوری‌ها', BellRing, 'blue'],
  ['settings', 'تنظیمات', Settings2, 'gray'],
] as const
export default function More() {
  const { go, db } = useApp()
  const count = visibleItems(db).filter((f) => !f.read && !futureReminder(f)).length
  const entries = options.map(([id, label, Icon, tone]) => (
    <Row
      key={id}
      title={label}
      onClick={() => go(id)}
      leading={
        <span className={'tile tone-' + tone}>
          <Icon size={21} />
        </span>
      }
      trailing={id === 'followups' && count ? <Badge>{fa(count)} تازه</Badge> : undefined}
    />
  ))
  return (
    <>
      <Header back={false} title="بیشتر" action={<img src={brand} width="83" alt="آراما" />} />
      <main className="content stack more-menu">
        <Panel>
          <Row
            leading={<Avatar size={54} />}
            title={db.profile.name}
            subtitle="مشاهده و ویرایش پروفایل"
            onClick={() => go('profile')}
          />
        </Panel>
        <section>
          <h2>درمان و پیگیری</h2>
          <Panel>{entries.slice(0, 4)}</Panel>
        </section>
        <section>
          <h2>مدیریت و تنظیمات</h2>
          <Panel>{entries.slice(4)}</Panel>
        </section>
        <button className="between link" onClick={() => go('splash')}>
          <span className="row">
            <LogIn size={18} /> تجربهٔ ورود و راه‌اندازی آراما
          </span>
          <ArrowLeft size={18} />
        </button>
        <small className="muted">
          نسخهٔ نمایشی · اطلاعات مراجعان ساختگی است. اطلاعات واقعی وارد نکنید.
        </small>
      </main>
    </>
  )
}
