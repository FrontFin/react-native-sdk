import { Pressable, StyleSheet, Text, View } from 'react-native'
import { colors } from './theme'

type PickerProps<T extends string> = {
  label: string
  options: readonly { value: T; title: string }[]
  value: T
  onChange: (value: T) => void
}

/** A single-select segmented control. */
export function Picker<T extends string>({ label, options, value, onChange }: PickerProps<T>) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.segments}>
        {options.map(option => {
          const selected = option.value === value
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              style={[styles.segment, selected && styles.selectedSegment]}
            >
              <Text style={[styles.segmentText, selected && styles.selectedSegmentText]}>
                {option.title}
              </Text>
            </Pressable>
          )
        })}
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
  segments: {
    flexDirection: 'row',
    backgroundColor: colors.field,
    borderRadius: 8,
    padding: 2
  },
  segment: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center'
  },
  selectedSegment: {
    backgroundColor: colors.section
  },
  segmentText: {
    color: colors.secondaryText,
    fontSize: 14
  },
  selectedSegmentText: {
    color: colors.text,
    fontWeight: '600'
  }
})
