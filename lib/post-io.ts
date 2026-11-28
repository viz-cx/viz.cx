import { isLang } from './i18n'
import type { EditorDoc, Lang } from './types'
export const TAG = /^[a-zа-яё0-9-]{1,30}$/
// http(s) only: this lands in an href, so javascript:/data: must never pass.
export function normalizeUrl(raw: string): string | null {
  if (raw.length > 2000 || !URL.canParse(raw.trim())) return null
  const u = new URL(raw.trim())
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  // Tracking noise would defeat duplicate-link detection.
  for (const k of [...u.searchParams.keys()]) if (/^(utm_\w+|fbclid|gclid|yclid)$/i.test(k)) u.searchParams.delete(k)
  return u.href
}
export const COMMUNITY_NAME = /^[a-z0-9_]{3,21}$/
export function validatePostInput(body: unknown): { title: string; lang: Lang; tags: string[]; blocks: EditorDoc; status: 'draft' | 'published'; url: string | null; community: string | null } | null {
  if (typeof body !== 'object' || body === null) return null
  const b = body as Record<string, unknown>
  const title = typeof b.title === 'string' ? b.title.trim() : ''
  if (!title || title.length > 150) return null
  if (typeof b.lang !== 'string' || !isLang(b.lang)) return null
  const doc = b.blocks as EditorDoc | undefined
  if (!doc || !Array.isArray(doc.blocks) || doc.blocks.length > 100) return null
  if (JSON.stringify(doc).length > 100_000) return null
  const tags = [...new Set((Array.isArray(b.tags) ? b.tags : [])
    .filter((t): t is string => typeof t === 'string')
    .map(t => t.trim().toLowerCase()).filter(t => TAG.test(t)))].slice(0, 5)
  let url: string | null = null
  if (typeof b.url === 'string' && b.url.trim()) {
    url = normalizeUrl(b.url)
    if (!url) return null
  }
  let community: string | null = null
  if (typeof b.community === 'string' && b.community) {
    if (!COMMUNITY_NAME.test(b.community)) return null
    community = b.community
  }
  const status = b.status === 'published' ? 'published' : 'draft'
  return { title, lang: b.lang, tags, blocks: { blocks: doc.blocks }, status, url, community }
}
