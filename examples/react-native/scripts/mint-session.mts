/**
 * Mints a production Link session token for the example app.
 *
 *   pnpm --filter @meshpayhq/example-react-native mint-session
 *
 * Reads CLIENT_ID and CLIENT_SECRET from the environment or from `.env.local`
 * next to this example. Prints the session token and client ID to paste into
 * the app.
 *
 * DEV ONLY. The client secret must never reach an app bundle — that is the
 * whole reason short-lived session tokens exist. A real integration does this
 * exchange on its own backend. Mirrors `examples/react/src/dev-session-plugin.ts`
 * in FrontFin/web-sdk.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'

// Production only: client credentials are environment-specific, so a client
// ID and secret issued for another environment return 401 invalid_client here.
const API_URL = 'https://api.meshpay.com'
const IDENTITY_URL = 'https://api.meshpay.com'

const SCOPES = [
  'sessions:edit',
  'sessions:read',
  'transfers:edit',
  'transfers:read',
  'connections:edit'
]

function loadEnvFile(): Record<string, string> {
  const file = path.join(import.meta.dirname, '..', '.env.local')
  let text: string
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    return {}
  }
  const values: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const match = /^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line)
    if (match?.[1] && match[2] !== undefined) {
      values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
    }
  }
  return values
}

/** The identity service echoes request details in its error bodies, so only the
 *  structured OAuth fields are printed. */
function describeOAuthFailure(status: number, body: string): string {
  try {
    const parsed = JSON.parse(body) as { error?: string; error_description?: string }
    if (parsed.error) {
      const detail = parsed.error_description ? `: ${parsed.error_description}` : ''
      return `oauth2/token failed (${status}) — ${parsed.error}${detail}`
    }
  } catch {
    // Not JSON; fall through to the truncated form.
  }
  return `oauth2/token failed (${status}) — ${body.slice(0, 120)}`
}

async function getBearer(clientId: string, clientSecret: string): Promise<string> {
  const res = await fetch(`${IDENTITY_URL}/oauth2/token`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
      'content-type': 'application/x-www-form-urlencoded'
    },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      scope: SCOPES.join(' '),
      audience: 'mesh-api'
    }).toString()
  })
  if (!res.ok) {
    throw new Error(describeOAuthFailure(res.status, await res.text()))
  }
  const data = (await res.json()) as { access_token?: string }
  if (!data.access_token) {
    throw new Error('oauth2/token returned no access_token')
  }
  return data.access_token
}

async function createSession(clientId: string, bearer: string, userId: string): Promise<string> {
  const res = await fetch(`${API_URL}/v2/sessions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${bearer}`,
      'content-type': 'application/json',
      'x-client-id': clientId,
      'x-idempotency-key': crypto.randomUUID()
    },
    body: JSON.stringify({ userId })
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(`POST /v2/sessions failed (${res.status}) — ${text.slice(0, 200)}`)
  }
  const data = JSON.parse(text) as { token?: string }
  if (!data.token) {
    throw new Error('Session created but the response contained no token')
  }
  return data.token
}

async function main(): Promise<void> {
  const env = { ...loadEnvFile(), ...process.env }
  const clientId = env.CLIENT_ID?.trim() ?? ''
  const clientSecret = env.CLIENT_SECRET?.trim() ?? ''
  const userId = env.USER_ID?.trim() || 'example-user'
  if (!clientId || !clientSecret) {
    throw new Error('Set CLIENT_ID and CLIENT_SECRET in .env.local or the environment.')
  }

  const bearer = await getBearer(clientId, clientSecret)
  const token = await createSession(clientId, bearer, userId)

  console.log(`Client ID:     ${clientId}`)
  console.log(`Session token: ${token}`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
