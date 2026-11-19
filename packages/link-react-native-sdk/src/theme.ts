import { readTokenTheme } from './sessionToken'
import type { LinkTheme } from './types'

/** The device appearance, as reported by `useColorScheme()`. */
export type DeviceColorScheme = 'light' | 'dark' | null | undefined

/**
 * The mode the native UI (loading background, close button, loader) uses, so it
 * matches the mode Link renders in:
 * - `light` / `dark` — that mode; Link gets it as an explicit `th` override.
 * - `system` or omitted — the theme carried in the session token (the backend sets
 *   it from the modes the client styled), else the device appearance (light when
 *   unknown).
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
