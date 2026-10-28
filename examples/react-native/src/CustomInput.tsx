import Clipboard from '@react-native-clipboard/clipboard'
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextStyle,
  View
} from 'react-native'

type CustomInputProps = {
  /** Used in the actions' accessibility labels: "Paste <label>", "Clear <label>". */
  label: string
  value: string
  onChangeText: (text: string) => void
  placeholder: string
  /** The field's look, shared with the app's other inputs. */
  inputStyle?: StyleProp<TextStyle>
  colors: { text: string; muted: string; border: string; paste: string }
}

/**
 * A text field with an action on its right: **Paste** (from the clipboard) while
 * it is empty, and an ✕ that clears it once it has a value.
 */
export function CustomInput({
  label,
  value,
  onChangeText,
  placeholder,
  inputStyle,
  colors
}: CustomInputProps) {
  const isEmpty = value.length === 0

  const paste = async () => {
    const text = (await Clipboard.getString()).trim()
    if (text) {
      onChangeText(text)
    }
  }

  return (
    <View style={styles.row}>
      <TextInput
        style={[
          inputStyle,
          // Leaves room for the action so text never runs under it.
          isEmpty ? styles.inputWithPaste : styles.inputWithClear,
          { color: colors.text, borderColor: colors.border }
        ]}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
      />
      {isEmpty ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Paste ${label}`}
          hitSlop={8}
          onPress={paste}
          style={styles.action}
        >
          <Text style={[styles.pasteText, { color: colors.paste }]}>Paste</Text>
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Clear ${label}`}
          hitSlop={8}
          onPress={() => onChangeText('')}
          style={[styles.action, styles.clearButton]}
        >
          <Text style={[styles.clearIcon, { color: colors.muted }]}>✕</Text>
        </Pressable>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    justifyContent: 'center'
  },
  inputWithPaste: {
    paddingRight: 72
  },
  inputWithClear: {
    paddingRight: 40
  },
  action: {
    position: 'absolute',
    right: 4,
    height: 32,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  clearButton: {
    width: 32,
    paddingHorizontal: 0
  },
  pasteText: {
    fontSize: 15,
    fontWeight: '400'
  },
  clearIcon: {
    fontSize: 16
  }
})
