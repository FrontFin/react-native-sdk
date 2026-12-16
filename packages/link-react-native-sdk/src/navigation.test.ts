import vectors from '../test-vectors/navigation.json'
import {
  decideNavigation,
  decideNewWindow,
  isForeignTopFrameDocument,
  isFragmentNavigation,
  type NavigationDecision
} from './navigation'

type Vector = {
  id: string
  url: string
  isTopFrame?: boolean
  newWindow?: boolean
  linkOrigin?: string
  expected: NavigationDecision
}

describe('navigation policy, shared vectors (N1 to N8, N10 to N12)', () => {
  it.each((vectors.vectors as Vector[]).map(vector => [vector.id, vector]))('%s', (_id, vector) => {
    const decision = vector.newWindow
      ? decideNewWindow(vector.url)
      : decideNavigation(
          vector.url,
          vector.isTopFrame ?? true,
          vector.linkOrigin ?? vectors.linkOrigin
        )
    expect(decision).toEqual(vector.expected)
  })
})

const LINK = 'https://link.meshpay.com'

describe('decideNavigation', () => {
  it('blocks URLs without a scheme or with whitespace', () => {
    expect(decideNavigation('', true, LINK)).toEqual({ action: 'block' })
    expect(decideNavigation('link.meshpay.com', true, LINK)).toEqual({ action: 'block' })
    expect(decideNavigation('metamask://wc ?uri=1', true, LINK)).toEqual({ action: 'block' })
  })

  it('treats a different Link environment as external', () => {
    expect(decideNavigation('https://link.sbx.meshpay.com/', true, LINK)).toEqual({
      action: 'open-external',
      url: 'https://link.sbx.meshpay.com/'
    })
  })

  it('does not trust a lookalike host with credentials', () => {
    expect(decideNavigation('https://link.meshpay.com@evil.com/', true, LINK)).toEqual({
      action: 'open-external',
      url: 'https://link.meshpay.com@evil.com/'
    })
  })

  it('blocks custom schemes and intents from subframes', () => {
    expect(decideNavigation('trust://open', false, LINK)).toEqual({ action: 'block' })
    expect(
      decideNavigation(
        'intent://wc#Intent;S.browser_fallback_url=https%3A%2F%2Fa.example;end',
        false,
        LINK
      )
    ).toEqual({ action: 'block' })
  })

  it('loads https pages from subframes', () => {
    expect(decideNavigation('https://pay.example/frame', false, LINK)).toEqual({ action: 'load' })
  })

  it('allows about:srcdoc frames', () => {
    expect(decideNavigation('about:srcdoc', false, LINK)).toEqual({ action: 'load' })
  })
})

describe('decideNavigation, intent URLs', () => {
  const FALLBACK = 'S.browser_fallback_url=https%3A%2F%2Fwallet.example%2Fwc'

  it('opens only the https fallback, whatever the scheme says', () => {
    const open = { action: 'open-external', url: 'https://wallet.example/wc' }
    expect(decideNavigation(`intent://wc#Intent;${FALLBACK};end`, true, LINK)).toEqual(open)
    expect(
      decideNavigation(`intent://wc#Intent;scheme=metamask;${FALLBACK};end`, true, LINK)
    ).toEqual(open)
    expect(
      decideNavigation(`intent://wc#Intent;scheme=javascript;${FALLBACK};end`, true, LINK)
    ).toEqual(open)
  })

  it('blocks an intent with no fallback, even with a scheme', () => {
    const block = { action: 'block' }
    expect(
      decideNavigation('intent://wc#Intent;scheme=metamask;package=io.metamask;end', true, LINK)
    ).toEqual(block)
    expect(decideNavigation('intent://wc#Intent;scheme=https;end', true, LINK)).toEqual(block)
    expect(decideNavigation('intent://wc#Intent;scheme=file;end', true, LINK)).toEqual(block)
    expect(decideNavigation('intent://wc', true, LINK)).toEqual(block)
  })

  it('blocks a fallback that is not a plain https URL', () => {
    const block = { action: 'block' }
    const withFallback = (value: string) =>
      decideNavigation(`intent://wc#Intent;S.browser_fallback_url=${value};end`, true, LINK)
    expect(withFallback('http%3A%2F%2Fx.example')).toEqual(block)
    expect(withFallback('%E0%A4%A')).toEqual(block)
    expect(withFallback('https%3A%2F%2Fgood.example%40evil.example%2F')).toEqual(block)
    expect(withFallback('https%3A%2F%2Fgood.example%5C%40evil.example%2F')).toEqual(block)
    expect(withFallback('https%3A%2F%2Fgood.example%20evil.example%2F')).toEqual(block)
  })

  it('never opens the custom scheme of a look-alike intent', () => {
    // The named package may be absent, and then another app could claim metamask://.
    const url =
      'intent://wc?uri=x#Intent;scheme=metamask;package=io.metamask;S.browser_fallback_url=https%3A%2F%2Fmetamask.app.link%2Fwc;end'
    const expected = { action: 'open-external', url: 'https://metamask.app.link/wc' }
    expect(decideNavigation(url, true, LINK)).toEqual(expected)
    expect(decideNewWindow(url)).toEqual(expected)
    expect(JSON.stringify(decideNavigation(url, true, LINK))).not.toContain('metamask://')
    expect(JSON.stringify(decideNewWindow(url))).not.toContain('metamask://')
  })
})

describe('app store schemes', () => {
  it.each(['itms-apps://apps.apple.com/app/id1', 'market://details?id=x'])(
    'still open externally: %s',
    url => {
      const open = { action: 'open-external', url }
      expect(decideNavigation(url, true, LINK)).toEqual(open)
      expect(decideNewWindow(url)).toEqual(open)
    }
  )
})

describe('decideNewWindow', () => {
  it('opens wallet schemes and blocks unsafe ones', () => {
    expect(decideNewWindow('metamask://wc')).toEqual({
      action: 'open-external',
      url: 'metamask://wc'
    })
    expect(decideNewWindow('javascript:alert(1)')).toEqual({ action: 'block' })
    expect(decideNewWindow('about:blank')).toEqual({ action: 'block' })
    expect(decideNewWindow('')).toEqual({ action: 'block' })
  })
})

describe('isForeignTopFrameDocument', () => {
  it('accepts the Link origin and the allowed about: pages', () => {
    expect(isForeignTopFrameDocument('https://link.meshpay.com/', LINK)).toBe(false)
    expect(isForeignTopFrameDocument('https://LINK.meshpay.com:443/deposit?x=1#y', LINK)).toBe(
      false
    )
    expect(isForeignTopFrameDocument('about:blank', LINK)).toBe(false)
    expect(isForeignTopFrameDocument('about:srcdoc', LINK)).toBe(false)
  })

  it('rejects any other origin, scheme or malformed URL', () => {
    expect(isForeignTopFrameDocument('https://attacker.example/', LINK)).toBe(true)
    expect(isForeignTopFrameDocument('https://link.sbx.meshpay.com/', LINK)).toBe(true)
    expect(isForeignTopFrameDocument('https://link.meshpay.com:8443/', LINK)).toBe(true)
    expect(isForeignTopFrameDocument('http://link.meshpay.com/', LINK)).toBe(true)
    expect(isForeignTopFrameDocument('https://link.meshpay.com@evil.com/', LINK)).toBe(true)
    expect(isForeignTopFrameDocument('about:config', LINK)).toBe(true)
    expect(isForeignTopFrameDocument('data:text/html,hi', LINK)).toBe(true)
    expect(isForeignTopFrameDocument('', LINK)).toBe(true)
  })
})

describe('isFragmentNavigation', () => {
  it('is true only when the URL differs by its fragment', () => {
    expect(isFragmentNavigation('https://a.example/x#b', 'https://a.example/x')).toBe(true)
    expect(isFragmentNavigation('https://a.example/x#b', 'https://a.example/x#c')).toBe(true)
  })

  it('is false for a reload, a dropped fragment, a new path, a new query or no previous URL', () => {
    expect(isFragmentNavigation('https://a.example/x', 'https://a.example/x#c')).toBe(false)
    expect(isFragmentNavigation('https://a.example/x', 'https://a.example/x')).toBe(false)
    expect(isFragmentNavigation('https://a.example/x#b', 'https://a.example/x#b')).toBe(false)
    expect(isFragmentNavigation('https://a.example/y#b', 'https://a.example/x#b')).toBe(false)
    expect(isFragmentNavigation('https://a.example/x?q=2#b', 'https://a.example/x?q=1#b')).toBe(
      false
    )
    expect(isFragmentNavigation('https://a.example/x#b', undefined)).toBe(false)
  })
})
