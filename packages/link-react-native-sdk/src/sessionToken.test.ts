import { decodeBase64Url, readTokenTheme } from './sessionToken'

// base64url of {"v":1,"c":"abc123","th":"LINK_THEME_DARK","exp":1795000000}
const DARK = 'eyJ2IjoxLCJjIjoiYWJjMTIzIiwidGgiOiJMSU5LX1RIRU1FX0RBUksiLCJleHAiOjE3OTUwMDAwMDB9'
// {"v":1,"c":"abc123","th":"LINK_THEME_LIGHT"}
const LIGHT = 'eyJ2IjoxLCJjIjoiYWJjMTIzIiwidGgiOiJMSU5LX1RIRU1FX0xJR0hUIn0'
// {"v":1,"c":"ü?>~","th":"LINK_THEME_DARK"}: uses `_` and multi-byte UTF-8.
const DARK_URL_SAFE = 'eyJ2IjoxLCJjIjoiw7w_Pn4iLCJ0aCI6IkxJTktfVEhFTUVfREFSSyJ9'

const pad = (token: string) => token + '='.repeat((4 - (token.length % 4)) % 4)

describe('readTokenTheme', () => {
  it.each([
    ['a dark envelope', DARK, 'dark'],
    ['a light envelope', LIGHT, 'light'],
    ['a padded envelope', pad(LIGHT), 'light'],
    ['an envelope using the URL-safe alphabet', DARK_URL_SAFE, 'dark'],
    // Padded standard base64 of {"v":1,"c":"ü?>~","th":"LINK_THEME_LIGHT"}: uses `/`.
    [
      'a padded standard base64 envelope',
      'eyJ2IjoxLCJjIjoiw7w/Pn4iLCJ0aCI6IkxJTktfVEhFTUVfTElHSFQifQ==',
      'light'
    ],
    // {"v":1,"c":"abc123","th":"LINK_THEME_UNSPECIFIED"}
    [
      'LINK_THEME_UNSPECIFIED',
      'eyJ2IjoxLCJjIjoiYWJjMTIzIiwidGgiOiJMSU5LX1RIRU1FX1VOU1BFQ0lGSUVEIn0',
      undefined
    ],
    // {"v":1,"c":"abc123"}
    ['a missing th', 'eyJ2IjoxLCJjIjoiYWJjMTIzIn0', undefined],
    // {"v":"1","c":"abc123","th":"LINK_THEME_DARK"}
    ['a string v', 'eyJ2IjoiMSIsImMiOiJhYmMxMjMiLCJ0aCI6IkxJTktfVEhFTUVfREFSSyJ9', undefined],
    // {"v":true,"c":"abc123","th":"LINK_THEME_DARK"}
    ['a boolean v', 'eyJ2Ijp0cnVlLCJjIjoiYWJjMTIzIiwidGgiOiJMSU5LX1RIRU1FX0RBUksifQ', undefined],
    // {"v":1,"c":"","th":"LINK_THEME_DARK"}
    ['an empty c', 'eyJ2IjoxLCJjIjoiIiwidGgiOiJMSU5LX1RIRU1FX0RBUksifQ', undefined],
    // {"v":1,"th":"LINK_THEME_DARK"}
    ['a missing c', 'eyJ2IjoxLCJ0aCI6IkxJTktfVEhFTUVfREFSSyJ9', undefined],
    ['a JSON array', 'WzFd', undefined],
    ['JSON null', 'bnVsbA', undefined],
    ['malformed JSON', 'e25vdCBqc29u', undefined],
    ['a raw (legacy) token', 'tok_123', undefined],
    ['a raw token that is not base64', 'tok.123!', undefined],
    ['a truncated envelope', DARK.slice(0, 21), undefined],
    ['an empty token', '', undefined]
  ])('reads %s', (_name, token, expected) => {
    expect(readTokenTheme(token)).toBe(expected)
  })
})

describe('decodeBase64Url', () => {
  it('decodes like Buffer', () => {
    for (const text of ['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar', 'ü€😀']) {
      expect(decodeBase64Url(Buffer.from(text).toString('base64url'))).toBe(text)
    }
  })

  it('rejects input that is not base64', () => {
    expect(decodeBase64Url('a')).toBeUndefined()
    expect(decodeBase64Url('ab=c')).toBeUndefined()
    expect(decodeBase64Url('ab c')).toBeUndefined()
    // 0xFF on its own is not UTF-8.
    expect(decodeBase64Url('_w')).toBeUndefined()
  })
})
