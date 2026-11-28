import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getSessionAccount } from '@/lib/session'
import { isId } from '@/lib/ids'
import { modOf } from '@/lib/communities'
// Moderator removal detaches the post from the community. It stays the
// author's post on their profile — deleting it outright is theirs (or a site admin's) to do.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ name: string; id: string }> }) {
  const { name, id } = await params
  const account = await getSessionAccount()
  if (!isId(id) || !(await modOf(name, account))) return NextResponse.json({ error: 'not found' }, { status: 404 })
  await sql`update posts set community = null where id = ${id} and community = ${name}`
  return new NextResponse(null, { status: 204 })
}
