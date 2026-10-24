const PREFIX = '[MeshLink]'

/** Writes one debug line in development builds; a no-op in production. */
export function log(...args: unknown[]): void {
  if (__DEV__) {
    console.log(PREFIX, ...args)
  }
}
