import { describe, it, expect } from 'vitest'
import { checkTarget, fetchSafe, imageExt, isPublicIp, parsePreview } from '../lib/link-preview'

describe('SSRF guard', () => {
  it('rejects private, loopback, link-local and mapped addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1',
      '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'not-an-ip']) expect(isPublicIp(ip), ip).toBe(false)
    for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700:4700::1111', '::ffff:8.8.8.8']) expect(isPublicIp(ip), ip).toBe(true)
  })
  it('rejects non-http schemes, ports, credentials and private literals', () => {
    for (const u of ['file:///etc/passwd', 'ftp://example.com/', 'http://example.com:8080/', 'http://u:p@example.com/',
      'http://127.0.0.1/', 'http://[::1]/', 'http://169.254.169.254/latest/meta-data', 'nope']) expect(checkTarget(u), u).toBeNull()
    expect(checkTarget('https://example.com/a')?.hostname).toBe('example.com')
  })
  it('refuses a hostname that resolves to loopback', async () => {
    await expect(fetchSafe('http://localhost/', { maxBytes: 1000, signal: AbortSignal.timeout(3000) })).rejects.toThrow()
  })
})

describe('parsePreview', () => {
  const base = new URL('https://example.com/a/b')
  it('prefers og tags, decodes entities, resolves a relative image', () => {
    const html = `<title>Plain</title><meta property="og:title" content="Tom &amp; Jerry &#8212; x">
      <meta content='Desc  here' name=description><meta property="og:image" content="/img/p.png">`
    expect(parsePreview(html, base)).toEqual({ title: 'Tom & Jerry — x', description: 'Desc here', image: 'https://example.com/img/p.png' })
  })
  it('falls back to <title> and drops an image pointing inside', () => {
    const p = parsePreview('<title> Hello\n world </title><meta property="og:image" content="http://127.0.0.1/x.png">', base)
    expect(p).toEqual({ title: 'Hello world', description: '', image: null })
  })
  it('caps the title at the post title limit', () => expect(parsePreview(`<title>${'x'.repeat(400)}</title>`, base).title.length).toBe(150))
})

it('imageExt goes by magic bytes', () => {
  expect(imageExt(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('.jpg')
  expect(imageExt(Buffer.from('GIF89a'))).toBe('.gif')
  expect(imageExt(Buffer.from('<svg onload=alert(1)>'))).toBeNull()
})
