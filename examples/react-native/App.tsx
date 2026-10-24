import {
  type LinkError,
  type LinkExitSummary,
  LinkModal,
  type LinkTheme
} from '@meshpayhq/link-react-native-sdk'
import { useState } from 'react'
import {
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View
} from 'react-native'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'

const THEMES: LinkTheme[] = ['system', 'light', 'dark']

/**
 * Minimal example: paste a session token (mint one with `pnpm mint-session`,
 * see README) and the client ID it was minted for, then open Link.
 *
 * The client secret never belongs in an app. A real integration mints the
 * session token on its own backend and sends only the token to the app.
 */
export default function App() {
  const isDarkMode = useColorScheme() === 'dark'
  const [token, setToken] = useState('')
  const [clientId, setClientId] = useState('')
  const [language, setLanguage] = useState('en')
  const [theme, setTheme] = useState<LinkTheme>('system')
  const [open, setOpen] = useState(false)
  const [result, setResult] = useState('')

  const canOpen = token.trim().length > 0 && clientId.trim().length > 0

  const onExit = ({ status }: LinkExitSummary) => {
    setOpen(false)
    setResult(`onExit: ${status}`)
  }

  const onError = (error: LinkError) => {
    setOpen(false)
    setResult(`onError: ${error.code} — ${error.message}`)
  }

  const colors = isDarkMode ? darkColors : lightColors

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Text style={[styles.title, { color: colors.text }]}>Meshpay Link example</Text>

          <Text style={[styles.label, { color: colors.text }]}>Session token</Text>
          <TextInput
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            value={token}
            onChangeText={setToken}
            placeholder="Paste the token from pnpm mint-session"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={[styles.label, { color: colors.text }]}>Client ID</Text>
          <TextInput
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            value={clientId}
            onChangeText={setClientId}
            placeholder="The client ID the token was minted for"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={[styles.label, { color: colors.text }]}>Language</Text>
          <TextInput
            style={[styles.input, { color: colors.text, borderColor: colors.border }]}
            value={language}
            onChangeText={setLanguage}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={[styles.label, { color: colors.text }]}>Theme</Text>
          <View style={styles.row}>
            {THEMES.map(option => (
              <Pressable
                key={option}
                onPress={() => setTheme(option)}
                style={[
                  styles.chip,
                  { borderColor: colors.border },
                  theme === option && { backgroundColor: colors.accent }
                ]}
              >
                <Text style={{ color: theme === option ? '#FFFFFF' : colors.text }}>{option}</Text>
              </Pressable>
            ))}
          </View>

          <Pressable
            disabled={!canOpen}
            onPress={() => {
              setResult('')
              setOpen(true)
            }}
            style={[styles.button, { backgroundColor: canOpen ? colors.accent : colors.muted }]}
          >
            <Text style={styles.buttonText}>Open Link</Text>
          </Pressable>

          {result ? <Text style={[styles.result, { color: colors.text }]}>{result}</Text> : null}
        </ScrollView>
      </SafeAreaView>

      <LinkModal
        visible={open}
        token={token}
        clientId={clientId}
        options={{ theme, language: language.trim() || undefined }}
        onExit={onExit}
        onError={onError}
      />
    </SafeAreaProvider>
  )
}

const lightColors = {
  background: '#FFFFFF',
  text: '#111111',
  muted: '#9A9A9A',
  border: '#D0D0D0',
  accent: '#3F51F5'
}

const darkColors = {
  background: '#0E0D0D',
  text: '#F5F5F5',
  muted: '#6B6B6B',
  border: '#3A3A3A',
  accent: '#5C6CFF'
}

const styles = StyleSheet.create({
  screen: {
    flex: 1
  },
  content: {
    padding: 20,
    gap: 8
  },
  title: {
    fontSize: 22,
    fontWeight: '600',
    marginBottom: 12
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
    marginTop: 8
  },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15
  },
  row: {
    flexDirection: 'row',
    gap: 8
  },
  chip: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 6
  },
  button: {
    marginTop: 20,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center'
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600'
  },
  result: {
    marginTop: 16,
    fontSize: 14
  }
})
