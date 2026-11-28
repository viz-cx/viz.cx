'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
// One request, then re-render the server page (or go somewhere else).
export default function ActionButton({ url, method, body, label, confirmText, redirectTo, loginHref, className = 'text-xs opacity-60 hover:opacity-100' }: {
  url: string; method: 'POST' | 'DELETE'; body?: unknown; label: string
  confirmText?: string; redirectTo?: string; loginHref?: string; className?: string
}) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const router = useRouter()
  async function run() {
    if (confirmText && !window.confirm(confirmText)) return
    setBusy(true); setErr(null)
    const res = await fetch(url, { method, body: JSON.stringify(body ?? {}) }).catch(() => null)
    setBusy(false)
    if (res?.status === 401 && loginHref) return router.push(loginHref)
    if (!res?.ok) return setErr((await res?.json().catch(() => null))?.error ?? 'failed')
    if (redirectTo) router.push(redirectTo); else router.refresh()
  }
  return <button type="button" onClick={run} disabled={busy} className={className}>{label}{err && <span role="alert" className="ml-2 text-red-400">{err}</span>}</button>
}
