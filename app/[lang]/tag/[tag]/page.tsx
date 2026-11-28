import { notFound } from 'next/navigation'
import { isLang, t as tr } from '@/lib/i18n'
import { listPosts, parseListing, publicPostFilter } from '@/lib/queries'
import { getSessionAccount } from '@/lib/session'
import { sql } from '@/lib/db'
import PostList from '@/components/post-list'
export default async function TagPage({ params, searchParams }: { params: Promise<{ lang: string; tag: string }>; searchParams: Promise<{ page?: string; sort?: string; t?: string }> }) {
  const { lang, tag: raw } = await params
  if (!isLang(lang)) notFound()
  const tag = decodeURIComponent(raw).toLowerCase()
  const { sort, t, page } = parseListing(await searchParams)
  const items = await listPosts(sql`${publicPostFilter(lang)} and ${tag} = any(tags)`, page, 20, { sort, t, me: await getSessionAccount() })
  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-bold">#{tag}</h1>
      <PostList lang={lang} path={`/tag/${encodeURIComponent(tag)}`} sort={sort} window={t} page={page} items={items} empty={tr(lang, 'tag.empty')} />
    </div>
  )
}
