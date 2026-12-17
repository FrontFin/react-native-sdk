import {
  type KeyboardTypeOptions,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from 'react-native'
import { colors } from './theme'

type ClearableFieldProps = {
  /** The field's placeholder and accessibility label, and its clear button's: "Clear <label>". */
  label: string
  value: string
  onChangeText: (text: string) => void
  keyboardType?: KeyboardTypeOptions
}

/**
 * A compact text field: its label is the placeholder, and a trailing ✕ clears
 * it, shown only while it has a value.
 */
export function ClearableField({ label, value, onChangeText, keyboardType }: ClearableFieldProps) {
  return (
    <View style={styles.row}>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={label}
        placeholderTextColor={colors.placeholder}
        accessibilityLabel={label}
        keyboardType={keyboardType}
        keyboardAppearance="dark"
        autoCapitalize="none"
        autoCorrect={false}
        cursorColor={colors.accent}
        selectionColor={colors.accent}
      />
      {value.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Clear ${label}`}
          hitSlop={8}
          onPress={() => onChangeText('')}
          style={styles.clearButton}
        >
          <Text style={styles.clearIcon}>✕</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  row: {
    justifyContent: 'center'
  },
  input: {
    color: colors.text,
    backgroundColor: colors.field,
    borderRadius: 8,
    paddingLeft: 12,
    // Leaves room for the clear button so text never runs under it.
    paddingRight: 40,
    paddingVertical: 8,
    fontSize: 15
  },
  clearButton: {
    position: 'absolute',
    right: 4,
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center'
  },
  clearIcon: {
    color: colors.secondaryText,
    opacity: 0.7,
    fontSize: 16
  }
})
