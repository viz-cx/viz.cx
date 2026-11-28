import { describe, it, expect } from 'vitest'
import { dict, t, langHref, isLang } from '../lib/i18n'
describe('i18n', () => {
  it('en and ru have identical key sets', () =>
    expect(Object.keys(dict.en).sort()).toEqual(Object.keys(dict.ru).sort()))
  it('langHref prefixes ru only', () => {
    expect(langHref('en', '/feed')).toBe('/feed')
    expect(langHref('ru', '/feed')).toBe('/ru/feed')
    expect(langHref('ru', '/')).toBe('/ru')
  })
  it('vote arrows state what a click costs, in both languages', () => {
    for (const l of ['en', 'ru'] as const) { expect(t(l, 'vote.upCost')).toContain('1%'); expect(t(l, 'vote.downCost')).toContain('cx.id') }
  })
  it('isLang', () => { expect(isLang('ru')).toBe(true); expect(isLang('de')).toBe(false) })
  it('t falls back to key', () => expect(t('en', 'nav.latest')).not.toBe(''))
})
