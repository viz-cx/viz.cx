import Link from 'next/link'
import { langHref, t } from '@/lib/i18n'
import type { Lang, Post } from '@/lib/types'
import VoteButtons from './vote-buttons'
import { awardMemo, fmtViz } from '@/lib/awards'
// Stored URLs passed validatePostInput (http/https only), so they are safe in an href.
export const hostOf = (url: string): string => new URL(url).hostname.replace(/^www\./, '')
export default function PostCard({ post, lang, linked = true, actions }: { post: Post; lang: Lang; linked?: boolean; actions?: React.ReactNode }) {
  const page = langHref(lang, `/@${post.author}/${post.slug}`)
  return (
    <div className="flex gap-3 rounded-lg border border-neutral-800 p-4">
      {linked && <VoteButtons kind="post" id={post.id} score={post.score} myVote={post.myVote ?? null} lang={lang} author={post.author} memo={awardMemo(post)} />}
      {/* Only same-origin /media files ever get here (uploads and copied link thumbnails). */}
      {/* eslint-disable-next-line @next/next/no-img-element -- already a small local file; next/image would need a loader for /media */}
      {post.coverImage?.startsWith('/media/') && <img src={post.coverImage} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded object-cover" />}
      <div className="min-w-0">
        {!linked ? <span className="font-semibold">{post.title}</span>
          : post.url
            ? <><a href={post.url} target="_blank" rel="noopener noreferrer nofollow ugc" className="font-semibold">{post.title}</a> <span className="text-xs opacity-60">({hostOf(post.url)})</span></>
            : <Link href={page} className="font-semibold">{post.title}</Link>}
        {post.excerpt && <p className="mt-1 line-clamp-3 text-sm opacity-75">{post.excerpt}</p>}
        <p className="mt-2 flex flex-wrap gap-x-2 text-xs opacity-60">
          {post.community && <Link href={langHref(lang, `/c/${post.community}`)} className="font-semibold">c/{post.community}</Link>}
          <Link href={langHref(lang, `/@${post.author}`)}>@{post.author}</Link>
          <span>{post.createdAt.toISOString().slice(0, 10)}</span>
          {linked && <Link href={`${page}#comments`}>{post.commentCount ?? 0} {t(lang, 'post.commentsCount')}</Link>}
          {post.awardCount > 0 && <span>🏆 {post.awardCount}{post.awardViz ? ` · ${fmtViz(post.awardViz)} VIZ` : ''}</span>}
          {post.tags.map(tag => <Link key={tag} href={langHref(lang, `/tag/${tag}`)}>#{tag}</Link>)}
          {actions}
        </p>
      </div>
    </div>
  )
}
