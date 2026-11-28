import { redirect, notFound } from 'next/navigation'
import { isLang } from '@/lib/i18n'
import { getSessionAccount } from '@/lib/session'
import { langHref } from '@/lib/i18n'
import Editor from '@/components/editor'
import { sql } from '@/lib/db'

// ?url=&title= prefill the form, so a bookmarklet or share sheet can open it.
export default async function WritePage({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ url?: string; title?: string; c?: string }> }) {
  const { lang } = await params
  if (!isLang(lang)) notFound()
  const account = await getSessionAccount()
  if (!account) redirect(langHref(lang, '/login'))
  const { url, title, c } = await searchParams
  // The author's own communities first, then the biggest.
  const communities = (await sql<{ name: string }[]>`
    select c.name from communities c order by exists (select 1 from community_members m where m.community = c.name and m.account = ${account}) desc,
      (select count(*) from community_members m where m.community = c.name) desc limit 200`).map(r => r.name)
  return <Editor lang={lang} communities={communities} initial={{ community: typeof c === 'string' && communities.includes(c) ? c : '', url: typeof url === 'string' ? url : '', title: typeof title === 'string' ? title.slice(0, 150) : '' }} />
}
