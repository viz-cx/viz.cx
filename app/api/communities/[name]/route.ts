import { NextRequest, NextResponse } from 'next/server'
import { sql } from '@/lib/db'
import { getSessionAccount } from '@/lib/session'
import { modOf, validateCommunityInput } from '@/lib/communities'
export async function PUT(req: NextRequest, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params
  const account = await getSessionAccount()
  if (!(await modOf(name, account))) return NextResponse.json({ error: 'not found' }, { status: 404 })
  const v = validateCommunityInput(await req.json().catch(() => null), false)
  if (!v || !v.title) return NextResponse.json({ error: 'title ≤ 60; description ≤ 500' }, { status: 400 })
  await sql`update communities set title = ${v.title}, description = ${v.description} where name = ${name}`
  return NextResponse.json({})
}
