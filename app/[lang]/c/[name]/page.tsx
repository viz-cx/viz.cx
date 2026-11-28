import Link from 'next/link'
import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { isLang, langHref, t as tr } from '@/lib/i18n'
import { sql } from '@/lib/db'
import { getSessionAccount } from '@/lib/session'
import { listPosts, parseListing, publicPostFilter } from '@/lib/queries'
import { isOwner, modOf } from '@/lib/communities'
import { COMMUNITY_NAME } from '@/lib/post-io'
import type { Community } from '@/lib/types'
import PostList from '@/components/post-list'
import ActionButton from '@/components/action-button'
import JsonForm from '@/components/json-form'
type Params = Promise<{ lang: string; name: string }>
const load = async (name: string) => COMMUNITY_NAME.test(name) ? (await sql<Community[]>`select * from communities where name = ${name}`)[0] ?? null : null
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const c = await load((await params).name)
  return c ? { title: `${c.title} · c/${c.name}`, description: c.description } : {}
}
export default async function CommunityPage({ params, searchParams }: { params: Params; searchParams: Promise<{ page?: string; sort?: string; t?: string }> }) {
  const { lang, name } = await params
  if (!isLang(lang)) notFound()
  const c = await load(name)
  if (!c) notFound()
  const me = await getSessionAccount()
  const { sort, t, page } = parseListing(await searchParams)
  const [items, members, isMod, owner] = await Promise.all([
    listPosts(sql`${publicPostFilter(lang)} and community = ${c.name}`, page, 20, { sort, t, me }),
    sql<{ account: string; role: string }[]>`select account, role from community_members where community = ${c.name}`,
    modOf(c.name, me),
    me ? isOwner(c.name, me) : false,
  ])
  const mods = [c.owner, ...members.filter(m => m.role === 'mod' && m.account !== c.owner).map(m => m.account)]
  const joined = members.some(m => m.account === me)
  const api = `/api/communities/${c.name}`
  const btn = 'rounded border border-neutral-700 px-3 py-1 text-sm'
  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-bold">{c.title}</h1>
        <p className="text-sm opacity-60">c/{c.name} · {members.length} {tr(lang, 'c.members')}</p>
        {c.description && <p className="mt-2 whitespace-pre-line text-sm opacity-90">{c.description}</p>}
        <p className="mt-2 text-xs opacity-60">{tr(lang, 'c.mods')}: {mods.map(m => (
          <span key={m} className="mr-2">
            <Link href={langHref(lang, `/@${m}`)}>@{m}</Link>
            {owner && m !== c.owner && <> (<ActionButton url={`${api}/members`} method="DELETE" body={{ account: m }} label={tr(lang, 'c.removeMod')} className="underline" />)</>}
          </span>))}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {me !== c.owner && <ActionButton url={`${api}/members`} method={joined ? 'DELETE' : 'POST'} label={tr(lang, joined ? 'c.leave' : 'c.join')} loginHref={langHref(lang, '/login')} className={btn} />}
          <Link href={langHref(lang, `/write?c=${c.name}`)} className={btn}>{tr(lang, 'c.submit')}</Link>
        </div>
      </header>
      <PostList lang={lang} path={`/c/${c.name}`} sort={sort} window={t} page={page} items={items} empty={tr(lang, 'tag.empty')}
        actions={isMod ? p => <ActionButton url={`${api}/posts/${p.id}`} method="DELETE" label={tr(lang, 'post.removeFromCommunity')} confirmText={tr(lang, 'confirm.sure')} /> : undefined} />
      {isMod && (
        <details className="rounded-lg border border-neutral-800 p-4">
          <summary className="cursor-pointer font-semibold">{tr(lang, 'c.settings')}</summary>
          <div className="mt-3 flex flex-col gap-6">
            <JsonForm url={api} method="PUT" lang={lang} submit={tr(lang, 'c.save')} fields={[
              { name: 'title', label: tr(lang, 'c.title'), value: c.title }, { name: 'description', label: tr(lang, 'c.description'), value: c.description, long: true }]} />
            {owner && <JsonForm url={`${api}/members`} lang={lang} submit={tr(lang, 'c.addMod')} fields={[{ name: 'account', label: tr(lang, 'c.account') }]} />}
          </div>
        </details>
      )}
    </div>
  )
}
