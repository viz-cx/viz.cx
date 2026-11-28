import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getSessionAccount } from '@/lib/session'
import { rateLimit } from '@/lib/rate-limit'
import { validateCommunityInput } from '@/lib/communities'
export async function POST(req: NextRequest) {
  const account = await getSessionAccount()
  if (!account) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const v = validateCommunityInput(await req.json().catch(() => null), true)
  if (!v) return NextResponse.json({ error: 'name: 3–21 of a-z 0-9 _; title ≤ 60; description ≤ 500' }, { status: 400 })
  if (!rateLimit(`community:${account}`, 3, 3600_000)) return NextResponse.json({ error: 'rate limited' }, { status: 429 })
  const created = await sql.begin(async tx => {
    const rows = await tx`insert into communities (name, title, description, owner) values (${v.name}, ${v.title}, ${v.description}, ${account})
      on conflict (name) do nothing returning name`
    if (rows.length) await tx`insert into community_members (community, account, role) values (${v.name}, ${account}, 'mod')`
    return rows.length > 0
  })
  if (!created) return NextResponse.json({ error: 'name taken' }, { status: 409 })
  return NextResponse.json({ path: `/c/${v.name}` })
}
