import { Linking } from 'react-native'
import { EXTERNAL_OPEN_INTERVAL_MS } from './constants'
import { createExternalOpener } from './external'

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
})

afterEach(() => {
  jest.useRealTimers()
  jest.restoreAllMocks()
})

describe('createExternalOpener', () => {
  it('opens the URL', () => {
    createExternalOpener()({ action: 'open-external', url: 'metamask://wc' })
    expect(Linking.openURL).toHaveBeenCalledWith('metamask://wc')
  })

  it('drops a second call inside the interval', () => {
    const open = createExternalOpener()
    open({ action: 'open-external', url: 'metamask://wc' })
    jest.advanceTimersByTime(EXTERNAL_OPEN_INTERVAL_MS - 1)
    open({ action: 'open-external', url: 'trust://open' })
    expect(Linking.openURL).toHaveBeenCalledTimes(1)
    expect(Linking.openURL).toHaveBeenCalledWith('metamask://wc')
  })

  it('opens again after the interval', () => {
    const open = createExternalOpener()
    open({ action: 'open-external', url: 'metamask://wc' })
    jest.advanceTimersByTime(EXTERNAL_OPEN_INTERVAL_MS)
    open({ action: 'open-external', url: 'trust://open' })
    expect(Linking.openURL).toHaveBeenCalledTimes(2)
    expect(Linking.openURL).toHaveBeenLastCalledWith('trust://open')
  })

  it('keeps a separate limit for each opener', () => {
    createExternalOpener()({ action: 'open-external', url: 'metamask://wc' })
    createExternalOpener()({ action: 'open-external', url: 'trust://open' })
    expect(Linking.openURL).toHaveBeenCalledTimes(2)
  })

  it('swallows a failed open', async () => {
    jest.mocked(Linking.openURL).mockRejectedValue(new Error('no app'))
    createExternalOpener()({ action: 'open-external', url: 'metamask://wc' })
    await jest.advanceTimersByTimeAsync(0)
    expect(Linking.openURL).toHaveBeenCalledTimes(1)
  })

  it('lets the next open through at once after a failed open', async () => {
    jest.mocked(Linking.openURL).mockRejectedValueOnce(new Error('no app'))
    const open = createExternalOpener()
    open({ action: 'open-external', url: 'metamask://wc' })
    await jest.advanceTimersByTimeAsync(0)
    open({ action: 'open-external', url: 'trust://open' })
    expect(Linking.openURL).toHaveBeenCalledTimes(2)
    expect(Linking.openURL).toHaveBeenLastCalledWith('trust://open')
  })

  it('blocks a second call inside the interval after a successful open', async () => {
    const open = createExternalOpener()
    open({ action: 'open-external', url: 'metamask://wc' })
    await jest.advanceTimersByTimeAsync(EXTERNAL_OPEN_INTERVAL_MS - 1)
    open({ action: 'open-external', url: 'trust://open' })
    expect(Linking.openURL).toHaveBeenCalledTimes(1)
  })

  it('does not undo a later open when an earlier open fails late', async () => {
    let rejectFirst: (error: Error) => void = () => {}
    jest
      .mocked(Linking.openURL)
      .mockImplementationOnce(() => new Promise((_, reject) => (rejectFirst = reject)))
    const open = createExternalOpener()
    open({ action: 'open-external', url: 'metamask://wc' })
    jest.advanceTimersByTime(EXTERNAL_OPEN_INTERVAL_MS)
    open({ action: 'open-external', url: 'trust://open' })
    rejectFirst(new Error('no app'))
    await jest.advanceTimersByTimeAsync(0)
    open({ action: 'open-external', url: 'rainbow://open' })
    expect(Linking.openURL).toHaveBeenCalledTimes(2)
  })

  it('does not block when the clock goes backwards', () => {
    jest.setSystemTime(new Date('2030-01-01T00:00:10Z'))
    const open = createExternalOpener()
    open({ action: 'open-external', url: 'metamask://wc' })
    jest.setSystemTime(new Date('2030-01-01T00:00:00Z'))
    open({ action: 'open-external', url: 'trust://open' })
    expect(Linking.openURL).toHaveBeenCalledTimes(2)
  })
})
