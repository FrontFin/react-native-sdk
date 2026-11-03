import {
  type LinkEnvironment,
  type LinkError,
  type LinkExitSummary,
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
import { Picker } from './Picker'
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
  const [linkUrl, setLinkUrl] = useState('')
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState('')

  const options: LinkOptions = {
    environment,
    theme: theme === 'unset' ? undefined : theme,
    language: optional(language),
    displayFiatCurrency: optional(displayFiatCurrency),
    integrationId: optional(integrationId),
    linkUrl: optional(linkUrl)
  }

  const onExit = ({ status }: LinkExitSummary) => {
    setOpen(false)
    setResult(`Exit: ${status}`)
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
            <Text style={styles.title}>MeshPay React Native</Text>

            <Section title="Credentials">
              <ClearableField label="Client ID" value={clientId} onChangeText={setClientId} />
              <ClearableField label="Session token" value={token} onChangeText={setToken} />
            </Section>

            <Section title="Options">
              <Picker
                label="Environment"
                options={environments}
                value={environment}
                onChange={setEnvironment}
              />
              <Picker label="Theme" options={themes} value={theme} onChange={setTheme} />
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
              <ClearableField
                label="Link URL (LocalCan tunnel — testing)"
                value={linkUrl}
                onChangeText={setLinkUrl}
                keyboardType="url"
              />
            </Section>

            <Section title="Link result">
              <Text style={styles.result}>{result || 'No session yet'}</Text>
            </Section>

            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setResult('')
                setOpen(true)
              }}
              style={[styles.section, styles.button]}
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
    fontSize: 28,
    fontWeight: '700'
  },
  sectionGroup: {
    gap: 6
  },
  sectionTitle: {
    color: colors.secondaryText,
    fontSize: 12,
    marginLeft: 12
  },
  section: {
    backgroundColor: colors.section,
    borderRadius: 10,
    padding: 12,
    gap: 12
  },
  result: {
    color: colors.secondaryText,
    fontSize: 13
  },
  button: {
    alignItems: 'center',
    paddingVertical: 14
  },
  buttonText: {
    color: colors.accent,
    fontSize: 16,
    fontWeight: '600'
  }
})
