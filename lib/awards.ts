/** Award memo format (language-independent): the canonical post path with no
 * `lang` segment, so an award to the same post from any locale link counts
 * toward the same total. */
export function awardMemo(post: { author: string; slug: string }, commentId?: string): string {
  return `viz.cx/@${post.author}/${post.slug}${commentId ? `#c-${commentId}` : ''}`
}

// Lives here, not in a 'use client' file: server components call it too.
export const fmtViz = (n: number): string => String(Math.round(n * 1000) / 1000)

// Votes are awards: an upvote awards the author, a downvote awards this account.
export const DOWNVOTE_ACCOUNT = 'cx.id'
export const VOTE_ENERGY_PCT = 1
/** Who receives the award behind a vote; null when that direction does not exist. */
export const voteReceiver = (dir: 1 | -1, author: string): string | null =>
  dir === 1 ? author : author === DOWNVOTE_ACCOUNT ? null : DOWNVOTE_ACCOUNT

export interface AwardTotals { count: number; totalViz: number | null; initiators: string[]; ok: boolean }
const FAILED: AwardTotals = { count: 0, totalViz: null, initiators: [], ok: false }

/** Server-side fetch of one receiver's awards under a memo, from the explorer
 * API. Never throws: a broken/unreachable API must not crash the post page.
 * `ok: false` tells a failed lookup apart from "no awards", so callers never
 * overwrite cached votes with it. `totalViz` is null when the API answered but
 * could not price SHARES. */
export async function fetchAwardTotals(memo: string, receiver: string, fresh = false): Promise<AwardTotals> {
  try {
    const base = process.env.API_BASE ?? 'https://api.viz.cx'
    const url = `${base}/awards?receiver=${encodeURIComponent(receiver)}&memo=${encodeURIComponent(memo)}`
    const res = await fetch(url, fresh ? { cache: 'no-store' } : { next: { revalidate: 60 } })
    if (!res.ok) return FAILED
    const j = await res.json() as { count?: unknown; initiators?: unknown; total_viz?: unknown }
    if (typeof j.count !== 'number' || !Array.isArray(j.initiators) || !j.initiators.every(i => typeof i === 'string')) return FAILED
    return { count: j.count, totalViz: typeof j.total_viz === 'number' ? j.total_viz : null, initiators: j.initiators, ok: true }
  } catch {
    return FAILED
  }
}
