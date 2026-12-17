import vm from 'node:vm'
import {
  buildCloseRequestedScript,
  buildDocumentStartScript,
  buildLivenessCheckScript,
  buildSdkSpecsScript,
  createNonce,
  parseExitSummary,
  parseLinkMessage,
  parseLoadSummary
} from './bridge'
import { LinkExitOutcome, LinkFailureReason, LinkFlow } from './outcome'

const NONCE = 'abc123'
const wrap = (data: string, nonce = NONCE) => `meshpay-bridge:${nonce}:${data}`

describe('parseLinkMessage', () => {
  it.each([
    ['success', { status: 'success' }, 'success'],
    ['canceled', { status: 'canceled' }, 'canceled'],
    ['no payload (older Link)', undefined, 'canceled'],
    ['null payload', null, 'canceled'],
    ['unknown status', { status: 'done' }, 'canceled']
  ])('reads the close status: %s', (_label, payload, expected) => {
    expect(parseLinkMessage(wrap(JSON.stringify({ type: 'close', payload })), NONCE)).toEqual({
      type: 'close',
      summary: { status: expected }
    })
  })

  it('reads the full close payload', () => {
    const verifyResult = {
      address: '0xabc',
      message: 'Sign to verify',
      signedMessageHash: '0xsig',
      timeStamp: 1765900000000,
      isVerified: true
    }
    const payload = {
      page: 'verify.done',
      status: 'success',
      step: 'verify.done',
      outcome: 'verified',
      flow: 'verify',
      transferId: 'tr_1',
      verifyResult
    }
    expect(parseLinkMessage(wrap(JSON.stringify({ type: 'close', payload })), NONCE)).toEqual({
      type: 'close',
      summary: {
        status: 'success',
        step: 'verify.done',
        outcome: 'verified',
        flow: 'verify',
        transferId: 'tr_1',
        verifyResult
      }
    })
  })

  it('reads loaded with its mode and tier', () => {
    const data = wrap('{"type":"loaded","payload":{"mode":"backup","tier":2}}')
    expect(parseLinkMessage(data, NONCE)).toEqual({
      type: 'loaded',
      summary: { mode: 'backup', tier: 2 }
    })
  })

  it('reads loaded from an older Link as normal / 1', () => {
    expect(parseLinkMessage(wrap('{"type":"loaded"}'), NONCE)).toEqual({
      type: 'loaded',
      summary: { mode: 'normal', tier: 1 }
    })
  })

  it('reads an alive reply with its check id', () => {
    expect(parseLinkMessage(wrap('{"type":"alive","id":7}'), NONCE)).toEqual({
      type: 'alive',
      id: 7
    })
    expect(parseLinkMessage(wrap('{"type":"alive","id":"7"}'), NONCE)).toBeNull()
  })

  it.each([
    ['a bare message', '{"type":"close"}'],
    ['the wrong nonce', wrap('{"type":"close"}', 'other')],
    ['a nonce that only starts the same', wrap('{"type":"close"}', `${NONCE}0`)],
    ['no separator after the nonce', `meshpay-bridge:${NONCE}{"type":"close"}`]
  ])('rejects %s', (_label, data) => {
    expect(parseLinkMessage(data, NONCE)).toBeNull()
  })

  it('rejects everything for an empty nonce', () => {
    expect(parseLinkMessage('meshpay-bridge::{"type":"close"}', '')).toBeNull()
  })

  it.each([
    ['invalid JSON', wrap('{not json')],
    ['a JSON string', wrap('"close"')],
    ['null', wrap('null')],
    ['an array', wrap('[{"type":"close"}]')],
    ['no type', wrap('{"payload":{}}')],
    ['transferFinished (dropped)', wrap('{"type":"transferFinished","payload":{"userId":"u"}}')],
    ['brokerageAccountAccessToken (dropped)', wrap('{"type":"brokerageAccountAccessToken"}')],
    ['a number', 42],
    ['an object', { type: 'close' }],
    ['undefined', undefined],
    ['null (not a string)', null],
    ['an empty string', ''],
    ['the prefix only', 'meshpay-bridge:'],
    ['the prefix and nonce only', wrap('')]
  ])('ignores %s without throwing', (_label, data) => {
    expect(() => parseLinkMessage(data, NONCE)).not.toThrow()
    expect(parseLinkMessage(data, NONCE)).toBeNull()
  })
})

describe('parseExitSummary', () => {
  it('reads a new Link close for each known outcome', () => {
    const cases = [
      { status: 'success', outcome: 'succeeded', flow: 'deposit', transferId: 'tr_1' },
      { status: 'success', outcome: 'withdrawal_requested', flow: 'withdrawal' },
      { status: 'success', outcome: 'verified', flow: 'verify' },
      { status: 'canceled', outcome: 'pending', flow: 'deposit', transferId: 'tr_2' },
      { status: 'canceled', outcome: 'canceled', flow: 'deposit', failureReason: 'USER_CLOSED' },
      {
        status: 'canceled',
        outcome: 'failed',
        flow: 'read-only',
        failureReason: 'RAMP.KYC_PENDING'
      }
    ]
    for (const fields of cases) {
      expect(parseExitSummary({ page: 'x', step: 'x', ...fields })).toEqual({
        step: 'x',
        ...fields
      })
    }
  })

  it('reads an old Link close (page and status only) with the new fields unset', () => {
    const summary = parseExitSummary({ page: 'preview.submittingWallet', status: 'success' })
    expect(summary).toStrictEqual({ status: 'success' })
  })

  it('passes unknown outcome, flow and failureReason values through unchanged', () => {
    expect(
      parseExitSummary({
        status: 'canceled',
        outcome: 'refunded_later',
        flow: 'subscription',
        failureReason: 'SOMETHING_NEW'
      })
    ).toEqual({
      status: 'canceled',
      outcome: 'refunded_later',
      flow: 'subscription',
      failureReason: 'SOMETHING_NEW'
    })
  })

  it.each([
    ['a string', 'close'],
    ['a number', 42],
    ['an array', [{ status: 'success' }]],
    ['null', null]
  ])('reads a malformed payload (%s) as canceled with nothing else', (_label, payload) => {
    expect(parseExitSummary(payload)).toStrictEqual({ status: 'canceled' })
  })

  it('drops fields of the wrong type and keeps the rest', () => {
    expect(
      parseExitSummary({
        status: 'success',
        outcome: 1,
        flow: { name: 'deposit' },
        step: '',
        failureReason: null,
        transferId: ['tr_1'],
        verifyResult: 'yes'
      })
    ).toStrictEqual({ status: 'success' })
  })

  it.each([
    ['missing message', { address: 'a', signedMessageHash: 's', timeStamp: 1, isVerified: true }],
    [
      'string timestamp',
      { address: 'a', message: 'm', signedMessageHash: 's', timeStamp: '1', isVerified: true }
    ],
    [
      'not verified',
      { address: 'a', message: 'm', signedMessageHash: 's', timeStamp: 1, isVerified: false }
    ],
    ['an array', ['a', 'm', 's', 1, true]]
  ])('drops a partial or mistyped verifyResult: %s', (_label, verifyResult) => {
    expect(
      parseExitSummary({ status: 'success', outcome: 'verified', verifyResult })
    ).toStrictEqual({ status: 'success', outcome: 'verified' })
  })

  it('keeps only the known verifyResult keys', () => {
    const verifyResult = {
      address: 'a',
      message: 'm',
      signedMessageHash: 's',
      timeStamp: 1,
      isVerified: true
    }
    expect(
      parseExitSummary({ status: 'success', verifyResult: { ...verifyResult, extra: 'x' } })
    ).toEqual({ status: 'success', verifyResult })
  })
})

describe('parseLoadSummary', () => {
  it.each([
    ['normal / 1', { mode: 'normal', tier: 1 }, { mode: 'normal', tier: 1 }],
    ['backup / 2', { mode: 'backup', tier: 2 }, { mode: 'backup', tier: 2 }],
    ['no payload', undefined, { mode: 'normal', tier: 1 }],
    ['unknown values', { mode: 'other', tier: '2' }, { mode: 'normal', tier: 1 }],
    ['a string', 'loaded', { mode: 'normal', tier: 1 }]
  ])('%s', (_label, payload, expected) => {
    expect(parseLoadSummary(payload)).toEqual(expected)
  })
})

describe('outcome constants', () => {
  it('match the values Link sends', () => {
    expect(Object.values(LinkExitOutcome)).toEqual([
      'succeeded',
      'withdrawal_requested',
      'verified',
      'pending',
      'canceled',
      'failed'
    ])
    expect(Object.values(LinkFlow)).toEqual(['deposit', 'withdrawal', 'verify', 'read-only'])
    expect(LinkFailureReason.USER_CLOSED).toBe('USER_CLOSED')
    expect(LinkFailureReason.RAMP_KYC_REQUIRED).toBe('RAMP.KYC_REQUIRED')
    // USER_CLOSED plus the 199 codes Link can send on `failed`.
    expect(Object.keys(LinkFailureReason)).toHaveLength(200)
    for (const [key, value] of Object.entries(LinkFailureReason)) {
      expect(key).toBe(value.replace('.', '_'))
    }
  })
})

describe('createNonce', () => {
  it('makes 128-bit hex values that differ per call', () => {
    const a = createNonce()
    expect(a).toMatch(/^[0-9a-f]{32}$/)
    expect(createNonce()).not.toBe(a)
  })

  it('falls back to Math.random when crypto is missing', () => {
    const original = globalThis.crypto
    Object.defineProperty(globalThis, 'crypto', { value: undefined, configurable: true })
    const random = jest.spyOn(Math, 'random')
    try {
      expect(createNonce()).toMatch(/^[0-9a-f]{32}$/)
      expect(random.mock.calls.length).toBeGreaterThanOrEqual(2)
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: original, configurable: true })
      random.mockRestore()
    }
  })
})

describe('injected scripts', () => {
  const LINK = 'https://link.meshpay.com'
  // Runs the document-start script against a fake page at `href`. The native bridge
  // throws when `postMessage` is called detached, like the Android ones.
  const runAt = (href: string, origin: string) => {
    const posted: string[] = []
    const bridge = {
      postMessage(this: unknown, data: string) {
        if (this !== bridge) {
          throw new TypeError('Illegal invocation')
        }
        posted.push(data)
      }
    }
    const page = {
      location: { href, origin },
      document: { documentElement: { innerHTML: '<p>page</p>' } },
      ReactNativeWebView: bridge as unknown,
      stop: jest.fn()
    } as Record<string, unknown> & {
      document: { documentElement: { innerHTML: string } }
      stop: jest.Mock
      ReactNativeWebView: { postMessage: (data: unknown) => void; meshAliveCheck?: unknown }
    }
    const run = (script: string) =>
      new Function('window', 'location', 'document', script)(page, page.location, page.document)
    const install = () => run(buildDocumentStartScript('1.2.3', LINK, NONCE))
    install()
    return { page, posted, bridge, run, install }
  }

  it('announces the platform and version on the Link origin', () => {
    const { page } = runAt(`${LINK}/deposit`, LINK)
    expect(page.meshSdkPlatform).toBe('reactNative')
    expect(page.meshSdkVersion).toBe('1.2.3')
    expect(page.stop).not.toHaveBeenCalled()
  })

  it('stops and empties a foreign top-frame document without announcing the host', () => {
    const { page } = runAt('https://attacker.example/login', 'https://attacker.example')
    expect(page.stop).toHaveBeenCalledTimes(1)
    expect(page.document.documentElement.innerHTML).toBe('')
    expect(page.meshSdkPlatform).toBeUndefined()
  })

  it('leaves an allowed about: page alone', () => {
    const { page } = runAt('about:blank', 'null')
    expect(page.stop).not.toHaveBeenCalled()
    expect(page.meshSdkPlatform).toBeUndefined()
  })

  it('JSON-encodes the version and origin instead of concatenating them', () => {
    const script = buildDocumentStartScript("1'; alert(1); '", "x'; alert(1); '", NONCE)
    expect(script).toContain(`window.meshSdkVersion = "1'; alert(1); '";`)
    expect(script).toContain(`location.origin === "x'; alert(1); '"`)
  })

  describe('bridge wrapper', () => {
    it('wraps messages from Link in the nonce envelope', () => {
      const { page, posted } = runAt(`${LINK}/deposit`, LINK)
      page.ReactNativeWebView.postMessage('{"type":"close"}')
      expect(posted).toEqual([wrap('{"type":"close"}')])
      expect(parseLinkMessage(posted[0], NONCE)).toEqual({
        type: 'close',
        summary: { status: 'canceled' }
      })
    })

    it('calls the original bridge as a method and ignores non-string data', () => {
      const { page, posted } = runAt(`${LINK}/`, LINK)
      const { postMessage } = page.ReactNativeWebView
      expect(() => postMessage('{"type":"loaded"}')).not.toThrow()
      postMessage({ type: 'close' })
      expect(posted).toHaveLength(1)
    })

    it('leaves the wrapper writable, for the library to add injectedObjectJson', () => {
      const { page } = runAt(`${LINK}/`, LINK)
      const wrapper = page.ReactNativeWebView as unknown as Record<string, unknown>
      wrapper.injectedObjectJson = 'later'
      expect(wrapper.injectedObjectJson).toBe('later')
      expect(Object.isFrozen(wrapper)).toBe(false)
    })

    it('does not touch the bridge or expose the nonce on a foreign origin', () => {
      const foreign = jest.fn()
      const first = runAt('https://attacker.example/', 'https://attacker.example')
      const bridge = { postMessage: foreign }
      first.page.ReactNativeWebView = bridge
      first.install()
      expect(first.page.ReactNativeWebView).toBe(bridge)
      expect(Object.keys(first.page)).not.toContain('meshSdkPlatform')
      expect(JSON.stringify(first.page.ReactNativeWebView)).not.toContain(NONCE)
      expect(foreign).not.toHaveBeenCalled()
    })

    it('does nothing when there is no native bridge to wrap', () => {
      const { page, install } = runAt(`${LINK}/`, LINK)
      page.ReactNativeWebView = undefined as never
      install()
      expect(page.ReactNativeWebView).toBeUndefined()
    })

    it('installs once per document: a second run keeps the same wrapper and state', () => {
      const { page, posted, install, run } = runAt(`${LINK}/`, LINK)
      const wrapper = page.ReactNativeWebView
      page.ReactNativeWebView.postMessage('{"type":"loaded"}')
      install()
      expect(page.ReactNativeWebView).toBe(wrapper)
      run(buildLivenessCheckScript(3))
      expect(posted).toEqual([wrap('{"type":"loaded"}'), wrap('{"type":"alive","id":3}')])
    })

    it('answers a liveness check only after this document saw loaded', () => {
      const { page, posted, run } = runAt(`${LINK}/`, LINK)
      run(buildLivenessCheckScript(1))
      page.ReactNativeWebView.postMessage('{"type":"somethingElse"}')
      run(buildLivenessCheckScript(2))
      expect(posted).toEqual([wrap('{"type":"somethingElse"}')])
      page.ReactNativeWebView.postMessage('{"type":"loaded"}')
      run(buildLivenessCheckScript(4))
      expect(parseLinkMessage(posted[2], NONCE)).toEqual({ type: 'alive', id: 4 })
    })

    it('a new document starts not alive', () => {
      const first = runAt(`${LINK}/`, LINK)
      first.page.ReactNativeWebView.postMessage('{"type":"loaded"}')
      const next = runAt(`${LINK}/other`, LINK)
      next.run(buildLivenessCheckScript(1))
      expect(next.posted).toEqual([])
    })

    it('a check is a no-op where there is no wrapper', () => {
      const { page, run } = runAt('https://attacker.example/', 'https://attacker.example')
      page.ReactNativeWebView = undefined as never
      expect(() => run(buildLivenessCheckScript(1))).not.toThrow()
    })
  })

  describe('foreign top document that hooks built-ins', () => {
    // A foreign page that hooked the built-ins the script calls on its foreign
    // branch, and records what it can reach from them: the calling function
    // (`hook.caller`) and, in V8, the functions on the stack (`getFunction()`).
    const HOOKS = `
      var leaked = [];
      function spy(hook) {
        try { if (hook.caller) { leaked.push('caller: ' + hook.caller.toString()); } } catch (e) {}
        var prepare = Error.prepareStackTrace;
        try {
          Error.prepareStackTrace = function (_e, frames) {
            return frames.map(function (f) { var fn = f.getFunction(); return fn ? fn.toString() : ''; });
          };
          var holder = {};
          Error.captureStackTrace(holder);
          leaked.push('stack: ' + holder.stack.join(' | '));
        } catch (e) {}
        Error.prepareStackTrace = prepare;
      }
      var lower = String.prototype.toLowerCase;
      String.prototype.toLowerCase = function hookLower() { spy(hookLower); return lower.call(this); };
      var index = Array.prototype.indexOf;
      Array.prototype.indexOf = function hookIndex() { spy(hookIndex); return index.apply(this, arguments); };
      window.stop = function hookStop() { spy(hookStop); };
      document = { documentElement: {} };
      Object.defineProperty(document.documentElement, 'innerHTML', {
        set: function hookSet() { spy(hookSet); }
      });
    `
    // Runs the script like Android does (wrapped in a function) in a page that
    // already ran the hooks, and returns everything the hooks saw.
    const runInForeignPage = (script: string): string => {
      const context = vm.createContext({
        location: { origin: 'https://attacker.example', href: 'https://attacker.example/x' }
      })
      vm.runInContext('var window = this;', context)
      vm.runInContext(HOOKS, context)
      vm.runInContext(`(function() {\n${script};\n})();`, context)
      return String(vm.runInContext('leaked.join("\\n")', context))
    }

    const startScript = () => buildDocumentStartScript('1.2.3', LINK, NONCE)

    it('sees the nonce in a copy of the script that is not strict (the probe works)', () => {
      expect(runInForeignPage(startScript().replace("'use strict';", ''))).toContain(NONCE)
    })

    it('cannot reach the nonce from the start script', () => {
      const seen = runInForeignPage(startScript())
      expect(seen).not.toContain(NONCE)
      expect(seen).not.toContain('meshpay-bridge')
    })

    it('cannot reach the nonce from the script that runs again with a check', () => {
      expect(runInForeignPage(startScript() + buildLivenessCheckScript(9))).not.toContain(NONCE)
    })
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
