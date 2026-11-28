// Pure converters for the one-time Voice ("V" protocol) import, lib/voice-import.ts.
// Spec: github.com/VIZ-Blockchain/Free-Speech-Project specification.md
import { escapeHtml } from './render'
import { sanitizeDoc } from './sanitize'
import { excerptOf } from './excerpt'
import { normalizeUrl, TAG } from './post-io'
import type { EditorBlock, EditorDoc, Lang } from './types'

// Voice object with long attribute names folded to short ones. `t`: 't' note, 'p' publication, 'e' encrypted.
export interface VoiceObj { t: string; d: Record<string, unknown> }
const TYPES: Record<string, string> = { text: 't', publication: 'p', encoded: 'e' }
const LONG: Record<string, string> = { text: 't', title: 't', markdown: 'm', description: 'd', image: 'i', reply: 'r', share: 's', beneficiaries: 'b' }
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown) => typeof v === 'string' ? v.trim() : ''
const clip = (s: string, n: number) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s
const firstLine = (s: string) => s.split('\n').find(l => l.trim())?.trim() ?? ''
// The Voice client stores text entity-encoded (`&#x28;` for `(`), sometimes twice
// (`&&#x23;x26;` for `&`): decode to a fixed point so our own escaping is the only one.
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', mdash: '—', ndash: '–', laquo: '«', raquo: '»', hellip: '…' }
const decodeOnce = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
  const n = e[0] !== '#' ? NaN : e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))
  return e[0] === '#' ? (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m) : NAMED[e.toLowerCase()] ?? m
})
const decode = (s: string) => {
  for (let i = 0; i < 3; i++) { const next = decodeOnce(s); if (next === s) break; s = next }
  return s
}

/** null for anything unreadable, including encrypted objects (their `d` is a string). */
export function normalizeVoice(o: unknown): VoiceObj | null {
  if (!isObj(o)) return null
  const raw = o.d ?? o.data
  if (!isObj(raw)) return null
  const d: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(raw)) d[LONG[k] ?? k] = typeof v === 'string' ? decode(v) : v
  const t = String(o.t ?? o.type ?? 't')
  return { t: TYPES[t] ?? t, d }
}

export function parseVizUrl(s: unknown): { account: string; block: number } | null {
  const m = typeof s === 'string' ? /^viz:\/\/@([a-z0-9.-]{2,25})\/(\d{1,12})(?:\/.*)?$/.exec(s.trim()) : null
  return m ? { account: m[1], block: Number(m[2]) } : null
}

const inline = (s: string) => escapeHtml(s)
  .replace(/`([^`]+)`/g, '<code>$1</code>')
  .replace(/!?\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
  .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
  .replace(/(^|[\s(])[*_]([^*_\s][^*_]*?)[*_](?=$|[\s.,!?:;)])/g, '$1<i>$2</i>')
const autolink = (html: string) => html.replace(/(^|\s|<br>)(https?:\/\/[^\s<]+)/g, '$1<a href="$2">$2</a>')

/** Line-based voice markdown → Editor.js blocks. Unsanitized: callers run sanitizeDoc. */
export function mdToBlocks(md: string): EditorBlock[] {
  const out: EditorBlock[] = []
  let text: { type: 'paragraph' | 'quote'; lines: string[] } | null = null
  let list: { style: 'ordered' | 'unordered'; items: string[] } | null = null
  const flush = () => {
    if (text) out.push(text.type === 'quote'
      ? { type: 'quote', data: { text: text.lines.map(inline).join('<br>'), caption: '', alignment: 'left' } }
      : { type: 'paragraph', data: { text: text.lines.map(inline).join('<br>') } })
    if (list) out.push({ type: 'list', data: { style: list.style, meta: {}, items: list.items.map(c => ({ content: inline(c), meta: {}, items: [] })) } })
    text = null; list = null
  }
  for (const raw of md.replace(/\r/g, '').split('\n')) {
    const line = raw.trim()
    let m: RegExpExecArray | null
    if (!line) flush()
    else if (/^(\*{3,}|-{3,}|_{3,})$/.test(line)) { flush(); out.push({ type: 'delimiter', data: {} }) }
    else if ((m = /^(#{1,6})\s+(.*)$/.exec(line))) { flush(); out.push({ type: 'header', data: { text: inline(m[2]), level: Math.min(m[1].length + 1, 4) } }) }
    // shortcut: images become links (CSP img-src 'self' blocks hot-links); upgrade: saveRemoteImage pass over publications.
    else if ((m = /^!\[([^\]]*)\]\((https?:\/\/\S+?)\)$/.exec(line))) { flush(); out.push({ type: 'paragraph', data: { text: `<a href="${escapeHtml(m[2])}">${escapeHtml(m[1] || m[2])}</a>` } }) }
    else if ((m = /^(?:([*-])|\d+\.)\s+(.*)$/.exec(line))) {
      const style = m[1] ? 'unordered' : 'ordered'
      if (text || (list && list.style !== style)) flush()
      list ??= { style, items: [] }
      list.items.push(m[2])
    } else {
      const type = line.startsWith('>') ? 'quote' : 'paragraph'
      if (list || (text && text.type !== type)) flush()
      text ??= { type, lines: [] }
      text.lines.push(type === 'quote' ? line.replace(/^>\s?/, '') : line)
    }
  }
  flush()
  return out
}

function hashtags(s: string): string[] {
  const tags = [...s.matchAll(/(?:^|[^\p{L}\p{N}_#])#([\p{L}\p{N}_-]+)/gu)].map(m => m[1].toLowerCase()).filter(t => TAG.test(t))
  return [...new Set(tags)].slice(0, 5)
}

export interface VoicePost { title: string; blocks: EditorDoc; lang: Lang; tags: string[]; url: string | null; excerpt: string }
export function voiceToPost(o: VoiceObj): VoicePost | null {
  const { d } = o
  const url = str(d.s) ? normalizeUrl(str(d.s)) : null
  let title: string, blocks: EditorBlock[], source: string, excerpt = ''
  if (o.t === 't') {
    const text = str(d.t)
    if (!text && !url) return null
    title = clip(firstLine(text) || url!, 80)
    blocks = text ? text.split(/\n\s*\n/).map(c => ({ type: 'paragraph', data: { text: autolink(escapeHtml(c.trim()).replace(/\n/g, '<br>')) } })) : []
    source = text
  } else if (o.t === 'p') {
    const md = str(d.m)
    title = str(d.t) || clip(firstLine(md), 80)
    if (!title) return null
    blocks = mdToBlocks(md)
    source = `${title}\n${md}`
    excerpt = clip(str(d.d), 200)
  } else return null
  const doc = sanitizeDoc({ blocks })
  return {
    title: clip(title, 150), blocks: doc, url, tags: hashtags(source), excerpt: excerpt || excerptOf(doc),
    lang: /[а-яё]/i.test(source) ? 'ru' : 'en',
  }
}

/** Plain-text comment body for a Voice reply; null when there is nothing to show. */
export function voiceToComment(o: VoiceObj): string | null {
  const { d } = o
  const body = o.t === 't' ? [str(d.t), str(d.s)] : o.t === 'p' ? [str(d.t), str(d.m)] : []
  return body.filter(Boolean).join('\n\n') || null
}
