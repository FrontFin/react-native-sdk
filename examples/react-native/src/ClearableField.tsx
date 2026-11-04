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
  /** Shown above the field and used in the clear button's label: "Clear <label>". */
  label: string
  value: string
  onChangeText: (text: string) => void
  keyboardType?: KeyboardTypeOptions
}

/**
 * A text field with a trailing ✕ that clears it, shown only while it has a value.
 */
export function ClearableField({ label, value, onChangeText, keyboardType }: ClearableFieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.row}>
        <TextInput
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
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
    </View>
  )
}

const styles = StyleSheet.create({
  field: {
    gap: 6
  },
  label: {
    color: colors.secondaryText,
    fontSize: 13
  },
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
    paddingVertical: 10,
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
    color: colors.accent,
    opacity: 0.7,
    fontSize: 16
  }
})
