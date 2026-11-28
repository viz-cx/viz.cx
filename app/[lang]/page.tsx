import { notFound } from 'next/navigation'
import { isLang } from '@/lib/i18n'
import { listPosts, parseListing, publicPostFilter } from '@/lib/queries'
import { getSessionAccount } from '@/lib/session'
import PostList from '@/components/post-list'
export default async function Home({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ page?: string; sort?: string; t?: string }> }) {
  const { lang } = await params
  if (!isLang(lang)) notFound()
  const { sort, t, page } = parseListing(await searchParams)
  const items = await listPosts(publicPostFilter(lang), page, 20, { sort, t, me: await getSessionAccount() })
  return <PostList lang={lang} path="/" sort={sort} window={t} page={page} items={items} />
}
