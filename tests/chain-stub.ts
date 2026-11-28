import { vi } from 'vitest'
// Stubs the explorer /awards API per receiver: `up` answers the author's call,
// `down` the cx.id call. null = that call fails with a 500.
export const stubChain = (up: string[] | null, down: string[] | null = [], viz: number | null = 1) => {
  const mock = vi.fn(async (url: string | URL) => {
    const list = String(url).includes('receiver=cx.id') ? down : up
    return list ? { ok: true, json: async () => ({ count: list.length, initiators: list, total_viz: viz }) } : { ok: false, json: async () => ({}) }
  })
  vi.stubGlobal('fetch', mock)
  return mock
}
