import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getSessionAccount } from '@/lib/session'
import { rateLimit } from '@/lib/rate-limit'
import { isOwner } from '@/lib/communities'
type Ctx = { params: Promise<{ name: string }> }
// No `account` in the body: the caller joins/leaves. With one: the owner
// promotes that account to moderator (POST) or demotes it (DELETE).
async function setup(req: NextRequest, { params }: Ctx) {
  const { name } = await params
  const me = await getSessionAccount()
  if (!me) return { err: NextResponse.json({ error: 'unauthorized' }, { status: 401 }) }
  if (!rateLimit(`member:${me}`, 30, 60_000)) return { err: NextResponse.json({ error: 'rate limited' }, { status: 429 }) }
  const [c] = await sql<{ owner: string }[]>`select owner from communities where name = ${name}`
  if (!c) return { err: NextResponse.json({ error: 'not found' }, { status: 404 }) }
  const body = await req.json().catch(() => null) as { account?: unknown } | null
  const raw = typeof body?.account === 'string' ? body.account.trim().replace(/^@/, '').toLowerCase() : ''
  if (raw && !(await isOwner(name, me))) return { err: NextResponse.json({ error: 'owner only' }, { status: 403 }) }
  return { name, me, target: raw || null, owner: c.owner }
}
export async function POST(req: NextRequest, ctx: Ctx) {
  const s = await setup(req, ctx)
  if ('err' in s) return s.err
  if (s.target) {
    // Only accounts that have logged in here: catches typos, and a mod has to be able to log in anyway.
    if (!(await sql`select 1 from profiles where account = ${s.target}`).length) return NextResponse.json({ error: 'no such account on viz.cx' }, { status: 400 })
    await sql`insert into community_members (community, account, role) values (${s.name}, ${s.target}, 'mod')
      on conflict (community, account) do update set role = 'mod'`
  } else {
    await sql`insert into community_members (community, account) values (${s.name}, ${s.me}) on conflict do nothing`
  }
  return NextResponse.json({})
}
export async function DELETE(req: NextRequest, ctx: Ctx) {
  const s = await setup(req, ctx)
  if ('err' in s) return s.err
  if (s.target) await sql`update community_members set role = 'member' where community = ${s.name} and account = ${s.target}`
  else if (s.me === s.owner) return NextResponse.json({ error: 'the owner cannot leave' }, { status: 400 })
  else await sql`delete from community_members where community = ${s.name} and account = ${s.me}`
  return NextResponse.json({})
}
