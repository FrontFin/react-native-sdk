import vm from 'node:vm'
import {
  buildCloseRequestedScript,
  buildDocumentStartScript,
  buildLivenessCheckScript,
  buildSdkSpecsScript,
  createNonce,
  parseLinkMessage
} from './bridge'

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
      status: expected
    })
  })

  it('reads loaded', () => {
    expect(parseLinkMessage(wrap('{"type":"loaded"}'), NONCE)).toEqual({ type: 'loaded' })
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
      expect(parseLinkMessage(posted[0], NONCE)).toEqual({ type: 'close', status: 'canceled' })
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
