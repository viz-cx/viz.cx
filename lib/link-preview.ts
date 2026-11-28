// Server-side fetch of a user-supplied URL, so every hop is treated as hostile:
// public addresses only, default ports only, capped size, capped time.
import http from 'node:http'
import https from 'node:https'
import dns from 'node:dns'
import net from 'node:net'
import { randomUUID } from 'node:crypto'
import { writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

const PRIVATE = new net.BlockList()
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) PRIVATE.addSubnet(a, p, 'ipv4')
for (const [a, p] of [['::', 128], ['::1', 128], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) PRIVATE.addSubnet(a, p, 'ipv6')
export function isPublicIp(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)
  if (mapped) return isPublicIp(mapped[1])
  if (/^::ffff:/i.test(ip)) return false   // hex-form v4-mapped: not worth decoding, never legitimate here
  const family = net.isIP(ip)
  return family !== 0 && !PRIVATE.check(ip, family === 4 ? 'ipv4' : 'ipv6')
}

// http(s), default port, no credentials, and not a private IP literal.
export function checkTarget(raw: string): URL | null {
  if (!URL.canParse(raw)) return null
  const u = new URL(raw)
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  if (u.port || u.username || u.password) return null
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (net.isIP(host) && !isPublicIp(host)) return null
  return u
}

// The socket connects to exactly the addresses vetted here, so a DNS answer
// that changes between check and connect (rebinding) cannot reach inside.
const safeLookup = ((hostname: string, options: dns.LookupOptions, cb: (err: Error | null, address?: unknown, family?: number) => void) => {
  dns.lookup(hostname, { all: true }, (err, addrs) => {
    if (err) return cb(err)
    if (!addrs.length || !addrs.every(a => isPublicIp(a.address))) return cb(new Error('blocked address'))
    if (options.all) cb(null, addrs)
    else cb(null, addrs[0].address, addrs[0].family)
  })
}) as unknown as net.LookupFunction

type Fetched = { status: number; headers: http.IncomingHttpHeaders; body: Buffer; url: URL }
const getOnce = (u: URL, maxBytes: number, truncate: boolean, signal: AbortSignal) => new Promise<Fetched>((resolve, reject) => {
  const req = (u.protocol === 'https:' ? https : http).get(u, {
    lookup: safeLookup, signal, agent: false,
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; LinkPreviewBot/1.0)', accept: '*/*', 'accept-encoding': 'identity' },
  }, res => {
    const done = (body: Buffer) => resolve({ status: res.statusCode ?? 0, headers: res.headers, body, url: u })
    if ((res.statusCode ?? 0) >= 300 && (res.statusCode ?? 0) < 400) { res.destroy(); return done(Buffer.alloc(0)) }
    const chunks: Buffer[] = []; let n = 0
    res.on('data', (c: Buffer) => {
      n += c.length; chunks.push(c)
      if (n > maxBytes) { res.destroy(); if (truncate) done(Buffer.concat(chunks)); else reject(new Error('too large')) }
    })
    res.on('end', () => done(Buffer.concat(chunks)))
    res.on('error', reject)
  })
  req.on('error', reject)
})

export async function fetchSafe(raw: string, opts: { maxBytes: number; truncate?: boolean; signal: AbortSignal }): Promise<Fetched> {
  let cur = raw
  for (let hop = 0; hop < 4; hop++) {
    const u = checkTarget(cur)
    if (!u) throw new Error('blocked url')
    const r = await getOnce(u, opts.maxBytes, opts.truncate ?? false, opts.signal)
    const loc = r.headers.location
    if (r.status >= 300 && r.status < 400 && loc && URL.canParse(loc, u)) { cur = new URL(loc, u).href; continue }
    return r
  }
  throw new Error('too many redirects')
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const clean = (s: string | undefined, max: number): string => {
  const t = (s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m
    const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  }).replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max - 1) + '…' : t
}
function metaOf(html: string, ...keys: string[]): string | undefined {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? []
  for (const key of keys) for (const tag of tags) {
    if (/\b(?:property|name)\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1]?.toLowerCase() !== key) continue
    const m = /\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)
    const v = m?.[1] ?? m?.[2] ?? m?.[3]
    if (v) return v
  }
}
export type Preview = { title: string; description: string; image: string | null }
// Plain strings out; callers render them as text, never as HTML.
export function parsePreview(html: string, base: URL): Preview {
  const img = metaOf(html, 'og:image', 'og:image:url', 'twitter:image')
  const abs = img && URL.canParse(clean(img, 2000), base) ? checkTarget(new URL(clean(img, 2000), base).href) : null
  return {
    title: clean(metaOf(html, 'og:title', 'twitter:title') ?? /<title[^>]*>([^<]*)/i.exec(html)?.[1], 150),
    description: clean(metaOf(html, 'og:description', 'description', 'twitter:description'), 200),
    image: abs?.href ?? null,
  }
}

export async function linkPreview(raw: string, timeoutMs = 4000): Promise<Preview | null> {
  const r = await fetchSafe(raw, { maxBytes: 512 * 1024, truncate: true, signal: AbortSignal.timeout(timeoutMs) })
  const type = String(r.headers['content-type'] ?? '')
  if (r.status !== 200 || !/html/i.test(type)) return null
  const head = r.body.toString('latin1', 0, 4096)
  const charset = /charset=["']?([\w-]+)/i.exec(type)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ?? 'utf-8'
  let html: string
  try { html = new TextDecoder(charset).decode(r.body) } catch { html = r.body.toString('utf8') }
  return parsePreview(html, r.url)
}

// The bytes get served from our own origin, so trust the magic number, not the header.
export function imageExt(b: Buffer): string | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return '.jpg'
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return '.png'
  if (b.subarray(0, 4).toString('latin1') === 'GIF8') return '.gif'
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return '.webp'
  return null
}
// Copies a remote thumbnail into MEDIA_DIR (CSP only allows same-origin images). Returns its /media path.
export async function saveRemoteImage(raw: string, timeoutMs = 4000): Promise<string | null> {
  const r = await fetchSafe(raw, { maxBytes: 2 * 1024 * 1024, signal: AbortSignal.timeout(timeoutMs) })
  const ext = r.status === 200 ? imageExt(r.body) : null
  if (!ext) return null
  const dir = process.env.MEDIA_DIR ?? './media'
  await mkdir(dir, { recursive: true })
  const name = randomUUID() + ext
  await writeFile(path.join(dir, name), r.body)
  return `/media/${name}`
}
