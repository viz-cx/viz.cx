import { isId } from './ids'
import { DOWNVOTE_ACCOUNT, type AwardTotals } from './awards'

export type VoteKind = 'post' | 'comment'
export function validateTarget(input: unknown): { kind: VoteKind; id: string } | null {
  if (typeof input !== 'object' || input === null) return null
  const b = input as Record<string, unknown>
  if (b.kind !== 'post' && b.kind !== 'comment') return null
  if (!isId(b.id)) return null
  return { kind: b.kind, id: b.id }
}

// Turns the chain's two awarder lists (to the author, to DOWNVOTE_ACCOUNT) into
// one vote per account. Self-awards do not count, and an account that awarded
// both ways cancels itself out. An item authored by DOWNVOTE_ACCOUNT has one
// receiver for both directions, so every award to it is an upvote.
export function tallyVotes(up: string[], down: string[], author: string): { ups: string[]; downs: string[] } {
  const u = new Set(up), d = new Set(author === DOWNVOTE_ACCOUNT ? [] : down)
  u.delete(author); d.delete(author)
  return { ups: [...u].filter(a => !d.has(a)), downs: [...d].filter(a => !u.has(a)) }
}

// Whether a post view should re-sync the cached votes: the chain shows a voter
// or a total the cache lacks. A downvote moves no author-side number, so the
// voter tally is compared too. `down` is null when the author is DOWNVOTE_ACCOUNT.
export function needsRefresh(post: { author: string; awardCount: number; awardViz: number; ups: number; downs: number }, up: AwardTotals, down: AwardTotals | null): boolean {
  if (!up.ok || (down && !down.ok)) return false
  const { ups, downs } = tallyVotes(up.initiators, down?.initiators ?? [], post.author)
  return up.count !== post.awardCount || (up.totalViz !== null && up.totalViz !== post.awardViz) || ups.length !== post.ups || downs.length !== post.downs
}

// Reddit's "best": lower bound of the Wilson interval on the upvote share at
// 80% confidence, so 9 up / 1 down outranks a lone upvote.
export function wilson(ups: number, downs: number): number {
  const n = ups + downs
  if (n === 0) return 0
  const z = 1.2816, p = ups / n
  return (p + z * z / (2 * n) - z * Math.sqrt((p * (1 - p) + z * z / (4 * n)) / n)) / (1 + z * z / n)
}
