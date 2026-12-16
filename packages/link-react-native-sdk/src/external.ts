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
 * open frees the slot and never surfaces as an unhandled rejection.
 */
export function createExternalOpener(): (decision: ExternalDecision) => void {
  let lastOpenAt = Number.NEGATIVE_INFINITY
  return decision => {
    const now = Date.now()
    // A clock set backwards counts as past the interval.
    if (now >= lastOpenAt && now - lastOpenAt < EXTERNAL_OPEN_INTERVAL_MS) {
      return
    }
    const previousOpenAt = lastOpenAt
    // Set before the call, so a double tap cannot open twice.
    lastOpenAt = now
    Linking.openURL(decision.url).catch(() => {
      // The user stays on the Link page. Free the slot, unless a later open took it.
      if (lastOpenAt === now) {
        lastOpenAt = previousOpenAt
      }
    })
  }
}
