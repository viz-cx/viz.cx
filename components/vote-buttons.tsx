'use client'
import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { wif as toWif } from '@viz-cx/core'
import { useWallet } from '@/lib/wallet'
import { t, langHref } from '@/lib/i18n'
import type { Lang } from '@/lib/types'
import { VOTE_ENERGY_PCT, voteReceiver } from '@/lib/awards'
import { awardAccount, syncAwards } from '@/lib/award-broadcast'
import { maybeSent } from '@/lib/broadcast-confirm'

// A vote is an on-chain award: up to the author, down to the tech account. It
// cannot be undone or flipped, so both arrows lock once this account has voted.
// `author: null` (a fediverse comment: no VIZ account) shows the score only.
export default function VoteButtons({ kind, id, score, myVote, lang, row = false, author, memo }: {
  kind: 'post' | 'comment'; id: string; score: number; myVote: number | null; lang: Lang; row?: boolean
  author: string | null; memo: string
}) {
  const { account, keyFor } = useWallet()
  const router = useRouter()
  const [state, setState] = useState({ score, mine: myVote ?? 0 })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const sent = useRef(false)   // a double-click must not spend energy twice

  async function vote(dir: 1 | -1, receiver: string) {
    if (account === null) { router.push(langHref(lang, '/login')); return }
    if (sent.current || state.mine !== 0) return
    sent.current = true
    const prev = state
    setBusy(true); setErr(null); setState({ score: prev.score + dir, mine: dir })
    try {
      const key = await keyFor(account)
      if (!key) throw new Error('wallet key unavailable')
      await awardAccount(toWif(key), account, receiver, VOTE_ENERGY_PCT, memo)
      syncAwards({ kind, id }, () => router.refresh())
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'failed')
      // Sent but unconfirmed: it may well be on chain, so stay locked (a retry
      // would spend twice) and let the server's re-read settle the real state.
      if (maybeSent(e)) syncAwards({ kind, id }, () => router.refresh())
      else { sent.current = false; setState(prev) }
    } finally { setBusy(false) }
  }
  const btn = (dir: 1 | -1) => {
    const receiver = author === null || account === author ? null : voteReceiver(dir, author)
    return receiver && (
      <button type="button" onClick={() => vote(dir, receiver)} disabled={busy || state.mine !== 0}
        aria-label={t(lang, dir === 1 ? 'vote.up' : 'vote.down')} title={t(lang, dir === 1 ? 'vote.upCost' : 'vote.downCost')} aria-pressed={state.mine === dir}
        className={`px-1 leading-none ${state.mine === dir ? (dir === 1 ? 'text-orange-400' : 'text-sky-400') : 'opacity-50 enabled:hover:opacity-100'}`}>
        {dir === 1 ? '▲' : '▼'}
      </button>
    )
  }
  return (
    <div className={`flex shrink-0 items-center text-xs ${row ? 'gap-1' : 'w-8 flex-col gap-0.5'}`}>
      {btn(1)}<span className="tabular-nums font-semibold">{state.score}</span>{btn(-1)}
      {err && <span role="alert" className="text-red-400">{err}</span>}
    </div>
  )
}
