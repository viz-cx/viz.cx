import { NextResponse } from 'next/server'
import { getSessionAccount } from '@/lib/session'
import { isAdmin } from '@/lib/communities'
import { rebuildVotes } from '@/lib/award-cache'
// One-off cutover from free votes to on-chain votes; safe to repeat. Re-run
// while `failed` is non-empty.
export async function POST() {
  const account = await getSessionAccount()
  if (!account || !isAdmin(account)) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  return NextResponse.json(await rebuildVotes())
}
