import { Linking } from 'react-native'
import type { NavigationDecision } from './navigation'

/**
 * Hand a URL to the OS — the wallet app for a custom scheme, the app or browser
 * for `https`. `openURL` issues a view intent, so unlike `canOpenURL` it is not
 * subject to Android 11+ package-visibility filtering. A failure falls back to
 * `fallbackUrl` when there is one, and never surfaces as an unhandled rejection.
 */
export function openExternally(
  decision: Extract<NavigationDecision, { action: 'open-external' }>
): void {
  Linking.openURL(decision.url).catch(() => {
    if (decision.fallbackUrl) {
      Linking.openURL(decision.fallbackUrl).catch(() => {
        // Nothing left to try; the user stays on the Link page.
      })
    }
  })
}
