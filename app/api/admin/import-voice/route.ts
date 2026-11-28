import { NextResponse } from 'next/server'
import { getSessionAccount } from '@/lib/session'
import { isAdmin } from '@/lib/communities'
import { importVoice } from '@/lib/voice-import'
// One-time Voice import: re-run until `done: true`, after which it is a no-op.
// Remove this route (and the voice_src table) once the import is verified.
export async function POST() {
  const account = await getSessionAccount()
  if (!account || !isAdmin(account)) return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  return NextResponse.json(await importVoice(20))
}
