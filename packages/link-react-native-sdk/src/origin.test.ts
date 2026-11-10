import { getOrigin, getScheme, isFromLinkOrigin } from './origin'

describe('getScheme', () => {
  it('returns the lower-cased scheme', () => {
    expect(getScheme('HTTPS://x.example')).toBe('https')
    expect(getScheme('metamask://wc')).toBe('metamask')
    expect(getScheme('about:blank')).toBe('about')
  })

  it('rejects URLs without a scheme or with whitespace', () => {
    expect(getScheme('x.example/path')).toBeUndefined()
    expect(getScheme('https://x.example/a b')).toBeUndefined()
  })
})

describe('getOrigin', () => {
  it.each([
    ['https://link.meshpay.com/deposit?x=1', 'https://link.meshpay.com'],
    ['https://Link.MeshPay.com:443', 'https://link.meshpay.com'],
    ['http://localhost:80/', 'http://localhost'],
    ['https://abc.localcan.dev:8443/x', 'https://abc.localcan.dev:8443'],
    ['https://x.example#frag', 'https://x.example']
  ])('%s → %s', (url, origin) => {
    expect(getOrigin(url)).toBe(origin)
  })

  it.each([
    ['credentials', 'https://user@x.example/'],
    ['no authority', 'about:blank'],
    ['empty host', 'https:///path'],
    ['invalid host', 'https://x_y!.example/'],
    ['whitespace', 'https://x.example /'],
    ['no scheme', '//x.example/']
  ])('rejects %s', (_label, url) => {
    expect(getOrigin(url)).toBeUndefined()
  })
})

describe('isFromLinkOrigin', () => {
  it('matches only the session origin', () => {
    expect(isFromLinkOrigin('https://link.meshpay.com/deposit', 'https://link.meshpay.com')).toBe(
      true
    )
    expect(isFromLinkOrigin('https://LINK.meshpay.com:443/', 'https://link.meshpay.com')).toBe(true)
    expect(isFromLinkOrigin('https://evil.example/', 'https://link.meshpay.com')).toBe(false)
    expect(isFromLinkOrigin(undefined, 'https://link.meshpay.com')).toBe(false)
  })
})
