import { readTokenTheme } from './sessionToken'
import type { LinkTheme } from './types'

/** The device appearance, as reported by `useColorScheme()`. */
export type DeviceColorScheme = 'light' | 'dark' | null | undefined

/**
 * The mode for the native UI shown around Link, so it matches Link: an explicit
 * `light` / `dark`, else the theme in the session token, else the device
 * appearance (light when unknown).
 */
export function resolveNativeTheme(
  theme: LinkTheme | undefined,
  token: string,
  colorScheme: DeviceColorScheme
): 'light' | 'dark' {
  if (theme === 'light' || theme === 'dark') {
    return theme
  }
  return readTokenTheme(token) ?? (colorScheme === 'dark' ? 'dark' : 'light')
}
