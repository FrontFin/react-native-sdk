import { Linking } from 'react-native'
import { EXTERNAL_OPEN_INTERVAL_MS } from './constants'
import type { NavigationDecision } from './navigation'

type ExternalDecision = Extract<NavigationDecision, { action: 'open-external' }>

/**
 * Makes a function that hands a URL to the OS: the wallet app for a custom
 * scheme, the app or browser for `https`. `openURL` issues a view intent, so
 * unlike `canOpenURL` it is not subject to Android 11+ package-visibility
 * filtering.
 *
 * A call within `EXTERNAL_OPEN_INTERVAL_MS` of the last open is dropped. A failed
 * open never surfaces as an unhandled rejection.
 */
export function createExternalOpener(): (decision: ExternalDecision) => void {
  let lastOpenAt = Number.NEGATIVE_INFINITY
  return decision => {
    const now = Date.now()
    if (now - lastOpenAt < EXTERNAL_OPEN_INTERVAL_MS) {
      return
    }
    lastOpenAt = now
    Linking.openURL(decision.url).catch(() => {
      // The user stays on the Link page.
    })
  }
}
