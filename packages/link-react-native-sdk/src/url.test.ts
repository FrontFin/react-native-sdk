import vectors from '../test-vectors/link-url.json'
import { LINK_URLS } from './constants'
import { getOrigin } from './origin'
import type { LinkOptions } from './types'
import { buildLinkUrl, resolveTheme } from './url'

type Vector = {
  id: string
  input: { token: string; clientId: string; options: LinkOptions; colorScheme?: 'light' | 'dark' }
  expected?: string
  expectedError?: boolean
}

describe('buildLinkUrl – shared vectors (U1–U7)', () => {
  it.each((vectors.vectors as Vector[]).map(vector => [vector.id, vector]))('%s', (_id, vector) => {
    const { token, clientId, options, colorScheme } = vector.input
    const build = () => buildLinkUrl(token, clientId, options, colorScheme)
    if (vector.expectedError) {
      expect(build).toThrow('clientId is required')
      return
    }
    expect(build().href).toBe(vector.expected)
  })
})

describe('buildLinkUrl', () => {
  it('reports the origin of the Link page', () => {
    expect(buildLinkUrl('t', 'c', { environment: 'sbx' }, null).origin).toBe(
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
      expect(buildLinkUrl('t', 'c', options, null)).toEqual({
        href: 'https://link.meshpay.com/?token=t&clientId=c',
        origin: 'https://link.meshpay.com'
      })
    }
  )

  it('ignores a removed `linkUrl` option from untyped callers, even a LocalCan tunnel', () => {
    const options = { environment: 'dev', linkUrl: 'https://anything.localcan.dev' } as LinkOptions
    expect(buildLinkUrl('t', 'c', options, null)).toEqual({
      href: 'https://link.dev.meshpay.com/?token=t&clientId=c',
      origin: 'https://link.dev.meshpay.com'
    })
  })

  it('does not forward a `flow` option from untyped callers', () => {
    const options = { flow: { flow: 'fiatOnRamp' } } as unknown as LinkOptions
    expect(buildLinkUrl('t', 'c', options, null).href).toBe(
      'https://link.meshpay.com/?token=t&clientId=c'
    )
  })

  it('rejects a blank token', () => {
    expect(() => buildLinkUrl('  ', 'c', {}, null)).toThrow('token is required')
  })

  it('rejects a non-string clientId from untyped callers', () => {
    expect(() => buildLinkUrl('t', undefined as unknown as string, {}, null)).toThrow(
      'clientId is required'
    )
    expect(() => buildLinkUrl(undefined as unknown as string, 'c', {}, null)).toThrow(
      'token is required'
    )
  })

  it('falls back to prod for an unknown environment from untyped callers', () => {
    const options = { environment: 'local' } as unknown as LinkOptions
    expect(buildLinkUrl('t', 'c', options, null).href).toBe(
      'https://link.meshpay.com/?token=t&clientId=c'
    )
  })

  it('form-encodes values exactly like URLSearchParams', () => {
    const { href } = buildLinkUrl("a b!'()~*", 'c&d=e', { language: 'pt-BR' }, null)
    const expected = new URLSearchParams({ token: "a b!'()~*", clientId: 'c&d=e', lng: 'pt-BR' })
    expect(href).toBe(`https://link.meshpay.com/?${expected.toString()}`)
  })
})

describe('resolveTheme', () => {
  it('passes explicit themes through and resolves system from the device', () => {
    expect(resolveTheme('light', 'dark')).toBe('light')
    expect(resolveTheme('dark', 'light')).toBe('dark')
    expect(resolveTheme('system', 'dark')).toBe('dark')
    expect(resolveTheme('system', 'light')).toBe('light')
    expect(resolveTheme('system', null)).toBe('light')
  })
})
