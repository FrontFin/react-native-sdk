import {
  LINK_EXIT_FLOWS,
  LINK_EXIT_OUTCOMES,
  type LinkEnvironment,
  type LinkError,
  type LinkExitSummary,
  type LinkLoadSummary,
  LinkModal,
  type LinkOptions,
  type LinkTheme
} from '@meshpayhq/link-react-native-sdk'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View
} from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { ClearableField } from './ClearableField'
import { Dropdown } from './Dropdown'
import { type IncomingLink, parseIncomingLink } from './incomingLink'
import { colors } from './theme'

const environments = [
  { value: 'sbx', title: 'Sandbox' },
  { value: 'prod', title: 'Production' },
  { value: 'dev', title: 'Dev' }
] as const satisfies readonly { value: LinkEnvironment; title: string }[]

const themes = [
  { value: 'unset', title: 'Not set' },
  { value: 'system', title: 'System' },
  { value: 'light', title: 'Light' },
  { value: 'dark', title: 'Dark' }
] as const satisfies readonly { value: LinkTheme | 'unset'; title: string }[]

/** Blank fields leave their option out. */
const optional = (value: string) => value.trim() || undefined

/**
 * What a host might tell the user for each outcome. This is UI only: never
 * credit funds from `onExit`. Confirm the transfer on your backend from Mesh
 * webhooks. `outcome` is a plain string, so new values fall to `default`.
 */
function describeOutcome({ status, outcome, flow, failureReason }: LinkExitSummary): string {
  switch (outcome) {
    case LINK_EXIT_OUTCOMES.SUCCEEDED:
      // `succeeded` also ends a read-only session, where no money moves.
      return flow === LINK_EXIT_FLOWS.READ_ONLY
        ? 'Session completed.'
        : 'Deposit submitted. Waiting for confirmation.'
    case LINK_EXIT_OUTCOMES.WITHDRAWAL_REQUESTED:
      return 'Withdrawal requested. Waiting for confirmation.'
    case LINK_EXIT_OUTCOMES.VERIFIED:
      return 'Wallet verified.'
    case LINK_EXIT_OUTCOMES.PENDING:
      return 'Money may have moved. Checking the transfer status.'
    case LINK_EXIT_OUTCOMES.CANCELED:
      return failureReason === 'USER_CLOSED' ? 'You closed Link.' : 'Link was canceled.'
    case LINK_EXIT_OUTCOMES.FAILED:
      return `Something went wrong${failureReason ? ` (${failureReason})` : ''}.`
    case undefined:
      // No `outcome`: an older Link, or the SDK closed Link itself (Link did not
      // answer a close in time, or Android Back before Link loaded).
      return `Link closed: ${status}.`
    default:
      return `Link closed with outcome "${outcome}".`
  }
}

/** Every field Link sent, one per line, for the example's result box. */
function formatExit(summary: LinkExitSummary): string {
  const { verifyResult, ...fields } = summary
  const lines = Object.entries(fields).map(([key, value]) => `${key}: ${value}`)
  if (verifyResult) {
    lines.push(`verifyResult.address: ${verifyResult.address}`)
    // A number outside the Date range would make `toISOString()` throw.
    const signedAt = new Date(verifyResult.timeStamp)
    lines.push(
      `verifyResult.timeStamp: ${
        Number.isNaN(signedAt.getTime()) ? verifyResult.timeStamp : signedAt.toISOString()
      }`
    )
  }
  return [describeOutcome(summary), ...lines].join('\n')
}

/**
 * Minimal example: paste a session token and the client ID it was minted for,
 * set any options, then open Link. A `mfs-rn://link?token=…` test link
 * (mesh-link-token-cli, `--app mfs-rn`) fills the form and opens Link.
 *
 * The client secret never belongs in an app. A real integration mints the
 * session token on its own backend and sends only the token to the app.
 */
export default function App() {
  const [clientId, setClientId] = useState('')
  const [token, setToken] = useState('')
  const [environment, setEnvironment] = useState<LinkEnvironment>('prod')
  const [theme, setTheme] = useState<LinkTheme | 'unset'>('unset')
  const [language, setLanguage] = useState('')
  const [displayFiatCurrency, setDisplayFiatCurrency] = useState('')
  const [integrationId, setIntegrationId] = useState('')
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState('')
  const [loadInfo, setLoadInfo] = useState('')
  const openRef = useRef(open)
  openRef.current = open
  /** A test link that arrived while Link was open: opened once that session ends. */
  const pendingLinkRef = useRef<IncomingLink | null>(null)

  const openLink = (link: IncomingLink) => {
    setClientId(link.clientId)
    setToken(link.token)
    setEnvironment(link.environment)
    setResult('')
    setLoadInfo('')
    setOpen(true)
  }

  // Test links, on a cold start and while the app runs. A link that arrives
  // while Link is open closes that session first. Other links (a wallet or
  // exchange returning the user) only bring the app back.
  useEffect(() => {
    const receive = (url: string | null | undefined) => {
      const link = parseIncomingLink(url)
      if (!link) {
        return
      }
      if (openRef.current) {
        pendingLinkRef.current = link
        setOpen(false)
      } else {
        openLink(link)
      }
    }
    Linking.getInitialURL()
      .then(receive)
      .catch(() => {})
    const subscription = Linking.addEventListener('url', ({ url }) => receive(url))
    return () => subscription.remove()
  }, [])

  /** Opens a test link that waited for the previous session to end. */
  const openPendingLink = () => {
    const link = pendingLinkRef.current
    pendingLinkRef.current = null
    if (link) {
      // Next tick: `visible` must render false before it turns true again.
      setTimeout(() => openLink(link), 0)
    }
  }

  const options: LinkOptions = {
    environment,
    theme: theme === 'unset' ? undefined : theme,
    language: optional(language),
    displayFiatCurrency: optional(displayFiatCurrency),
    integrationId: optional(integrationId)
  }

  const onLoad = ({ mode, tier }: LinkLoadSummary) => {
    setLoadInfo(`Loaded: ${mode}, tier ${tier}`)
  }

  const onExit = (summary: LinkExitSummary) => {
    setOpen(false)
    setResult(formatExit(summary))
    openPendingLink()
  }

  const onError = (error: LinkError) => {
    setOpen(false)
    setResult(`Error: ${error.code} — ${error.message}`)
    openPendingLink()
  }

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" />
      <SafeAreaView style={styles.screen}>
        {/* Keeps the focused field above the keyboard. iOS insets the ScrollView and
            scrolls to the field; Android draws edge-to-edge, so `adjustResize` alone
            doesn't shrink the screen and it needs the padding instead. */}
        <KeyboardAvoidingView
          style={styles.screen}
          behavior={Platform.OS === 'android' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            automaticallyAdjustKeyboardInsets
          >
            <Text style={styles.title}>Mesh Link React Native</Text>

            <Section title="Credentials">
              <ClearableField label="Client ID" value={clientId} onChangeText={setClientId} />
              <ClearableField label="Session token" value={token} onChangeText={setToken} />
            </Section>

            <Section title="Options">
              <Dropdown
                label="Environment"
                options={environments}
                value={environment}
                onChange={setEnvironment}
              />
              <Dropdown label="Theme" options={themes} value={theme} onChange={setTheme} />
              <ClearableField
                label="Language (e.g. en, es)"
                value={language}
                onChangeText={setLanguage}
              />
              <ClearableField
                label="Display fiat currency (e.g. USD, DKK)"
                value={displayFiatCurrency}
                onChangeText={setDisplayFiatCurrency}
              />
              <ClearableField
                label="Integration ID (e.g. metamask)"
                value={integrationId}
                onChangeText={setIntegrationId}
              />
            </Section>

            <Section title="Link result">
              {loadInfo ? <Text style={styles.result}>{loadInfo}</Text> : null}
              <Text style={styles.result}>{result || 'No session yet'}</Text>
            </Section>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setResult('')
                setLoadInfo('')
                setOpen(true)
              }}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Open Link</Text>
            </Pressable>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>

      <LinkModal
        visible={open}
        token={token.trim()}
        clientId={clientId.trim()}
        options={options}
        onLoad={onLoad}
        onExit={onExit}
        onError={onError}
      />
    </SafeAreaProvider>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.sectionGroup}>
      <Text style={styles.sectionTitle}>{title.toUpperCase()}</Text>
      <View style={styles.section}>{children}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background
  },
  content: {
    padding: 16,
    gap: 20
  },
  title: {
    color: colors.text,
    fontSize: 22,
    fontWeight: '400',
    textAlign: 'center'
  },
  sectionGroup: {
    gap: 10
  },
  sectionTitle: {
    color: colors.secondaryText,
    fontSize: 12
  },
  section: {
    gap: 12
  },
  result: {
    color: colors.secondaryText,
    fontSize: 13
  },
  button: {
    backgroundColor: colors.section,
    borderRadius: 10,
    alignItems: 'center',
    paddingVertical: 14
  },
  buttonText: {
    color: colors.accent,
    fontSize: 16,
    fontWeight: '600'
  }
})
