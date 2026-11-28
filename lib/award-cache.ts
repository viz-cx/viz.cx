import { sql } from './db'
import { awardMemo, fetchAwardTotals, DOWNVOTE_ACCOUNT } from './awards'
import { tallyVotes } from './votes'

// Re-reads one target's votes and award totals from the chain indexer and
// mirrors them into `votes` and the cached counters. The chain is the source of
// truth: nothing a client sends decides who voted.
// null: the target cannot be voted on (missing, deleted, unpublished, or a
// fediverse comment, which has no VIZ account). 'unavailable': the indexer
// could not be read, and nothing was changed.
export async function refreshAwards(kind: 'post' | 'comment', id: string): Promise<{ count: number; totalViz: number | null; score: number } | null | 'unavailable'> {
  const [row] = kind === 'post'
    ? await sql<{ receiver: string; author: string; slug: string; commentId: null }[]>`
        select author as receiver, author, slug, null as comment_id from posts where id = ${id} and status = 'published' and deleted_at is null`
    : await sql<{ receiver: string; author: string; slug: string; commentId: string }[]>`
        select c.author as receiver, p.author, p.slug, c.id as comment_id from comments c join posts p on p.id = c.post_id
        where c.id = ${id} and c.deleted_at is null and c.remote_actor is null`
  if (!row) return null
  const memo = awardMemo(row, row.commentId ?? undefined)
  const [up, down] = await Promise.all([
    fetchAwardTotals(memo, row.receiver, true),
    // Same receiver both ways: one call, and tallyVotes treats it all as upvotes.
    row.receiver === DOWNVOTE_ACCOUNT ? null : fetchAwardTotals(memo, DOWNVOTE_ACCOUNT, true),
  ])
  if (!up.ok || (down && !down.ok)) return 'unavailable'
  const { ups, downs } = tallyVotes(up.initiators, down?.initiators ?? [], row.receiver)
  const votes = [...ups.map(account => ({ kind, target_id: id, account, value: 1 })), ...downs.map(account => ({ kind, target_id: id, account, value: -1 }))]
  const table = sql(kind === 'post' ? 'posts' : 'comments')
  return sql.begin(async tx => {
    // Row lock first, so concurrent refreshes of one target queue instead of
    // colliding on the votes primary key. A no-op UPDATE rather than SELECT ...
    // FOR UPDATE: it takes the table's write lock up front. Upgrading to it
    // later deadlocks against the boot-time DDL in ensureSchema, i.e. a vote
    // synced during a deploy would fail.
    const [locked] = await tx`update ${table} set score = score where id = ${id} returning id`
    if (!locked) return null
    await tx`delete from votes where kind = ${kind} and target_id = ${id}`
    if (votes.length) await tx`insert into votes ${tx(votes)}`
    // An unpriced total (totalViz null) keeps the last good cached figure.
    await tx`update ${table} set ups = ${ups.length}, downs = ${downs.length}, score = ${ups.length - downs.length},
      award_count = ${up.count}, award_viz = coalesce(${up.totalViz}, award_viz) where id = ${id}`
    return { count: up.count, totalViz: up.totalViz, score: ups.length - downs.length }
  })
}
