import { NextRequest, NextResponse } from 'next/server'
import { getSessionAccount } from '@/lib/session'
import { rateLimit } from '@/lib/rate-limit'
import { validateVote } from '@/lib/votes'
import { refreshAwards } from '@/lib/award-cache'
// Called by the award button after a broadcast. The client supplies only which
// target to re-read; the totals themselves always come from the chain indexer.
export async function POST(req: NextRequest) {
  const account = await getSessionAccount()
  if (!account) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!rateLimit(`award-refresh:${account}`, 30, 60_000)) return NextResponse.json({ error: 'rate limited' }, { status: 429 })
  const body = await req.json().catch(() => null)
  const v = validateVote({ ...(typeof body === 'object' && body ? body : {}), value: 0 })   // same {kind, id} shape as a vote
  if (!v) return NextResponse.json({ error: 'invalid target' }, { status: 400 })
  const totals = await refreshAwards(v.kind, v.id)
  if (!totals) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json(totals)
}
