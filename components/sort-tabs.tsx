import Link from 'next/link'
import { t, langHref } from '@/lib/i18n'
import { SORTS, WINDOWS, type Sort, type Window } from '@/lib/queries'
import type { Lang } from '@/lib/types'
export default function SortTabs({ lang, path, sort, window }: { lang: Lang; path: string; sort: Sort; window: Window }) {
  const tab = (href: string, label: string, on: boolean) =>
    <Link key={href} href={langHref(lang, href)} aria-current={on ? 'page' : undefined} className={on ? 'font-semibold underline' : 'opacity-60 hover:opacity-100'}>{label}</Link>
  return (
    <nav className="flex flex-col gap-1 text-sm">
      <div className="flex flex-wrap gap-3">{SORTS.map(s => tab(`${path}?sort=${s}`, t(lang, `sort.${s}`), s === sort))}</div>
      {(sort === 'top' || sort === 'awarded') &&
        <div className="flex flex-wrap gap-3 text-xs">{WINDOWS.map(w => tab(`${path}?sort=${sort}&t=${w}`, t(lang, `window.${w}`), w === window))}</div>}
    </nav>
  )
}
