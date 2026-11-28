import { describe, it, expect, afterAll, beforeAll, vi, afterEach } from 'vitest'
import { sql, ensureSchema } from '../lib/db'
import { findByUrl, karmaOf, listPosts, parseListing } from '../lib/queries'
import { isAdmin, modOf, validateCommunityInput } from '../lib/communities'
import { refreshAwards, storeAwards } from '../lib/award-cache'
import { castVote } from '../lib/votes'

it('parseListing falls back to hot / all time / page 1', () => {
  expect(parseListing({ sort: 'x', t: 'x', page: '-3' })).toEqual({ sort: 'hot', t: 'all', page: 1 })
  expect(parseListing({ sort: 'awarded', t: 'week', page: '2' })).toEqual({ sort: 'awarded', t: 'week', page: 2 })
})
it('validateCommunityInput', () => {
  expect(validateCommunityInput({ name: ' VIZ_dev ', description: 'd' }, true)).toEqual({ name: 'viz_dev', title: 'viz_dev', description: 'd' })
  expect(validateCommunityInput({ name: 'ab' }, true)).toBeNull()
  expect(validateCommunityInput({ name: 'has space' }, true)).toBeNull()
  expect(validateCommunityInput({ title: 'x'.repeat(61) }, false)).toBeNull()
})
it('isAdmin trims the env list', () => { expect(isAdmin('bob', 'alice, bob')).toBe(true); expect(isAdmin('', 'alice,')).toBe(false) })

// Needs a real Postgres, like schema.test.ts.
describe.skipIf(!process.env.DATABASE_URL)('aggregator (db)', () => {
  const U = 'agg-test', C = 'agg_test_c'
  let a: string, b: string, old: string, comment: string
  const mk = async (slug: string, extra: { url?: string; community?: string; age?: string } = {}) => (await sql<{ id: string }[]>`
    insert into posts (author, slug, lang, title, blocks, status, url, community, created_at)
    values (${U}, ${slug}, 'en', ${slug}, ${sql.json({ blocks: [] })}, 'published', ${extra.url ?? null}, ${extra.community ?? null}, now() - ${extra.age ?? '0 days'}::interval)
    returning id`)[0].id
  const cleanup = async () => {
    await sql`delete from votes where account like 'agg-voter%'`
    await sql`delete from comments where author = ${U}`
    await sql`delete from posts where author = ${U}`
    await sql`delete from community_members where community = ${C}`
    await sql`delete from communities where name = ${C}`
  }
  beforeAll(async () => {
    await ensureSchema(); await cleanup()
    await sql`insert into communities (name, title, owner) values (${C}, 'T', 'agg-owner')`
    await sql`insert into community_members (community, account, role) values (${C}, 'agg-mod', 'mod'), (${C}, 'agg-member', 'member')`
    a = await mk('a', { url: 'https://agg.example/x', community: C })
    b = await mk('b', { url: 'https://agg.example/x' })
    old = await mk('old', { age: '40 days' })
    comment = (await sql<{ id: string }[]>`insert into comments (post_id, author, body) values (${a}, ${U}, 'c') returning id`)[0].id
  })
  afterAll(async () => { await cleanup(); await sql.end() })
  afterEach(() => vi.unstubAllGlobals())

  it('modOf: owner and mods yes, members and strangers no', async () => {
    expect(await modOf(C, 'agg-owner')).toBe(true)
    expect(await modOf(C, 'agg-mod')).toBe(true)
    expect(await modOf(C, 'agg-member')).toBe(false)
    expect(await modOf(C, null)).toBe(false)
    expect(await modOf(null, 'agg-owner')).toBe(false)
  })
  it('findByUrl returns the best-voted submission of a link', async () => {
    await castVote('post', b, 'agg-voter1', 1)
    expect((await findByUrl('https://agg.example/x'))?.slug).toBe('b')
    expect(await findByUrl('https://agg.example/none')).toBeNull()
  })
  it('caches award totals from the indexer and ranks by them', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ count: 2, total_viz: 1.5 }) })
    vi.stubGlobal('fetch', fetchMock)
    expect(await refreshAwards('post', a)).toEqual({ count: 2, totalViz: 1.5 })
    expect(decodeURIComponent(String(fetchMock.mock.calls[0][0]))).toContain(`receiver=${U}&memo=viz.cx/@${U}/a`)
    await refreshAwards('comment', comment)
    expect(decodeURIComponent(String(fetchMock.mock.calls[1][0]))).toContain(`memo=viz.cx/@${U}/a#c-${comment}`)
    const mine = sql`author = ${U}`
    expect((await listPosts(mine, 1, 20, { sort: 'awarded' })).map(p => p.slug)[0]).toBe('a')
    expect(await refreshAwards('post', '999999999999')).toBeNull()
  })
  it('hot: 10x the votes is worth two days of freshness', async () => {
    const big = await mk('h-big'), small = await mk('h-small'), stale = await mk('h-stale', { age: '3 days' })
    await sql`update posts set score = 10 where id in ${sql([big, stale])}`
    await sql`update posts set score = 1 where id = ${small}`
    const hot = (await listPosts(sql`author = ${U}`, 1, 20, { sort: 'hot' })).map(p => p.slug).filter(s => s.startsWith('h-'))
    expect(hot).toEqual(['h-big', 'h-small', 'h-stale'])
    const [r] = await sql<{ hot: number; e: number }[]>`select hot, extract(epoch from created_at)::float8 / 172800 as e from posts where id = ${old}`
    expect(r.hot).toBeCloseTo(r.e, 6)
    await sql`delete from posts where id in ${sql([big, small, stale])}`   // keep the karma test's sums clean
  })
  it('a failed award lookup never zeroes the cache', async () => {
    await storeAwards('post', a, { count: 0, totalViz: null })
    expect((await sql`select award_count from posts where id = ${a}`)[0].awardCount).toBe(2)
  })
  it('time window limits top, not new', async () => {
    const mine = sql`author = ${U}`
    expect((await listPosts(mine, 1, 20, { sort: 'top', t: 'week' })).map(p => p.id)).not.toContain(old)
    expect((await listPosts(mine, 1, 20, { sort: 'top', t: 'all' })).map(p => p.id)).toContain(old)
    expect((await listPosts(mine, 1, 20, { sort: 'new', t: 'week' })).map(p => p.id)).toContain(old)
  })
  it('karma sums votes and awards over posts and comments', async () => {
    await castVote('comment', comment, 'agg-voter1', 1)
    expect(await karmaOf(U)).toEqual({ postKarma: 1, commentKarma: 1, awards: 4, awardViz: 3 })
  })
})
