import { NextRequest, NextResponse } from 'next/server'
import { getSessionAccount } from '@/lib/session'
import { rateLimit } from '@/lib/rate-limit'
import { linkPreview } from '@/lib/link-preview'
import { validatePostInput } from '@/lib/post-io'
import { findByUrl } from '@/lib/queries'
import { postPath } from '@/lib/ap-objects'
// Title suggestion + "already submitted" notice for the write form. Login-only
// and rate-limited: it makes the server fetch a URL the caller chose.
export async function GET(req: NextRequest) {
  const account = await getSessionAccount()
  if (!account) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!rateLimit(`preview:${account}`, 20, 60_000)) return NextResponse.json({ error: 'rate limited' }, { status: 429 })
  // Same normalization a submission gets, so the duplicate lookup compares like with like.
  const url = validatePostInput({ title: 'x', lang: 'en', blocks: { blocks: [] }, url: req.nextUrl.searchParams.get('url') ?? '' })?.url
  if (!url) return NextResponse.json({ error: 'invalid url' }, { status: 400 })
  const [dup, pv] = await Promise.all([findByUrl(url), linkPreview(url).catch(() => null)])
  return NextResponse.json({
    title: pv?.title ?? '', description: pv?.description ?? '',
    duplicate: dup ? { path: postPath(dup), title: dup.title } : null,
  })
}
