import { describe, it, expect, afterAll, afterEach, beforeAll, vi } from 'vitest'
import { sql, ensureSchema } from '../lib/db'
import { needsRefresh, tallyVotes, validateTarget, wilson } from '../lib/votes'
import { rebuildVotes, refreshAwards } from '../lib/award-cache'
import { DOWNVOTE_ACCOUNT } from '../lib/awards'
import { listPosts } from '../lib/queries'
import { stubChain } from './chain-stub'

it('validateTarget accepts only post/comment and a numeric id', () => {
  expect(validateTarget({ kind: 'post', id: '1', value: 1 })).toEqual({ kind: 'post', id: '1' })
  expect(validateTarget({ kind: 'posts', id: '1' })).toBeNull()
  expect(validateTarget({ kind: 'post', id: '1; drop' })).toBeNull()
  expect(validateTarget(null)).toBeNull()
})

it('tallyVotes: the author and anyone who voted both ways count on neither side', () => {
  expect(tallyVotes(['a', 'b', 'author'], ['b', 'c'], 'author')).toEqual({ ups: ['a'], downs: ['c'] })
  expect(tallyVotes(['a'], ['a'], DOWNVOTE_ACCOUNT)).toEqual({ ups: ['a'], downs: [] })   // same receiver: all upvotes
})

it('needsRefresh: a post view re-syncs for a new voter on either side, never on a failed read', () => {
  const post = { author: 'alice', awardCount: 1, awardViz: 2, ups: 1, downs: 0 }
  const t = (initiators: string[], ok = true, totalViz: number | null = 2) => ({ count: initiators.length, totalViz, initiators, ok })
  expect(needsRefresh(post, t(['bob']), t([]))).toBe(false)
  expect(needsRefresh(post, t(['bob']), t(['carol']))).toBe(true)            // a downvote moves no author-side number
  expect(needsRefresh(post, t(['bob', 'dave']), t([]))).toBe(true)
  expect(needsRefresh(post, t(['bob'], true, 3), t([]))).toBe(true)          // priced total caught up
  expect(needsRefresh(post, t(['bob'], true, null), t([]))).toBe(false)      // unpriced: keep the cache
  expect(needsRefresh(post, t([], false), t(['carol']))).toBe(false)
  expect(needsRefresh(post, t(['bob']), t([], false))).toBe(false)
  expect(needsRefresh({ ...post, author: 'cx.id' }, t(['bob']), null)).toBe(false)
})

it('wilson: no votes is 0, more evidence beats a lone upvote, downs pull it down', () => {
  expect(wilson(0, 0)).toBe(0)
  expect(wilson(9, 1)).toBeGreaterThan(wilson(1, 0))
  expect(wilson(10, 0)).toBeGreaterThan(wilson(10, 5))
  expect(wilson(1, 0)).toBeCloseTo(0.378, 2)
})

// Needs a real Postgres, like schema.test.ts.
describe.skipIf(!process.env.DATABASE_URL)('votes mirror the chain', () => {
  let a: string, b: string, draft: string, remote: string
  const mk = async (slug: string, status = 'published') => (await sql<{ id: string }[]>`
    insert into posts (author, slug, lang, title, blocks, status) values ('vote-test', ${slug + Date.now()}, 'en', 't', ${sql.json({ blocks: [] })}, ${status}) returning id`)[0].id
  const state = async (id: string) => ({
    post: (await sql`select ups, downs, score, award_count from posts where id = ${id}`)[0],
    votes: await sql`select account, value from votes where kind = 'post' and target_id = ${id} order by account`,
  })
  beforeAll(async () => {
    await ensureSchema(); a = await mk('a'); b = await mk('b'); draft = await mk('d', 'draft')
    remote = (await sql<{ id: string }[]>`insert into comments (post_id, author, body, remote_actor) values (${a}, 'x@m.example', 'c', 'https://m.example/u/x') returning id`)[0].id
  })
  afterAll(async () => {
    await sql`delete from votes where account like 'voter%'`
    await sql`delete from comments where post_id in (select id from posts where author = 'vote-test')`
    await sql`delete from posts where author = 'vote-test'`
    await sql.end()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('mirrors chain voters into votes and counters', async () => {
    stubChain(['voter1', 'voter2'], ['voter3'])
    expect(await refreshAwards('post', a)).toEqual({ count: 2, totalViz: 1, score: 1 })
    expect(await state(a)).toEqual({
      post: { ups: 2, downs: 1, score: 1, awardCount: 2 },
      votes: [{ account: 'voter1', value: 1 }, { account: 'voter2', value: 1 }, { account: 'voter3', value: -1 }],
    })
  })
  it('a second refresh replaces, never accumulates', async () => {
    stubChain(['voter1', 'voter2'], ['voter3'])
    await refreshAwards('post', a)
    expect((await state(a)).votes.length).toBe(3)
  })
  it('one failed call changes nothing', async () => {
    const before = await state(a)
    stubChain(['voter9'], null)
    expect(await refreshAwards('post', a)).toBe('unavailable')
    stubChain(null, [])
    expect(await refreshAwards('post', a)).toBe('unavailable')
    expect(await state(a)).toEqual(before)
  })
  it('concurrent refreshes of one target do not collide', async () => {
    stubChain(Array.from({ length: 8 }, (_, i) => `voter-c${i}`))
    await Promise.all(Array.from({ length: 4 }, () => refreshAwards('post', b)))
    expect((await state(b)).post.score).toBe(8)
  })
  it('drafts, remote comments and missing targets are not votable', async () => {
    const fetchMock = stubChain(['voter1'])
    expect(await refreshAwards('post', draft)).toBeNull()
    expect(await refreshAwards('comment', remote)).toBeNull()
    expect(await refreshAwards('comment', '999999999999')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
  // Runs over the whole table; assertions look only at this file's rows.
  it('rebuildVotes replaces stale free votes and clears votes on fediverse comments', async () => {
    await sql`insert into votes (kind, target_id, account, value) values ('post', ${a}, 'voter-old', 1), ('comment', ${remote}, 'voter-old', 1)`
    await sql`update comments set score = 5 where id = ${remote}`
    stubChain(null, null)
    expect((await rebuildVotes()).failed).toContain(`post:${a}`)
    expect((await state(a)).votes.map(v => v.account)).toContain('voter-old')   // a failed read wipes nothing
    stubChain(['voter1'])
    expect((await rebuildVotes()).failed).toEqual([])
    expect(await state(a)).toMatchObject({ post: { score: 1 }, votes: [{ account: 'voter1', value: 1 }] })
    expect((await sql`select score from comments where id = ${remote}`)[0].score).toBe(0)
    expect((await sql`select 1 from votes where kind = 'comment' and target_id = ${remote}`).length).toBe(0)
    stubChain(['voter1', 'voter2'], ['voter3']); await refreshAwards('post', a)
    stubChain(Array.from({ length: 8 }, (_, i) => `voter-c${i}`)); await refreshAwards('post', b)
  })
  it('lists by top with the viewer\'s own vote and a comment count', async () => {
    const rows = await listPosts(sql`author = 'vote-test' and status = 'published'`, 1, 20, { sort: 'top', me: 'voter2' })
    expect(rows.map(r => r.id)).toEqual([b, a])
    expect(rows[1]).toMatchObject({ score: 1, myVote: 1, commentCount: 1 })
    expect(rows[0].myVote).toBeNull()
    expect((await listPosts(sql`author = 'vote-test' and status = 'published'`, 1, 20, { sort: 'hot' })).length).toBe(2)
  })
})
