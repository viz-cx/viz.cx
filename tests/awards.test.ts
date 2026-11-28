import { describe, it, expect, vi, afterEach } from 'vitest'
import { awardMemo, fetchAwardTotals, voteReceiver } from '../lib/awards'

it('memo is language-independent canonical path', () =>
  expect(awardMemo({ author: 'alice', slug: 'moy-post' })).toBe('viz.cx/@alice/moy-post'))

it('voteReceiver: up goes to the author, down to cx.id, and cx.id itself cannot be downvoted', () => {
  expect(voteReceiver(1, 'alice')).toBe('alice')
  expect(voteReceiver(-1, 'alice')).toBe('cx.id')
  expect(voteReceiver(-1, 'cx.id')).toBeNull()
})

const mockFetch = (body: unknown, ok = true) =>
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok, json: async () => body }))

afterEach(() => vi.unstubAllGlobals())

describe('fetchAwardTotals', () => {
  it('maps total_viz (snake_case wire) to totalViz (camelCase)', async () => {
    mockFetch({ count: 3, initiators: ['bob', 'carol'], total_viz: 12.5 })
    expect(await fetchAwardTotals('viz.cx/@alice/moy-post', 'alice')).toEqual({ count: 3, totalViz: 12.5, initiators: ['bob', 'carol'], ok: true })
  })

  it('passes through total_viz: null (the endpoint\'s current always-null state)', async () => {
    mockFetch({ count: 2, initiators: ['bob'], total_viz: null })
    expect(await fetchAwardTotals('viz.cx/@alice/moy-post', 'alice')).toEqual({ count: 2, totalViz: null, initiators: ['bob'], ok: true })
  })

  it('returns zeros on a non-2xx response instead of throwing', async () => {
    mockFetch({}, false)
    expect(await fetchAwardTotals('memo', 'alice')).toEqual({ count: 0, totalViz: null, initiators: [], ok: false })
  })

  it('returns zeros on a network error instead of throwing', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')))
    expect(await fetchAwardTotals('memo', 'alice')).toEqual({ count: 0, totalViz: null, initiators: [], ok: false })
  })

  it('returns zeros on malformed JSON shape instead of throwing', async () => {
    mockFetch({ oops: true })
    expect(await fetchAwardTotals('memo', 'alice')).toEqual({ count: 0, totalViz: null, initiators: [], ok: false })
  })

  it('ok is false when initiators is missing or holds a non-string', async () => {
    mockFetch({ count: 1, total_viz: 1, initiators: ['a', 7] })
    expect((await fetchAwardTotals('m', 'alice')).ok).toBe(false)
    mockFetch({ count: 1, total_viz: 1 })
    expect((await fetchAwardTotals('m', 'alice')).ok).toBe(false)
  })
})
