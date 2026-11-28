import { describe, it, expect, afterAll, beforeAll } from 'vitest'
import { sql, ensureSchema } from '../lib/db'
import { castVote, validateVote, wilson } from '../lib/votes'
import { listPosts } from '../lib/queries'

describe('validateVote', () => {
  it('accepts only post/comment, a numeric id and -1/0/1', () => {
    expect(validateVote({ kind: 'post', id: '1', value: 1 })).toEqual({ kind: 'post', id: '1', value: 1 })
    expect(validateVote({ kind: 'posts', id: '1', value: 1 })).toBeNull()
    expect(validateVote({ kind: 'post', id: '1; drop', value: 1 })).toBeNull()
    expect(validateVote({ kind: 'post', id: '1', value: 2 })).toBeNull()
  })
})

it('wilson: no votes is 0, more evidence beats a lone upvote, downs pull it down', () => {
  expect(wilson(0, 0)).toBe(0)
  expect(wilson(9, 1)).toBeGreaterThan(wilson(1, 0))
  expect(wilson(10, 0)).toBeGreaterThan(wilson(10, 5))
  expect(wilson(1, 0)).toBeCloseTo(0.378, 2)
})

// Needs a real Postgres, like schema.test.ts.
describe.skipIf(!process.env.DATABASE_URL)('votes', () => {
  let a: string, b: string, draft: string
  const mk = async (slug: string, status = 'published') => (await sql<{ id: string }[]>`
    insert into posts (author, slug, lang, title, blocks, status) values ('vote-test', ${slug + Date.now()}, 'en', 't', ${sql.json({ blocks: [] })}, ${status}) returning id`)[0].id
  beforeAll(async () => { await ensureSchema(); a = await mk('a'); b = await mk('b'); draft = await mk('d', 'draft') })
  afterAll(async () => {
    await sql`delete from votes where account like 'voter%'`
    await sql`delete from posts where author = 'vote-test'`
    await sql.end()
  })

  it('counts one vote per account, lets it flip and clear', async () => {
    expect(await castVote('post', a, 'voter1', 1)).toBe(1)
    expect(await castVote('post', a, 'voter1', 1)).toBe(1)
    expect(await castVote('post', a, 'voter2', 1)).toBe(2)
    expect(await castVote('post', a, 'voter1', -1)).toBe(0)
    expect(await castVote('post', a, 'voter1', 0)).toBe(1)
  })
  it('keeps the score exact under concurrent voters', async () => {
    await Promise.all(Array.from({ length: 8 }, (_, i) => castVote('post', b, `voter-c${i}`, 1)))
    expect((await sql`select score from posts where id = ${b}`)[0].score).toBe(8)
  })
  it('refuses drafts and missing targets', async () => {
    expect(await castVote('post', draft, 'voter1', 1)).toBeNull()
    expect(await castVote('comment', '999999999999', 'voter1', 1)).toBeNull()
  })
  it('lists by top with the viewer\'s own vote and a comment count', async () => {
    const rows = await listPosts(sql`author = 'vote-test' and status = 'published'`, 1, 20, { sort: 'top', me: 'voter2' })
    expect(rows.map(r => r.id)).toEqual([b, a])
    expect(rows[1]).toMatchObject({ score: 1, myVote: 1, commentCount: 0 })
    expect(rows[0].myVote).toBeNull()
    expect((await listPosts(sql`author = 'vote-test' and status = 'published'`, 1, 20, { sort: 'hot' })).length).toBe(2)
  })
})
