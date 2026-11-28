import Link from 'next/link'
import { sql } from '@/lib/db'
import type { CommentDoc, Lang, Post } from '@/lib/types'
import { t, langHref } from '@/lib/i18n'
import { canDeleteComment, threadOf } from '@/lib/comment-io'
import { awardMemo } from '@/lib/awards'
import { CommentForm, ReplyToggle } from './comment-form'
import VoteButtons from './vote-buttons'
import AwardButton from './award-button'
import ActionButton from './action-button'

export default async function Comments({ post, lang, me, isMod }: { post: Pick<Post, 'id' | 'author' | 'slug'>; lang: Lang; me: string | null; isMod: boolean }) {
  // Deleted rows come along (body blanked) so a thread keeps its shape; threadOf drops the dead branches.
  const all = await sql<CommentDoc[]>`select c.id, c.post_id, c.author, c.parent_id, c.created_at, c.deleted_at, c.remote_actor, c.remote_handle, c.remote_object,
      c.score, c.ups, c.downs, c.award_count, c.award_viz, case when c.deleted_at is null then c.body else '' end as body,
      (select v.value from votes v where v.kind = 'comment' and v.target_id = c.id and v.account = ${me}) as my_vote
    from comments c where c.post_id = ${post.id}`
  const tree = threadOf(all)
  const render = (parent: string | null, depth: number) => (tree.get(parent) ?? []).map(c => (
    <div key={c.id} id={`c-${c.id}`}>
      {c.deletedAt ? <p className="rounded border border-neutral-800 p-3 text-sm opacity-50">{t(lang, 'comments.deleted')}</p> : (
        <div className="rounded border border-neutral-800 p-3">
          {/* Remote handle is text only: no profile link, no avatar — nothing
              remote is fetched or stored, so CSP img-src stays 'self' data:. */}
          <p className="text-xs opacity-60">
            {c.remoteActor ? c.remoteHandle : <Link href={langHref(lang, `/@${c.author}`)}>@{c.author}</Link>} · {c.createdAt.toISOString().slice(0, 10)}
          </p>
          <p className="mt-1 text-sm whitespace-pre-wrap break-words">{c.body}</p>
          <div className="mt-2 flex flex-wrap items-start gap-x-3 gap-y-1">
            <VoteButtons kind="comment" id={c.id} score={c.score} myVote={c.myVote ?? null} lang={lang} row author={c.remoteActor ? null : c.author} memo={awardMemo(post, c.id)} />
            {/* Fediverse commenters have no VIZ account to award. */}
            {!c.remoteActor && <AwardButton compact receiver={c.author} memo={awardMemo(post, c.id)} target={{ kind: 'comment', id: c.id }} lang={lang}
              totals={{ count: c.awardCount, totalViz: c.awardViz }} />}
            {me && (isMod || canDeleteComment(me, { ...c, postAuthor: post.author })) &&
              <ActionButton url={`/api/comments/${c.id}`} method="DELETE" label={t(lang, 'comments.delete')} confirmText={t(lang, 'confirm.sure')} />}
            {me && <ReplyToggle postId={post.id} parentId={c.id} lang={lang} />}
          </div>
        </div>
      )}
      {/* Indent stops at 6 levels so deep threads stay readable on a phone. */}
      {(tree.get(c.id)?.length ?? 0) > 0 && <div className={`mt-2 flex flex-col gap-2 ${depth < 6 ? 'ml-3 border-l border-neutral-800 pl-3 sm:ml-5' : ''}`}>{render(c.id, depth + 1)}</div>}
    </div>
  ))
  return (
    <section className="mt-10" id="comments">
      <h2 className="text-xl font-semibold">{t(lang, 'post.comments')}</h2>
      {me
        ? <CommentForm postId={post.id} lang={lang} />
        : <p className="mt-2 text-sm"><Link href={langHref(lang, '/login')} className="underline">{t(lang, 'comments.login')}</Link></p>}
      <div className="mt-4 flex flex-col gap-4">{render(null, 0)}</div>
    </section>
  )
}
