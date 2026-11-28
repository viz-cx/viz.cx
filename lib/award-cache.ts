import { sql } from './db'
import { awardMemo, fetchAwardTotals } from './awards'

type Totals = { count: number; totalViz: number | null }
// totalViz null means the award API failed or could not price the award — never
// overwrite a good cached figure with that.
export async function storeAwards(kind: 'post' | 'comment', id: string, t: Totals): Promise<void> {
  if (t.totalViz === null) return
  await sql`update ${sql(kind === 'post' ? 'posts' : 'comments')} set award_count = ${t.count}, award_viz = ${t.totalViz} where id = ${id}`
}
// Re-reads one target's totals from the chain indexer. Null when it cannot be
// awarded: missing, deleted, unpublished, or a fediverse comment (no VIZ account).
export async function refreshAwards(kind: 'post' | 'comment', id: string): Promise<Totals | null> {
  const [row] = kind === 'post'
    ? await sql<{ receiver: string; author: string; slug: string; commentId: null }[]>`
        select author as receiver, author, slug, null as comment_id from posts where id = ${id} and status = 'published' and deleted_at is null`
    : await sql<{ receiver: string; author: string; slug: string; commentId: string }[]>`
        select c.author as receiver, p.author, p.slug, c.id as comment_id from comments c join posts p on p.id = c.post_id
        where c.id = ${id} and c.deleted_at is null and c.remote_actor is null`
  if (!row) return null
  const totals = await fetchAwardTotals(awardMemo(row, row.commentId ?? undefined), row.receiver, true)
  await storeAwards(kind, id, totals)
  return totals
}
