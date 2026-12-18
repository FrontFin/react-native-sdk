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
import { type ReactNode, useState } from 'react'
import {
  KeyboardAvoidingView,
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
      // No `outcome`: an older Link, or the SDK closed Link itself (the host's
      // close timed out, the native close button, or Android Back before Link
      // loaded).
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
 * set any options, then open Link.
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
  }

  const onError = (error: LinkError) => {
    setOpen(false)
    setResult(`Error: ${error.code} — ${error.message}`)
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
