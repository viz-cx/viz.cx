import Link from 'next/link'
import { notFound } from 'next/navigation'
import { isLang, langHref, t } from '@/lib/i18n'
import { sql } from '@/lib/db'
import { getSessionAccount } from '@/lib/session'
import type { Community } from '@/lib/types'
import JsonForm from '@/components/json-form'
export const metadata = { title: 'Communities' }
export default async function CommunitiesPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  if (!isLang(lang)) notFound()
  const me = await getSessionAccount()
  // shortcut: one unpaged list capped at 200 by size, add search/paging when there are more communities than that.
  const items = await sql<(Community & { members: number })[]>`
    select c.*, (select count(*)::int from community_members m where m.community = c.name) as members
    from communities c order by members desc, c.created_at limit 200`
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-bold">{t(lang, 'nav.communities')}</h1>
      {items.length === 0 && <p className="opacity-60">{t(lang, 'c.empty')}</p>}
      {items.map(c => (
        <div key={c.name} className="rounded-lg border border-neutral-800 p-4">
          <Link href={langHref(lang, `/c/${c.name}`)} className="font-semibold">c/{c.name}</Link> <span className="text-sm opacity-75">{c.title}</span>
          {c.description && <p className="mt-1 line-clamp-2 text-sm opacity-75">{c.description}</p>}
          <p className="mt-1 text-xs opacity-60">{c.members} {t(lang, 'c.members')}</p>
        </div>
      ))}
      {me && (
        <section className="mt-6">
          <h2 className="mb-2 font-semibold">{t(lang, 'c.create')}</h2>
          <JsonForm url="/api/communities" lang={lang} submit={t(lang, 'c.create')} fields={[
            { name: 'name', label: t(lang, 'c.name') }, { name: 'title', label: t(lang, 'c.title') }, { name: 'description', label: t(lang, 'c.description'), long: true }]} />
        </section>
      )}
    </div>
  )
}
