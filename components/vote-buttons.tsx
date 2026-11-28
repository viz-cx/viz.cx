'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { t, langHref } from '@/lib/i18n'
import type { Lang } from '@/lib/types'
export default function VoteButtons({ kind, id, score, myVote, lang, row = false }: { kind: 'post' | 'comment'; id: string; score: number; myVote: number | null; lang: Lang; row?: boolean }) {
  const [state, setState] = useState({ score, mine: myVote ?? 0 })
  const router = useRouter()
  async function vote(dir: 1 | -1) {
    const prev = state
    const value = prev.mine === dir ? 0 : dir   // clicking the active arrow clears the vote
    setState({ score: prev.score - prev.mine + value, mine: value })
    const res = await fetch('/api/votes', { method: 'POST', body: JSON.stringify({ kind, id, value }) }).catch(() => null)
    if (res?.status === 401) { router.push(langHref(lang, '/login')); return }
    if (!res?.ok) { setState(prev); return }
    setState({ score: (await res.json()).score, mine: value })
  }
  const btn = (dir: 1 | -1) => (
    <button type="button" onClick={() => vote(dir)} aria-label={t(lang, dir === 1 ? 'vote.up' : 'vote.down')} aria-pressed={state.mine === dir}
      className={`px-1 leading-none ${state.mine === dir ? (dir === 1 ? 'text-orange-400' : 'text-sky-400') : 'opacity-50 hover:opacity-100'}`}>
      {dir === 1 ? '▲' : '▼'}
    </button>
  )
  return (
    <div className={`flex shrink-0 items-center text-xs ${row ? 'gap-1' : 'w-8 flex-col gap-0.5'}`}>
      {btn(1)}<span className="tabular-nums font-semibold">{state.score}</span>{btn(-1)}
    </div>
  )
}
