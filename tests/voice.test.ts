import { describe, it, expect, afterAll, afterEach, beforeAll, vi } from 'vitest'
import { mdToBlocks, normalizeVoice, parseVizUrl, voiceToComment, voiceToPost, type VoiceObj } from '../lib/voice'

const v = (o: unknown) => normalizeVoice(o) as VoiceObj

it('parseVizUrl reads viz://@account/block/ and rejects anything else', () => {
  expect(parseVizUrl('viz://@on1x/81541900/')).toEqual({ account: 'on1x', block: 81541900 })
  expect(parseVizUrl('viz://@on1x/81541900')).toEqual({ account: 'on1x', block: 81541900 })
  expect(parseVizUrl('viz://@june/36280535/publication//')).toEqual({ account: 'june', block: 36280535 })   // seen on chain
  expect(parseVizUrl('https://x/@a/1/')).toBeNull()
  expect(parseVizUrl('viz://@A!/1/')).toBeNull()
  expect(parseVizUrl(42)).toBeNull()
})

it('normalizeVoice folds long names and rejects encrypted objects', () => {
  expect(normalizeVoice({ type: 'p', data: { title: 'T', markdown: 'm', reply: 'viz://@a/1/' } }))
    .toEqual({ t: 'p', d: { t: 'T', m: 'm', r: 'viz://@a/1/' } })
  expect(normalizeVoice({ p: 0, d: { t: 'x' } })?.t).toBe('t')
  expect(normalizeVoice({ t: 'text', d: { t: 'x' } })?.t).toBe('t')   // seen on chain
  expect(normalizeVoice({ t: 'e', d: 'U2FsdGVkX1...' })).toBeNull()
  expect(normalizeVoice(null)).toBeNull()
  // The Voice client stores text entity-encoded; decode once, keep unknown entities.
  expect(normalizeVoice({ d: { t: 'a &#x28;b&#x29; &#95; &mdash; &bogus;' } })?.d.t).toBe('a (b) _ — &bogus;')
  expect(normalizeVoice({ d: { t: 'x&&#x23;x26;y &#x23;ru' } })?.d.t).toBe('x&y #ru')   // double-encoded on chain
})

it('voiceToPost: a note becomes paragraphs with an escaped, clipped first-line title', () => {
  const p = voiceToPost(v({ d: { t: `${'a'.repeat(100)}\nsecond <b>line</b>\n\nnext https://ex.com/x?a=1&b=2 #Viz #viz #tag_x` } }))!
  expect(p.title).toBe('a'.repeat(79) + '…')
  expect(p.blocks.blocks).toHaveLength(2)
  expect(p.blocks.blocks[0].data.text).toBe(`${'a'.repeat(100)}<br />second &lt;b&gt;line&lt;/b&gt;`)
  expect(p.blocks.blocks[1].data.text).toContain('<a href="https://ex.com/x?a=1&amp;b=2">')
  expect(p.tags).toEqual(['viz'])   // deduped; tag_x fails the tag regex
  expect(p.lang).toBe('en')
  expect(p.excerpt).toContain('aaa')
})

it('voiceToPost: share url is normalised, a share-only note is a link post, Cyrillic is ru', () => {
  const p = voiceToPost(v({ d: { t: 'Привет мир #вайз', s: 'https://ex.com/?utm_source=x&id=1' } }))!
  expect(p.url).toBe('https://ex.com/?id=1')
  expect(p.lang).toBe('ru')
  expect(p.tags).toEqual(['вайз'])
  const link = voiceToPost(v({ d: { s: 'https://ex.com/a' } }))!
  expect(link.title).toBe('https://ex.com/a')
  expect(link.blocks.blocks).toEqual([])
  expect(voiceToPost(v({ d: { s: 'javascript:alert(1)' } }))).toBeNull()
  expect(voiceToPost(v({ d: { t: '' } }))).toBeNull()
})

it('voiceToPost: a publication uses its title, markdown and description', () => {
  const p = voiceToPost(v({ t: 'p', d: { t: 'Title', m: '# Head\ntext **b**', d: 'Short desc', i: 'https://img/x.png' } }))!
  expect(p.title).toBe('Title')
  expect(p.excerpt).toBe('Short desc')
  expect(p.blocks.blocks.map(b => b.type)).toEqual(['header', 'paragraph'])
  expect(voiceToPost(v({ t: 'p', d: { t: 'x'.repeat(200), m: '' } }))!.title).toHaveLength(150)
})

it('mdToBlocks: headers, quotes, lists, image links, inline marks', () => {
  const b = mdToBlocks('# H1\n### H3\n> q1\n> q2\n\n* a\n* b\n1. one\n![alt](https://i/x.png)\nsee [link](https://e.com) `c` _i_ **b**\n<script>\n\n***\nx ![p](https://i/y.png)')
  expect(b.map(x => x.type)).toEqual(['header', 'header', 'quote', 'list', 'list', 'paragraph', 'paragraph', 'delimiter', 'paragraph'])
  expect(b[8].data.text).toBe('x <a href="https://i/y.png">p</a>')
  expect(b[0].data.level).toBe(2)
  expect(b[1].data.level).toBe(4)
  expect(b[2].data.text).toBe('q1<br>q2')
  expect(b[3].data).toMatchObject({ style: 'unordered', items: [{ content: 'a' }, { content: 'b' }] })
  expect(b[4].data.style).toBe('ordered')
  expect(b[5].data.text).toBe('<a href="https://i/x.png">alt</a>')
  expect(b[6].data.text).toBe('see <a href="https://e.com">link</a> <code>c</code> <i>i</i> <b>b</b><br>&lt;script&gt;')
})

it('voiceToComment: plain text for notes and publications, null for empty or encrypted', () => {
  expect(voiceToComment(v({ d: { t: 'hi', s: 'https://e.com' } }))).toBe('hi\n\nhttps://e.com')
  expect(voiceToComment(v({ t: 'p', d: { t: 'T', m: 'body' } }))).toBe('T\n\nbody')
  expect(voiceToComment(v({ d: { t: ' ' } }))).toBeNull()
})

// Needs a real Postgres, like schema.test.ts.
describe.skipIf(!process.env.DATABASE_URL)('importVoice', () => {
  let sql: typeof import('../lib/db').sql
  let importVoice: typeof import('../lib/voice-import').importVoice
  const A = 'voice-a', B = 'voice-b'
  const ts = (n: number) => `2020-01-0${n}T10:00:00`
  const items = [
    { seq: 100_000_00, block: 100, account: A, protocol: 'V', timestamp: ts(1), json: { p: 0, d: { t: 'first note' } } },
    { seq: 100_000_01, block: 100, account: A, protocol: 'V', timestamp: ts(1), json: { d: { t: 'same block, loses' } } },
    { seq: 101_000_00, block: 101, account: B, protocol: 'V', timestamp: ts(2), json: { d: { t: 'reply', r: `viz://@${A}/100/` } } },
    { seq: 102_000_00, block: 102, account: A, protocol: 'V', timestamp: ts(3), json: { d: { t: 'reply to reply', r: `viz://@${B}/101/` } } },
    { seq: 103_000_00, block: 103, account: B, protocol: 'V', timestamp: ts(4), json: { d: { t: 'orphan', r: 'viz://@nobody/5/' } } },
    { seq: 104_000_00, block: 104, account: A, protocol: 'V', timestamp: ts(5), json: { t: 'p', d: { t: 'Pub', m: 'old' } } },
    { seq: 105_000_00, block: 105, account: A, protocol: 'V', timestamp: ts(6), json: { t: 'e', d: 'xx' } },
    { seq: 106_000_00, block: 106, account: B, protocol: 'V', timestamp: ts(7), json: { d: { t: 'to hide' } } },
    { seq: 107_000_00, block: 107, account: A, protocol: 'VE', timestamp: ts(8), json: { e: 'e', b: 104, d: { t: 'p', d: { t: 'Pub v2', m: 'new' } } } },
    { seq: 107_000_01, block: 107, account: A, protocol: 'VE', timestamp: ts(8), json: { e: 'a', b: 104, d: { t: '!' } } },
    { seq: 108_000_00, block: 108, account: B, protocol: 'VE', timestamp: ts(9), json: { e: 'h', b: 106 } },
    { seq: 108_000_01, block: 108, account: B, protocol: 'VE', timestamp: ts(9), json: { e: 'h', a: A, b: 100 } },   // not B's post
  ]
  const serve = (pageSize: number) => vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const after = Number(new URL(url).searchParams.get('after'))
    return new Response(JSON.stringify({ items: items.filter(i => i.seq > after).slice(0, pageSize) }))
  }))
  const clean = async () => {
    await sql`delete from comments where author in (${A}, ${B})`
    await sql`delete from posts where author in (${A}, ${B})`
    await sql`delete from voice_src where account in (${A}, ${B})`
    await sql`delete from voice_import`
  }
  beforeAll(async () => {
    const db = await import('../lib/db')
    sql = db.sql
    await db.ensureSchema()
    importVoice = (await import('../lib/voice-import')).importVoice
    await clean()
  })
  afterAll(async () => { await clean(); await sql.end() })
  afterEach(() => vi.unstubAllGlobals())

  it('imports posts, threads replies, applies edits and hides, and is one-time', async () => {
    serve(5)
    const first = await importVoice(1)
    expect(first).toMatchObject({ done: false, cursor: 103_000_00 })
    const rest = await importVoice(20)
    expect(rest.done).toBe(true)
    const total = { posts: first.posts + rest.posts, comments: first.comments + rest.comments, hidden: rest.hidden, edited: rest.edited }
    expect(total).toEqual({ posts: 4, comments: 2, hidden: 1, edited: 2 })

    const posts = await sql<{ author: string; title: string; createdAt: Date; deletedAt: Date | null; voiceBlock: string }[]>`
      select author, title, created_at, deleted_at, voice_block from posts where author in (${A}, ${B}) order by voice_block`
    expect(posts.map(p => [p.author, p.title, p.deletedAt !== null])).toEqual([
      [A, 'first note', false], [B, 'orphan', false], [A, 'Pub v2!', false], [B, 'to hide', true],
    ])
    expect(posts[0].createdAt.toISOString()).toBe('2020-01-01T10:00:00.000Z')

    const [c1, c2] = await sql<{ id: string; postId: string; parentId: string | null; body: string }[]>`
      select id, post_id, parent_id, body from comments where author in (${A}, ${B}) order by voice_block`
    expect(c1).toMatchObject({ body: 'reply', parentId: null })
    expect(c2).toMatchObject({ body: 'reply to reply', parentId: c1.id, postId: c1.postId })

    // Done: a re-run touches nothing even if the feed changed.
    const again = await importVoice(20)
    expect(again).toMatchObject({ done: true, posts: 0, comments: 0 })
    expect((await sql`select count(*)::int as n from posts where author in (${A}, ${B})`)[0].n).toBe(4)
  })
})
