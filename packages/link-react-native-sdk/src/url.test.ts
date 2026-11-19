import vectors from '../test-vectors/link-url.json'
import { LINK_URLS } from './constants'
import { getOrigin } from './origin'
import type { LinkOptions } from './types'
import { buildLinkUrl } from './url'

type Vector = {
  id: string
  input: { token: string; clientId: string; options: LinkOptions }
  expected?: string
  expectedError?: boolean
}

describe('buildLinkUrl – shared vectors (U1–U7)', () => {
  it.each((vectors.vectors as Vector[]).map(vector => [vector.id, vector]))('%s', (_id, vector) => {
    const { token, clientId, options } = vector.input
    const build = () => buildLinkUrl(token, clientId, options)
    if (vector.expectedError) {
      expect(build).toThrow('clientId is required')
      return
    }
    expect(build().href).toBe(vector.expected)
  })
})

describe('buildLinkUrl', () => {
  it('reports the origin of the Link page', () => {
    expect(buildLinkUrl('t', 'c', { environment: 'sbx' }).origin).toBe(
      'https://link.sbx.meshpay.com'
    )
  })

  // buildLinkUrl uses each LINK_URLS entry as both the URL base and the trusted origin.
  it.each(Object.entries(LINK_URLS))('keeps the %s Link URL a bare origin', (_, url) => {
    expect(getOrigin(url)).toBe(url)
  })

  it.each(['staging', 'constructor', '__proto__', 'toString'])(
    'falls back to prod for an unknown environment from untyped callers (%s)',
    environment => {
      const options = { environment } as unknown as LinkOptions
      expect(buildLinkUrl('t', 'c', options)).toEqual({
        href: 'https://link.meshpay.com/?token=t&clientId=c',
        origin: 'https://link.meshpay.com'
      })
    }
  )

  it('ignores a removed `linkUrl` option from untyped callers, even a LocalCan tunnel', () => {
    const options = { environment: 'dev', linkUrl: 'https://anything.localcan.dev' } as LinkOptions
    expect(buildLinkUrl('t', 'c', options)).toEqual({
      href: 'https://link.dev.meshpay.com/?token=t&clientId=c',
      origin: 'https://link.dev.meshpay.com'
    })
  })

  it('does not forward a `flow` option from untyped callers', () => {
    const options = { flow: { flow: 'fiatOnRamp' } } as unknown as LinkOptions
    expect(buildLinkUrl('t', 'c', options).href).toBe(
      'https://link.meshpay.com/?token=t&clientId=c'
    )
  })

  it('rejects a blank token', () => {
    expect(() => buildLinkUrl('  ', 'c', {})).toThrow('token is required')
  })

  it('rejects a non-string clientId from untyped callers', () => {
    expect(() => buildLinkUrl('t', undefined as unknown as string, {})).toThrow(
      'clientId is required'
    )
    expect(() => buildLinkUrl(undefined as unknown as string, 'c', {})).toThrow('token is required')
  })

  it('falls back to prod for an unknown environment from untyped callers', () => {
    const options = { environment: 'local' } as unknown as LinkOptions
    expect(buildLinkUrl('t', 'c', options).href).toBe(
      'https://link.meshpay.com/?token=t&clientId=c'
    )
  })

  it('form-encodes values exactly like URLSearchParams', () => {
    const { href } = buildLinkUrl("a b!'()~*", 'c&d=e', { language: 'pt-BR' })
    const expected = new URLSearchParams({ token: "a b!'()~*", clientId: 'c&d=e', lng: 'pt-BR' })
    expect(href).toBe(`https://link.meshpay.com/?${expected.toString()}`)
  })
})

describe('buildLinkUrl – theme', () => {
  it.each([
    ['system', 'th=system'],
    ['light', 'th=light'],
    ['dark', 'th=dark']
  ] as const)('sends %s to Link as-is', (theme, param) => {
    expect(buildLinkUrl('t', 'c', { theme }).href).toBe(
      `https://link.meshpay.com/?token=t&clientId=c&${param}`
    )
  })

  it('sends no th when the theme is omitted', () => {
    expect(buildLinkUrl('t', 'c', {}).href).toBe('https://link.meshpay.com/?token=t&clientId=c')
  })
})
