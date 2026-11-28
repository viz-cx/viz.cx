// One-time import of every Voice post on VIZ (snapshot served by the explorer's
// GET /voice) into posts/comments. No sync: after `done`, the chain is ignored
// and authors edit on viz.cx. Never announces to the fediverse.
import type { JSONValue, TransactionSql } from 'postgres'
import { sql } from './db'
import { replyParent } from './queries'
import { uniqueSlug } from './slug'
import { normalizeVoice, parseVizUrl, voiceToComment, voiceToPost, type VoiceObj } from './voice'

interface Item { seq: number; block: number; account: string | null; protocol: 'V' | 'VE'; timestamp: string; json: Record<string, unknown> }
export interface ImportReport { posts: number; comments: number; hidden: number; edited: number; skipped: number; cursor: number; done: boolean }
type Tx = TransactionSql<Record<string, never>>

async function fetchPage(after: number): Promise<Item[]> {
  const base = process.env.API_BASE ?? 'https://api.viz.cx'
  const res = await fetch(`${base}/voice?after=${after}&limit=500`, { cache: 'no-store' })
  if (!res.ok) throw new Error(`GET /voice → ${res.status}`)
  const j = await res.json() as { items?: unknown }
  if (!Array.isArray(j.items)) throw new Error('GET /voice: no items')
  return j.items as Item[]
}

// Mongo hands back naive UTC datetimes, so the explorer serializes them without a zone.
const utc = (s: string) => new Date(/(Z|[+-]\d\d:?\d\d)$/i.test(s) ? s : `${s}Z`)

async function rebuild(tx: Tx, account: string, block: number, src: VoiceObj, at: Date) {
  const p = voiceToPost(src)
  if (p) await tx`update posts set title = ${p.title}, blocks = ${tx.json(p.blocks as unknown as JSONValue)}, lang = ${p.lang},
    tags = ${p.tags}::text[], url = ${p.url}, excerpt = ${p.excerpt}, updated_at = ${at}
    where author = ${account} and voice_block = ${block}`
  const body = voiceToComment(src)
  if (body) await tx`update comments set body = ${body} where author = ${account} and voice_block = ${block}`
}

async function applyEvent(tx: Tx, it: Item, at: Date, r: ImportReport) {
  const o = it.json, account = it.account!
  const block = Number(o.b ?? o.block)
  // Events aimed at someone else's object are ignored.
  if ((o.a ?? o.account ?? account) !== account || !Number.isSafeInteger(block)) return void r.skipped++
  const [row] = await tx<{ src: VoiceObj }[]>`select src from voice_src where account = ${account} and block = ${block}`
  if (!row) return void r.skipped++
  const e = o.e ?? o.event
  if (e === 'h') {
    await tx`update posts set deleted_at = ${at} where author = ${account} and voice_block = ${block} and deleted_at is null`
    await tx`update comments set deleted_at = ${at} where author = ${account} and voice_block = ${block} and deleted_at is null`
    return void r.hidden++
  }
  let src: VoiceObj | null = null
  if (e === 'e') src = normalizeVoice(o.d ?? o.data)
  else if (e === 'a') {
    const add = normalizeVoice({ d: o.d ?? o.data })?.d.t
    // Append goes to the end of the text (note) or the title (publication); both are `t`.
    if (typeof add === 'string' && add) src = { ...row.src, d: { ...row.src.d, t: `${typeof row.src.d.t === 'string' ? row.src.d.t : ''}${add}` } }
  }
  if (!src) return void r.skipped++
  await tx`update voice_src set src = ${tx.json(src as unknown as JSONValue)} where account = ${account} and block = ${block}`
  await rebuild(tx, account, block, src, at)
  r.edited++
}

async function applyVoice(tx: Tx, it: Item, at: Date, r: ImportReport) {
  const account = it.account!
  const o = normalizeVoice(it.json)
  if (!o || (o.t !== 't' && o.t !== 'p')) return void r.skipped++   // encrypted or unreadable
  // First op per (account, block) wins: viz:// URLs cannot address a second one.
  const claimed = await tx`insert into voice_src (account, block, src) values (${account}, ${it.block}, ${tx.json(o as unknown as JSONValue)})
    on conflict do nothing returning 1`
  if (!claimed.length) return void r.skipped++
  const ref = parseVizUrl(o.d.r)
  if (ref) {
    const [post] = await tx<{ id: string }[]>`select id from posts where author = ${ref.account} and voice_block = ${ref.block}`
    const [parent] = post ? [] : await tx<{ id: string; postId: string }[]>`select id, post_id from comments where author = ${ref.account} and voice_block = ${ref.block}`
    const body = voiceToComment(o)
    if ((post || parent) && body) {
      await tx`insert into comments (post_id, author, parent_id, body, created_at, voice_block)
        values (${post?.id ?? parent.postId}, ${account}, ${parent ? await replyParent(parent.id) : null}, ${body}, ${at}, ${it.block})`
      return void r.comments++
    }
  }
  // Top-level post, or a reply whose target is not on viz.cx (orphan).
  const p = voiceToPost(o)
  if (!p) return void r.skipped++
  await tx`insert into posts (author, slug, lang, title, blocks, tags, excerpt, status, url, created_at, updated_at, voice_block)
    values (${account}, ${await uniqueSlug(account, p.title)}, ${p.lang}, ${p.title}, ${tx.json(p.blocks as unknown as JSONValue)}, ${p.tags}::text[],
      ${p.excerpt}, 'published', ${p.url}, ${at}, ${at}, ${it.block})`
  r.posts++
}

export async function importVoice(maxPages = 20): Promise<ImportReport> {
  const [st] = await sql<{ seq: string; done: boolean }[]>`insert into voice_import default values
    on conflict (id) do update set id = true returning seq, done`
  const r: ImportReport = { posts: 0, comments: 0, hidden: 0, edited: 0, skipped: 0, cursor: Number(st.seq), done: st.done }
  if (r.done) return r   // one-time: never runs again once finished
  for (let page = 0; page < maxPages; page++) {
    const items = await fetchPage(r.cursor)
    if (!items.length) {
      await sql`update voice_import set done = true`
      r.done = true
      break
    }
    for (const it of items) {
      // One transaction per op, cursor included, so a crash never applies an append twice.
      // replyParent/uniqueSlug read committed rows through the pool, which is all they need.
      await sql.begin(async tx => {
        if (it.account && /^[a-z0-9.-]{2,25}$/.test(it.account) && it.json && typeof it.json === 'object') {
          const at = utc(it.timestamp)
          await (it.protocol === 'VE' ? applyEvent : applyVoice)(tx as unknown as Tx, it, at, r)
        } else r.skipped++
        await tx`update voice_import set seq = ${it.seq}`
      })
      r.cursor = it.seq
    }
  }
  return r
}
