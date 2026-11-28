import { sql } from './db'
import { isId } from './ids'

export type VoteKind = 'post' | 'comment'
export function validateVote(input: unknown): { kind: VoteKind; id: string; value: -1 | 0 | 1 } | null {
  if (typeof input !== 'object' || input === null) return null
  const b = input as Record<string, unknown>
  if (b.kind !== 'post' && b.kind !== 'comment') return null
  if (!isId(b.id)) return null
  if (b.value !== -1 && b.value !== 0 && b.value !== 1) return null
  return { kind: b.kind, id: b.id, value: b.value }
}

// One vote per account per target; 0 clears it. Returns the new score, or null
// when the target is not votable (missing, deleted, or an unpublished post).
export async function castVote(kind: VoteKind, id: string, account: string, value: -1 | 0 | 1): Promise<number | null> {
  return sql.begin(async tx => {
    // Row lock first: concurrent voters queue here, so each recount below sees
    // every earlier vote and the stored score cannot drift from the votes table.
    // A no-op UPDATE rather than SELECT ... FOR UPDATE: it takes the table's
    // write lock up front. Upgrading to it later deadlocks against the boot-time
    // DDL in ensureSchema, i.e. a vote cast during a deploy would fail.
    const [target] = kind === 'post'
      ? await tx`update posts set score = score where id = ${id} and status = 'published' and deleted_at is null returning id`
      : await tx`update comments set score = score where id = ${id} and deleted_at is null returning id`
    if (!target) return null
    if (value === 0) await tx`delete from votes where kind = ${kind} and target_id = ${id} and account = ${account}`
    else await tx`insert into votes (kind, target_id, account, value) values (${kind}, ${id}, ${account}, ${value})
      on conflict (kind, target_id, account) do update set value = excluded.value`
    const [{ score }] = await tx<{ score: number }[]>`
      update ${tx(kind === 'post' ? 'posts' : 'comments')}
      set score = (select coalesce(sum(value), 0) from votes where kind = ${kind} and target_id = ${id})
      where id = ${id} returning score`
    return score
  })
}

// Reddit's "best": lower bound of the Wilson interval on the upvote share at
// 80% confidence, so 9 up / 1 down outranks a lone upvote.
export function wilson(ups: number, downs: number): number {
  const n = ups + downs
  if (n === 0) return 0
  const z = 1.2816, p = ups / n
  return (p + z * z / (2 * n) - z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n)) / (1 + z * z / n)
}
