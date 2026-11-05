import { Pressable, StyleSheet, View } from 'react-native'

type CloseButtonProps = {
  /** Tints both the ✕ and the translucent circle behind it. */
  color: string
  onPress: () => void
}

/** The native ✕ shown over the WebView whenever Link's own close isn't available. */
export function CloseButton({ color, onPress }: CloseButtonProps) {
  const tint = { backgroundColor: color }
  return (
    <Pressable
      testID="meshpay-link-close"
      accessibilityRole="button"
      accessibilityLabel="Close"
      hitSlop={12}
      onPress={onPress}
      style={styles.button}
    >
      <View style={[styles.backdrop, tint]} />
      <View style={[styles.line, styles.lineDown, tint]} />
      <View style={[styles.line, styles.lineUp, tint]} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  // Same spot as Link's own header close, so the ✕ does not jump when Link loads.
  button: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center'
  },
  // Tinted with the foreground colour so the circle reads on both themes.
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0.08
  },
  line: {
    position: 'absolute',
    width: 16,
    height: 1,
    borderRadius: 1
  },
  lineDown: {
    transform: [{ rotate: '45deg' }]
  },
  lineUp: {
    transform: [{ rotate: '-45deg' }]
  }
})
