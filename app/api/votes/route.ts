import { NextRequest, NextResponse } from 'next/server'
import { getSessionAccount } from '@/lib/session'
import { rateLimit } from '@/lib/rate-limit'
import { castVote, validateVote } from '@/lib/votes'
export async function POST(req: NextRequest) {
  const account = await getSessionAccount()
  if (!account) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!rateLimit(`vote:${account}`, 60, 60_000)) return NextResponse.json({ error: 'rate limited' }, { status: 429 })
  const v = validateVote(await req.json().catch(() => null))
  if (!v) return NextResponse.json({ error: 'invalid vote' }, { status: 400 })
  const score = await castVote(v.kind, v.id, account, v.value)
  if (score === null) return NextResponse.json({ error: 'not found' }, { status: 404 })
  return NextResponse.json({ score })
}
