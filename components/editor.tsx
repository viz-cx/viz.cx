'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import type EditorJS from '@editorjs/editorjs'
import type { Lang } from '@/lib/types'
import { t, langHref } from '@/lib/i18n'

export default function Editor({ lang: uiLang, initial, communities = [] }: { lang: Lang; initial?: { title?: string; url?: string; community?: string }; communities?: string[] }) {
  const holder = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorJS | null>(null)
  const [title, setTitle] = useState(initial?.title ?? ''); const [tags, setTags] = useState('')
  const [url, setUrl] = useState(initial?.url ?? '')
  const [community, setCommunity] = useState(initial?.community ?? '')
  const [dup, setDup] = useState<{ path: string; title: string } | null>(null)
  // Suggest the page's own title and flag a link someone already posted. Never blocks submitting.
  async function checkUrl() {
    setDup(null)
    if (!url.trim()) return
    const r = await fetch(`/api/link-preview?url=${encodeURIComponent(url.trim())}`).then(r => r.ok ? r.json() : null).catch(() => null)
    if (!r) return
    if (r.title) setTitle(cur => cur || r.title)
    setDup(r.duplicate)
  }
  const [postLang, setPostLang] = useState<Lang>(uiLang)
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false)
  const router = useRouter()
  useEffect(() => {
    let dead = false
    ;(async () => {
      const [{ default: EditorJS }, { default: Header }, { default: List }, { default: ImageTool }, { default: Quote }, { default: Code }, { default: Delimiter }, { default: Embed }] =
        await Promise.all([import('@editorjs/editorjs'), import('@editorjs/header'), import('@editorjs/list'), import('@editorjs/image'), import('@editorjs/quote'), import('@editorjs/code'), import('@editorjs/delimiter'), import('@editorjs/embed')])
      if (dead || !holder.current) return
      editor.current = new EditorJS({
        holder: holder.current,
        tools: { header: Header, list: List, quote: Quote, code: Code, delimiter: Delimiter, embed: Embed,
          image: { class: ImageTool, config: { endpoints: { byFile: '/api/upload' }, field: 'image' } } },
      })
    })()
    return () => { dead = true; editor.current?.destroy?.(); editor.current = null }
  }, [])
  // `busy` drives the disabled attribute, but it is React state: two clicks in
  // one tick both read the old value. The ref is the actual lock.
  const inflight = useRef(false)
  async function save(status: 'draft' | 'published') {
    if (inflight.current) return
    inflight.current = true
    setBusy(true); setErr(null)
    try {
      const blocks = await editor.current!.save()
      const res = await fetch('/api/posts', { method: 'POST', body: JSON.stringify({ title, url, community, lang: postLang, tags: tags.split(','), blocks, status }) })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error ?? 'save failed')
      router.push(status === 'published' ? langHref(postLang, `/@${j.author}/${j.slug}`) : langHref(uiLang, `/@${j.author}`))
    // Deliberately not a `finally`: on success the post exists and router.push
    // is still in flight, so unlocking would re-arm the button for the whole
    // client-side navigation — that is what duplicated posts.
    } catch (e) { setErr(e instanceof Error ? e.message : 'failed'); inflight.current = false; setBusy(false) }
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">{(['en', 'ru'] as Lang[]).map(l =>
        <button key={l} onClick={() => setPostLang(l)} className={`rounded border px-3 py-1 ${postLang === l ? 'border-white' : 'border-neutral-700 opacity-60'}`}>{l.toUpperCase()}</button>)}
      </div>
      <input value={title} onChange={e => setTitle(e.target.value)} placeholder={t(uiLang, 'write.title')} className="bg-transparent text-2xl font-bold outline-none" />
      <input type="url" value={url} onChange={e => setUrl(e.target.value)} onBlur={checkUrl} placeholder={t(uiLang, 'write.url')} aria-label={t(uiLang, 'write.url')} className="rounded border border-neutral-700 bg-transparent p-2" />
      {dup && <p className="text-sm text-amber-300">{t(uiLang, 'write.duplicate')} <a href={dup.path} target="_blank" rel="noopener" className="underline">{dup.title}</a></p>}
      {communities.length > 0 && (
        <select value={community} onChange={e => setCommunity(e.target.value)} aria-label={t(uiLang, 'nav.communities')} className="rounded border border-neutral-700 bg-neutral-950 p-2">
          <option value="">{t(uiLang, 'write.community')}</option>
          {communities.map(c => <option key={c} value={c}>c/{c}</option>)}
        </select>
      )}
      <div ref={holder} className="min-h-[200px] rounded border border-dashed border-neutral-700 p-3" />
      <input value={tags} onChange={e => setTags(e.target.value)} placeholder={t(uiLang, 'write.tags')} className="rounded border border-neutral-700 bg-transparent p-2" />
      {err && <p className="text-sm text-red-400">{err}</p>}
      <div className="flex gap-2">
        <button disabled={busy || !title} onClick={() => save('published')} className="rounded bg-white px-4 py-2 text-black disabled:opacity-50">{t(uiLang, 'write.publish')}</button>
        <button disabled={busy || !title} onClick={() => save('draft')} className="rounded border border-neutral-700 px-4 py-2">{t(uiLang, 'write.draft')}</button>
      </div>
    </div>
  )
}
