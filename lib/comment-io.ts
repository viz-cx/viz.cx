import { isId } from './ids'
import { wilson } from './votes'
export function validateComment(input: unknown): { postId: string; body: string; parentId?: string } | null {
  if (typeof input !== 'object' || input === null) return null
  const b = input as Record<string, unknown>
  if (!isId(b.postId)) return null
  const body = typeof b.body === 'string' ? b.body.trim() : ''
  if (!body || body.length > 2000) return null
  if (b.parentId !== undefined && !isId(b.parentId)) return null
  return { postId: b.postId, body, ...(b.parentId ? { parentId: b.parentId } : {}) }
}
// Delete rights: the local author of the comment, the author of the post it
// sits under, or an admin. `author` on a remote comment is just handle text, so
// it must never grant anything — remoteActor being set is the discriminator.
export const canDeleteComment = (
  account: string,
  c: { author: string; remoteActor: string | null; postAuthor: string },
  admins = process.env.ADMIN_ACCOUNTS ?? '',
): boolean =>
  (c.remoteActor === null && c.author === account) ||
  c.postAuthor === account ||
  admins.split(',').map(s => s.trim()).filter(Boolean).includes(account)

// Children grouped under their parent id, best first (oldest first among
// equals). A deleted comment stays only while a live reply still hangs off it,
// so a thread keeps its shape; dead branches are dropped whole.
export function threadOf<C extends { id: string; parentId: string | null; ups: number; downs: number; createdAt: Date; deletedAt: Date | null }>(all: C[]): Map<string | null, C[]> {
  const by = new Map<string | null, C[]>()
  for (const c of all) by.set(c.parentId, [...(by.get(c.parentId) ?? []), c])
  const live = (c: C): boolean => c.deletedAt === null || (by.get(c.id) ?? []).some(live)
  for (const [k, list] of by) by.set(k, list.filter(live).sort((a, b) => wilson(b.ups, b.downs) - wilson(a.ups, a.downs) || a.createdAt.getTime() - b.createdAt.getTime()))
  return by
}
