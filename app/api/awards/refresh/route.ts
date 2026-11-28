import { NextRequest, NextResponse } from 'next/server'
import { getSessionAccount } from '@/lib/session'
import { rateLimit } from '@/lib/rate-limit'
import { validateTarget } from '@/lib/votes'
import { refreshAwards } from '@/lib/award-cache'
// Called after a vote or award is broadcast. The client supplies only which
// target to re-read; votes and totals always come from the chain indexer.
export async function POST(req: NextRequest) {
  const account = await getSessionAccount()
  if (!account) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!rateLimit(`award-refresh:${account}`, 120, 60_000)) return NextResponse.json({ error: 'rate limited' }, { status: 429 })
  const v = validateTarget(await req.json().catch(() => null))
  if (!v) return NextResponse.json({ error: 'invalid target' }, { status: 400 })
  const totals = await refreshAwards(v.kind, v.id)
  if (totals === 'unavailable') return NextResponse.json({ error: 'indexer unavailable' }, { status: 503 })
  if (!totals) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json(totals)
}
