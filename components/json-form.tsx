'use client'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { langHref } from '@/lib/i18n'
import type { Lang } from '@/lib/types'
// Small labelled form that sends its fields as JSON. A `path` in the reply is
// where to go next; otherwise the server page is re-rendered in place.
export default function JsonForm({ url, method = 'POST', fields, submit, lang }: {
  url: string; method?: 'POST' | 'PUT'; submit: string; lang: Lang
  fields: { name: string; label: string; value?: string; long?: boolean }[]
}) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(f => [f.name, f.value ?? ''])))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const router = useRouter()
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null)
    const res = await fetch(url, { method, body: JSON.stringify(values) }).catch(() => null)
    const j = await res?.json().catch(() => null)
    setBusy(false)
    if (!res?.ok) return setErr(j?.error ?? 'failed')
    if (typeof j?.path === 'string') router.push(langHref(lang, j.path)); else router.refresh()
  }
  const cls = 'rounded border border-neutral-700 bg-transparent p-2 text-sm'
  return (
    <form onSubmit={onSubmit} className="flex max-w-md flex-col gap-2">
      {fields.map(f => f.long
        ? <textarea key={f.name} rows={3} aria-label={f.label} placeholder={f.label} value={values[f.name]} onChange={e => setValues(v => ({ ...v, [f.name]: e.target.value }))} className={cls} />
        : <input key={f.name} aria-label={f.label} placeholder={f.label} value={values[f.name]} onChange={e => setValues(v => ({ ...v, [f.name]: e.target.value }))} className={cls} />)}
      {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
      <button disabled={busy} className="self-start rounded bg-white px-3 py-1 text-sm text-black disabled:opacity-50">{busy ? '…' : submit}</button>
    </form>
  )
}
