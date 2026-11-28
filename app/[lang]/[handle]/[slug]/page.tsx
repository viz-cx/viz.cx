import { notFound } from 'next/navigation'
import type { Metadata } from 'next'
import { isLang, langHref, t } from '@/lib/i18n'
import { parseHandle, getPost, myVote } from '@/lib/queries'
import VoteButtons from '@/components/vote-buttons'
import { hostOf } from '@/components/post-card'
import { renderBlocks } from '@/lib/render'
import { getSessionAccount } from '@/lib/session'
import { awardMemo, fetchAwardTotals, DOWNVOTE_ACCOUNT } from '@/lib/awards'
import { needsRefresh } from '@/lib/votes'
import { reactionCounts } from '@/lib/ap-inbound'
import AwardButton from '@/components/award-button'
import Comments from '@/components/comments'
import ActionButton from '@/components/action-button'
import { refreshAwards } from '@/lib/award-cache'
import { isAdmin, modOf } from '@/lib/communities'
import Link from 'next/link'
type Params = Promise<{ lang: string; handle: string; slug: string }>
async function load(params: Params) {
  const { lang, handle, slug } = await params
  if (!isLang(lang)) return null
  const author = parseHandle(handle)
  if (!author) return null
  const post = await getPost(author, slug, lang)
  return post ? { post, lang } : null
}
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const r = await load(params)
  if (!r) return {}
  const url = `${process.env.SITE_URL ?? 'https://viz.cx'}${langHref(r.lang, `/@${r.post.author}/${r.post.slug}`)}`
  return { title: r.post.title, description: r.post.excerpt,
    openGraph: { title: r.post.title, description: r.post.excerpt, url, type: 'article', ...(r.post.coverImage ? { images: [r.post.coverImage] } : {}) } }
}
export default async function PostPage({ params }: { params: Params }) {
  const r = await load(params)
  if (!r) notFound()
  const { post, lang } = r
  const me = await getSessionAccount()
  const [totals, downTotals] = await Promise.all([
    fetchAwardTotals(awardMemo(post), post.author),
    post.author === DOWNVOTE_ACCOUNT ? null : fetchAwardTotals(awardMemo(post), DOWNVOTE_ACCOUNT),
  ])
  const reactions = await reactionCounts(post.id)
  const mine = await myVote('post', post.id, me)
  const isMod = await modOf(post.community, me)
  // A view that sees new awards re-syncs the cached votes and totals that listings rank by.
  if (needsRefresh(post, totals, downTotals)) await refreshAwards('post', post.id)
  return (
    <article>
      <div className="flex gap-3">
        <VoteButtons kind="post" id={post.id} score={post.score} myVote={mine} lang={lang} author={post.author} memo={awardMemo(post)} />
        <div className="min-w-0">
          <h1 className="text-3xl font-bold">{post.title}</h1>
          {post.url && <p className="mt-1 break-all text-sm"><a href={post.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="underline">{hostOf(post.url)} ↗</a></p>}
          <p className="mt-1 flex flex-wrap gap-x-2 text-sm opacity-60">
            {post.community && <Link href={langHref(lang, `/c/${post.community}`)} className="font-semibold">c/{post.community}</Link>}
            <Link href={langHref(lang, `/@${post.author}`)}>@{post.author}</Link>
            <span>{post.createdAt.toISOString().slice(0, 10)}</span>
            {me && (me === post.author || isAdmin(me)) &&
              <ActionButton url={`/api/posts/${post.id}`} method="DELETE" label={t(lang, 'post.delete')} confirmText={t(lang, 'confirm.sure')} redirectTo={langHref(lang, `/@${post.author}`)} className="hover:opacity-100" />}
            {isMod && post.community &&
              <ActionButton url={`/api/communities/${post.community}/posts/${post.id}`} method="DELETE" label={t(lang, 'post.removeFromCommunity')} confirmText={t(lang, 'confirm.sure')} className="hover:opacity-100" />}
          </p>
        </div>
      </div>
      <div className="prose prose-invert mt-6" dangerouslySetInnerHTML={{ __html: renderBlocks(post.blocks) }} />
      <p className="mt-6 text-sm opacity-60">{post.tags.map(tag => <Link key={tag} href={langHref(lang, `/tag/${tag}`)} className="mr-2">#{tag}</Link>)}</p>
      <AwardButton receiver={post.author} memo={awardMemo(post)} target={{ kind: 'post', id: post.id }} lang={lang} totals={totals} />
      {(reactions.likes > 0 || reactions.boosts > 0) && (
        <p className="mt-2 text-sm opacity-60">
          {t(lang, 'post.fediverse').replace('{likes}', String(reactions.likes)).replace('{boosts}', String(reactions.boosts))}
        </p>
      )}
      <Comments post={post} lang={lang} me={me} isMod={isMod} />
    </article>
  )
}
