import { resolveNativeTheme } from './theme'

// base64url of {"v":1,"c":"abc123","th":"LINK_THEME_DARK","exp":1795000000}
const DARK_TOKEN =
  'eyJ2IjoxLCJjIjoiYWJjMTIzIiwidGgiOiJMSU5LX1RIRU1FX0RBUksiLCJleHAiOjE3OTUwMDAwMDB9'
// {"v":1,"c":"abc123","th":"LINK_THEME_LIGHT"}
const LIGHT_TOKEN = 'eyJ2IjoxLCJjIjoiYWJjMTIzIiwidGgiOiJMSU5LX1RIRU1FX0xJR0hUIn0'
// {"v":1,"c":"abc123","th":"LINK_THEME_UNSPECIFIED"}
const UNSPECIFIED_TOKEN = 'eyJ2IjoxLCJjIjoiYWJjMTIzIiwidGgiOiJMSU5LX1RIRU1FX1VOU1BFQ0lGSUVEIn0'
// {"v":1,"c":"abc123"}
const NO_THEME_TOKEN = 'eyJ2IjoxLCJjIjoiYWJjMTIzIn0'
const RAW_TOKEN = 'tok_123'
const MALFORMED_TOKEN = 'e25vdCBqc29u'

describe('resolveNativeTheme', () => {
  it.each([
    // An explicit theme beats both the token and the device.
    ['light', DARK_TOKEN, 'dark', 'light'],
    ['dark', LIGHT_TOKEN, 'light', 'dark'],
    ['light', RAW_TOKEN, 'dark', 'light'],
    ['dark', RAW_TOKEN, null, 'dark'],
    // system / omitted: the token's theme beats the device.
    ['system', DARK_TOKEN, 'light', 'dark'],
    ['system', LIGHT_TOKEN, 'dark', 'light'],
    [undefined, DARK_TOKEN, 'light', 'dark'],
    [undefined, LIGHT_TOKEN, 'dark', 'light'],
    // No usable theme in the token: the device, light when unknown.
    ['system', UNSPECIFIED_TOKEN, 'dark', 'dark'],
    ['system', NO_THEME_TOKEN, 'dark', 'dark'],
    ['system', RAW_TOKEN, 'dark', 'dark'],
    ['system', MALFORMED_TOKEN, 'dark', 'dark'],
    ['system', RAW_TOKEN, 'light', 'light'],
    ['system', RAW_TOKEN, null, 'light'],
    [undefined, RAW_TOKEN, 'dark', 'dark'],
    [undefined, UNSPECIFIED_TOKEN, undefined, 'light']
  ] as const)('theme %s, token %s, device %s -> %s', (theme, token, device, expected) => {
    expect(resolveNativeTheme(theme, token, device)).toBe(expected)
  })
})
