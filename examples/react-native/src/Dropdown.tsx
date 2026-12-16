import { type ComponentRef, useRef, useState } from 'react'
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native'
import { colors } from './theme'

type DropdownProps<T extends string> = {
  label: string
  options: readonly { value: T; title: string }[]
  value: T
  onChange: (value: T) => void
}

type Anchor = { x: number; y: number; width: number }

/**
 * A compact single-select row: the label on the left, the chosen option and a
 * ▾ on the right. Tapping it opens the options in a menu right below the row.
 */
export function Dropdown<T extends string>({ label, options, value, onChange }: DropdownProps<T>) {
  const trigger = useRef<ComponentRef<typeof View>>(null)
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const selected = options.find(option => option.value === value)

  const open = () =>
    trigger.current?.measureInWindow((x, y, width, height) =>
      setAnchor({ x, y: y + height + 4, width })
    )
  const close = () => setAnchor(null)

  return (
    <>
      <Pressable
        ref={trigger}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.title ?? ''}`}
        accessibilityHint="Opens the options"
        onPress={open}
        style={styles.row}
      >
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>
          {selected?.title} <Text style={styles.chevron}>▾</Text>
        </Text>
      </Pressable>

      <Modal
        visible={anchor !== null}
        transparent
        animationType="fade"
        // Window coordinates from measureInWindow include the status bar on Android.
        statusBarTranslucent
        onRequestClose={close}
      >
        <Pressable
          accessibilityLabel={`Close ${label} options`}
          style={styles.backdrop}
          onPress={close}
        >
          {anchor ? (
            <View
              accessibilityRole="menu"
              style={[styles.menu, { top: anchor.y, left: anchor.x, width: anchor.width }]}
            >
              {options.map(option => {
                const isSelected = option.value === value
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="menuitem"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => {
                      onChange(option.value)
                      close()
                    }}
                    style={({ pressed }) => [styles.item, pressed && styles.pressedItem]}
                  >
                    <Text style={[styles.itemText, isSelected && styles.selectedItemText]}>
                      {option.title}
                    </Text>
                    {isSelected ? <Text style={styles.check}>✓</Text> : null}
                  </Pressable>
                )
              })}
            </View>
          ) : null}
        </Pressable>
      </Modal>
    </>
  )
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.field,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  label: {
    color: colors.secondaryText,
    fontSize: 15
  },
  value: {
    color: colors.text,
    fontSize: 15
  },
  chevron: {
    color: colors.secondaryText
  },
  backdrop: {
    flex: 1
  },
  menu: {
    position: 'absolute',
    backgroundColor: colors.field,
    borderRadius: 8,
    paddingVertical: 4,
    shadowColor: '#000000',
    shadowOpacity: 0.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  pressedItem: {
    backgroundColor: colors.section
  },
  itemText: {
    color: colors.secondaryText,
    fontSize: 15
  },
  selectedItemText: {
    color: colors.text,
    fontWeight: '600'
  },
  check: {
    color: colors.text,
    fontSize: 15
  }
})
