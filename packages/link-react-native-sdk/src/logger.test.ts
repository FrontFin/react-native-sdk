import { log } from './logger'

function setDev(value: boolean) {
  ;(globalThis as unknown as { __DEV__: boolean }).__DEV__ = value
}

describe('log', () => {
  const dev = __DEV__
  let spy: jest.SpyInstance

  beforeEach(() => {
    spy = jest.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    spy.mockRestore()
    setDev(dev)
  })

  it('prefixes console.log in development', () => {
    setDev(true)
    log('received', { type: 'loaded' })
    expect(spy).toHaveBeenCalledWith('[MeshLink]', 'received', { type: 'loaded' })
  })

  it('is silent in production', () => {
    setDev(false)
    log('received', { type: 'loaded' })
    expect(spy).not.toHaveBeenCalled()
  })
})
