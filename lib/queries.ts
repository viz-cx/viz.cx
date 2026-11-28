import type { Fragment } from 'postgres'
import { sql } from './db'
import type { Lang, Post } from './types'
export function parseHandle(seg: string): string | null {
  const s = decodeURIComponent(seg)
  if (!s.startsWith('@')) return null
  const name = s.slice(1)
  return /^[a-z0-9.-]{2,25}$/.test(name) ? name : null
}
// Compose with sql`${publicPostFilter(lang)} and author = ${a}`.
export const publicPostFilter = (lang: Lang): Fragment => sql`lang = ${lang} and status = 'published' and deleted_at is null`
export const getPost = async (author: string, slug: string, lang: Lang): Promise<Post | null> => {
  const [p] = await sql<Post[]>`select * from posts where author = ${author} and slug = ${slug} and ${publicPostFilter(lang)}`
  return p ?? null
}
export type Sort = 'hot' | 'new' | 'top' | 'awarded'
export const SORTS: Sort[] = ['hot', 'new', 'top', 'awarded']
export type Window = 'day' | 'week' | 'month' | 'year' | 'all'
export const WINDOWS: Window[] = ['day', 'week', 'month', 'year', 'all']
export const parseListing = (q: { sort?: string; t?: string; page?: string }): { sort: Sort; t: Window; page: number } => ({
  sort: (SORTS as string[]).includes(q.sort ?? '') ? q.sort as Sort : 'hot',
  t: (WINDOWS as string[]).includes(q.t ?? '') ? q.t as Window : 'all',
  page: Math.max(1, Math.floor(Number(q.page)) || 1),
})
// An on-chain award costs the awarder real VIZ energy, so it outweighs a free vote.
// shortcut: hot rank is computed per row at query time (no index), switch to a stored rank column when posts outgrow a seq scan.
const ORDER: Record<Sort, Fragment> = {
  new: sql`created_at desc`,
  top: sql`score desc, created_at desc`,
  awarded: sql`award_viz desc, award_count desc, created_at desc`,
  hot: sql`(score + 3 * award_count + 1) / power(extract(epoch from now() - created_at) / 3600 + 2, 1.5) desc, created_at desc`,
}
const SINCE: Record<Window, Fragment> = {
  day: sql`and created_at > now() - interval '1 day'`, week: sql`and created_at > now() - interval '7 days'`,
  month: sql`and created_at > now() - interval '1 month'`, year: sql`and created_at > now() - interval '1 year'`, all: sql``,
}
// `where` may use bare posts column names; the subqueries are aliased so they
// never collide. The time window only applies to the ranked-by-total sorts.
export const listPosts = (where: Fragment, page: number, per = 20, opts: { sort?: Sort; t?: Window; me?: string | null } = {}) => {
  const sort = opts.sort ?? 'new'
  return sql<Post[]>`select posts.*,
      (select count(*)::int from comments c where c.post_id = posts.id and c.deleted_at is null) as comment_count,
      (select v.value from votes v where v.kind = 'post' and v.target_id = posts.id and v.account = ${opts.me ?? null}) as my_vote
    from posts where ${where} ${sort === 'top' || sort === 'awarded' ? SINCE[opts.t ?? 'all'] : sql``}
    order by ${ORDER[sort]} limit ${per} offset ${(Math.max(1, page) - 1) * per}`
}
export const myVote = async (kind: 'post' | 'comment', id: string, me: string | null): Promise<number | null> =>
  me ? (await sql<{ value: number }[]>`select value from votes where kind = ${kind} and target_id = ${id} and account = ${me}`)[0]?.value ?? null : null
// Highest-voted live submission of the same link, for the "already submitted" notice.
export const findByUrl = async (url: string) =>
  (await sql<Pick<Post, 'author' | 'slug' | 'lang' | 'title'>[]>`select author, slug, lang, title from posts
    where url = ${url} and status = 'published' and deleted_at is null order by score desc, created_at limit 1`)[0] ?? null
// Karma = votes received; awards = VIZ awards received, both across posts and local comments.
export const karmaOf = async (account: string) => (await sql<{ postKarma: number; commentKarma: number; awards: number; awardViz: number }[]>`
  select p.karma as post_karma, c.karma as comment_karma, p.n + c.n as awards, p.viz + c.viz as award_viz from
    (select coalesce(sum(score), 0)::int as karma, coalesce(sum(award_count), 0)::int as n, coalesce(sum(award_viz), 0)::float8 as viz
      from posts where author = ${account} and status = 'published' and deleted_at is null) p,
    (select coalesce(sum(score), 0)::int as karma, coalesce(sum(award_count), 0)::int as n, coalesce(sum(award_viz), 0)::float8 as viz
      from comments where author = ${account} and remote_actor is null and deleted_at is null) c`)[0]
// Deepest level a comment may sit at (top-level = 0). Bounds the recursive render and the thread walk.
export const MAX_COMMENT_DEPTH = 8
// Parent for a reply to comment `id`: the comment itself, or at the depth cap
// its own parent, so the reply lands beside it instead of going deeper.
export const replyParent = async (id: string): Promise<string | null> => {
  const [r] = await sql<{ parentId: string | null; depth: number }[]>`
    with recursive up as (
      select id, parent_id, 0 as d from comments where id = ${id}
      union all select c.id, c.parent_id, up.d + 1 from comments c join up on c.id = up.parent_id)
    select (select parent_id from comments where id = ${id}) as parent_id, max(d)::int as depth from up`
  return r.depth >= MAX_COMMENT_DEPTH ? r.parentId : id
}
