import type { LinkEnvironment } from './types'

export const LINK_URLS: Record<LinkEnvironment, string> = {
  dev: 'https://link.dev.meshpay.com',
  prod: 'https://link.meshpay.com',
  sbx: 'https://link.sbx.meshpay.com'
}

/** Platform identifier announced to Link. Link only recognises this exact string. */
export const SDK_PLATFORM = 'reactNative'

/**
 * How long to wait for the Link page to load before reporting `load-timeout`.
 * Generous so a slow connection doesn't get a false positive, but bounded so a
 * dead host isn't a silent dead-end.
 */
export const LINK_LOAD_TIMEOUT_MS = 15000

/**
 * How long a host-initiated close waits for Link to answer `closeRequested` with
 * its own `close` (which carries the session status) before tearing down anyway.
 */
export const CLOSE_GRACE_MS = 1000

/**
 * After Android Back asks a loaded Link to close, a second Back within this window
 * closes it at once. This is the way out when Link does not answer, or when the
 * user does not want its exit prompt.
 */
export const BACK_EXIT_WINDOW_MS = 2000

/**
 * How long the native close button stays hidden after a session opens. If Link
 * reports `loaded` sooner, it never appears (Link draws its own close).
 */
export const CLOSE_BUTTON_DELAY_MS = 2000

/**
 * How long the loader stays hidden after a session opens, so a fast load never
 * flashes it. If Link reports `loaded` sooner, it never appears.
 */
export const LOADER_DELAY_MS = 1000

/** Background shown behind the WebView while Link loads, per resolved theme. */
export const BACKGROUND_COLORS = {
  dark: '#0E0D0D',
  light: '#FBFBFB'
} as const

/**
 * How many history steps the SDK takes back from foreign top-frame documents
 * before it gives up and ends the session. A foreign page can push history
 * entries of its own, so one step back may not reach Link.
 */
export const MAX_EJECT_STEPS = 10

/**
 * The shortest time between two hand-offs to the OS from one LinkModal. A page
 * that fires many opens in a row opens at most one app per interval.
 */
export const EXTERNAL_OPEN_INTERVAL_MS = 1000
