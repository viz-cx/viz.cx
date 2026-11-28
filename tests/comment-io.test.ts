import { describe, it, expect } from 'vitest'
import { canDeleteComment, threadOf, validateComment } from '../lib/comment-io'
const id = '42'
describe('validateComment', () => {
  it('accepts trimmed body', () => expect(validateComment({ postId: id, body: '  hi  ' })?.body).toBe('hi'))
  it('accepts a numeric parentId', () => expect(validateComment({ postId: id, body: 'hi', parentId: '7' })?.parentId).toBe('7'))
  it('rejects empty / >2000 chars / bad ids', () => {
    expect(validateComment({ postId: id, body: '  ' })).toBeNull()
    expect(validateComment({ postId: id, body: 'x'.repeat(2001) })).toBeNull()
    expect(validateComment({ postId: 'nope', body: 'hi' })).toBeNull()
    expect(validateComment({ postId: '0'.repeat(24), body: 'hi' })).toBeNull() // old ObjectId shape is no longer an id
    expect(validateComment({ postId: id, body: 'hi', parentId: 'nope' })).toBeNull()
  })
  it('rejects a 19-digit id above int8 max, accepts the max itself', () => {
    expect(validateComment({ postId: '9'.repeat(19), body: 'hi' })).toBeNull()
    expect(validateComment({ postId: '9223372036854775807', body: 'hi' })?.postId).toBe('9223372036854775807')
  })
})

describe('canDeleteComment', () => {
  const local = { author: 'alice', remoteActor: null, postAuthor: 'babin' }
  const remote = { author: 'x@m.example', remoteActor: 'https://m.example/users/x', postAuthor: 'babin' }
  it('the local comment author may', () => expect(canDeleteComment('alice', local, '')).toBe(true))
  it('the post author may, local or remote', () => {
    expect(canDeleteComment('babin', local, '')).toBe(true)
    expect(canDeleteComment('babin', remote, '')).toBe(true)
  })
  it('an admin may', () => expect(canDeleteComment('mod', local, 'mod,other')).toBe(true))
  it('a stranger may not', () => expect(canDeleteComment('eve', local, '')).toBe(false))
  it('a remote actor name colliding with an account does not grant delete', () =>
    expect(canDeleteComment('x@m.example', remote, '')).toBe(false))
})

describe('threadOf', () => {
  const c = (id: string, parentId: string | null, score = 0, deleted = false) =>
    ({ id, parentId, score, ups: score, downs: 0, createdAt: new Date(Number(id) * 1000), deletedAt: deleted ? new Date() : null })
  it('orders siblings best first, then oldest first', () => {
    const t = threadOf([c('1', null), c('2', null, 5), c('3', null)])
    expect(t.get(null)!.map(x => x.id)).toEqual(['2', '1', '3'])
  })
  it('ranks by confidence, not raw score: 9 up 1 down beats a lone upvote', () => {
    const t = threadOf([{ ...c('1', null), ups: 1 }, { ...c('2', null), ups: 9, downs: 1 }])
    expect(t.get(null)!.map(x => x.id)).toEqual(['2', '1'])
  })
  it('keeps a deleted comment only while a live reply hangs off it', () => {
    const t = threadOf([c('1', null, 0, true), c('2', '1', 0, true), c('3', '2'), c('4', null, 0, true), c('5', '4', 0, true)])
    expect(t.get(null)!.map(x => x.id)).toEqual(['1'])
    expect(t.get('1')!.map(x => x.id)).toEqual(['2'])
    expect(t.get('4')).toEqual([])
  })
})
