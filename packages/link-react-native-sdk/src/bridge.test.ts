import {
  buildCloseRequestedScript,
  buildDocumentStartScript,
  buildSdkSpecsScript,
  isFromLinkOrigin,
  parseLinkMessage
} from './bridge'
import { log } from './logger'

jest.mock('./logger', () => ({ log: jest.fn() }))

const mockLog = log as jest.MockedFunction<typeof log>

beforeEach(() => mockLog.mockClear())

describe('parseLinkMessage', () => {
  it.each([
    ['success', { status: 'success' }, 'success'],
    ['canceled', { status: 'canceled' }, 'canceled'],
    ['no payload (older Link)', undefined, 'canceled'],
    ['null payload', null, 'canceled'],
    ['unknown status', { status: 'done' }, 'canceled']
  ])('reads the close status: %s', (_label, payload, expected) => {
    expect(parseLinkMessage(JSON.stringify({ type: 'close', payload }))).toEqual({
      type: 'close',
      status: expected
    })
  })

  it('reads loaded', () => {
    expect(parseLinkMessage('{"type":"loaded"}')).toEqual({ type: 'loaded' })
  })

  it('accepts an already-parsed object', () => {
    expect(parseLinkMessage({ type: 'loaded' })).toEqual({ type: 'loaded' })
  })

  it.each([
    ['invalid JSON', '{not json'],
    ['a JSON string', '"close"'],
    ['null', 'null'],
    ['an array', '[{"type":"close"}]'],
    ['no type', '{"payload":{}}'],
    ['transferFinished (dropped)', '{"type":"transferFinished","payload":{"userId":"u"}}'],
    ['brokerageAccountAccessToken (dropped)', '{"type":"brokerageAccountAccessToken"}'],
    ['a number', 42]
  ])('ignores %s', (_label, data) => {
    expect(parseLinkMessage(data)).toBeNull()
  })

  it('logs every message as received', () => {
    parseLinkMessage('{"type":"close"}')
    parseLinkMessage({ type: 'loaded' })
    parseLinkMessage('{not json')
    expect(mockLog.mock.calls).toEqual([
      ['message received', '{"type":"close"}'],
      ['message received', { type: 'loaded' }],
      ['message received', '{not json']
    ])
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

describe('injected scripts', () => {
  it('announces the platform and version at document start', () => {
    expect(buildDocumentStartScript('1.2.3')).toBe(
      'window.meshSdkPlatform = "reactNative";window.meshSdkVersion = "1.2.3";true;'
    )
  })

  it('JSON-encodes the version instead of concatenating it', () => {
    expect(buildDocumentStartScript("1'; alert(1); '")).toContain(
      `window.meshSdkVersion = "1'; alert(1); '";`
    )
  })

  it('posts the meshSDKSpecs handshake and closeRequested to the page', () => {
    expect(buildSdkSpecsScript('1.2.3')).toBe(
      `window.postMessage({"type":"meshSDKSpecs","payload":{"platform":"reactNative","version":"1.2.3"}}, '*');true;`
    )
    expect(buildCloseRequestedScript()).toBe(
      `window.postMessage({"type":"closeRequested"}, '*');true;`
    )
  })
})
