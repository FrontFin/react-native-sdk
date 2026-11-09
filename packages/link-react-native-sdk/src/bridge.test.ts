import {
  buildCloseRequestedScript,
  buildDocumentStartScript,
  buildSdkSpecsScript,
  isFromLinkOrigin,
  parseLinkMessage
} from './bridge'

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
  const LINK = 'https://link.meshpay.com'
  // Runs the document-start script against a fake page at `href`.
  const runAt = (href: string, origin: string) => {
    const page = {
      location: { href, origin },
      document: { documentElement: { innerHTML: '<p>page</p>' } },
      stop: jest.fn()
    } as Record<string, unknown> & {
      document: { documentElement: { innerHTML: string } }
      stop: jest.Mock
    }
    new Function('window', 'location', 'document', buildDocumentStartScript('1.2.3', LINK))(
      page,
      page.location,
      page.document
    )
    return page
  }

  it('announces the platform and version on the Link origin', () => {
    const page = runAt(`${LINK}/deposit`, LINK)
    expect(page.meshSdkPlatform).toBe('reactNative')
    expect(page.meshSdkVersion).toBe('1.2.3')
    expect(page.stop).not.toHaveBeenCalled()
  })

  it('stops and empties a foreign top-frame document without announcing the host', () => {
    const page = runAt('https://attacker.example/login', 'https://attacker.example')
    expect(page.stop).toHaveBeenCalledTimes(1)
    expect(page.document.documentElement.innerHTML).toBe('')
    expect(page.meshSdkPlatform).toBeUndefined()
  })

  it('leaves an allowed about: page alone', () => {
    const page = runAt('about:blank', 'null')
    expect(page.stop).not.toHaveBeenCalled()
    expect(page.meshSdkPlatform).toBeUndefined()
  })

  it('JSON-encodes the version and origin instead of concatenating them', () => {
    const script = buildDocumentStartScript("1'; alert(1); '", "x'; alert(1); '")
    expect(script).toContain(`window.meshSdkVersion = "1'; alert(1); '";`)
    expect(script).toContain(`location.origin === "x'; alert(1); '"`)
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
