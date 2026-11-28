import Link from 'next/link'
import { langHref, t } from '@/lib/i18n'
import type { Sort, Window } from '@/lib/queries'
import type { Lang, Post } from '@/lib/types'
import PostCard from './post-card'
import SortTabs from './sort-tabs'
// Sort tabs + cards + "older" link: the shared body of home, tag and community pages.
export default function PostList({ lang, path, sort, window, page, items, empty, actions }: {
  lang: Lang; path: string; sort: Sort; window: Window; page: number; items: Post[]; empty?: string
  actions?: (post: Post) => React.ReactNode
}) {
  return (
    <div className="flex flex-col gap-3">
      <SortTabs lang={lang} path={path} sort={sort} window={window} />
      {items.length === 0 && empty && <p className="opacity-60">{empty}</p>}
      {items.map(p => <PostCard key={p.id} post={p} lang={lang} actions={actions?.(p)} />)}
      {items.length === 20 && <Link href={langHref(lang, `${path}?sort=${sort}&t=${window}&page=${page + 1}`)} className="mt-4 text-sm opacity-75">{t(lang, 'nav.older')}</Link>}
    </div>
  )
}
