import { useEffect, useRef } from 'react'
import { Animated, Easing, StyleSheet, View } from 'react-native'

type LoaderProps = {
  /** Tints the spinning arc and the faint track behind it. */
  color: string
}

/** A small spinning ring shown in the centre while Link is still loading. */
export function Loader({ color }: LoaderProps) {
  const spin = useRef(new Animated.Value(0)).current

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true
      })
    )
    loop.start()
    return () => loop.stop()
  }, [spin])

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] })

  return (
    <View
      testID="meshpay-link-loader"
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
      accessibilityState={{ busy: true }}
      pointerEvents="none"
      style={styles.container}
    >
      <View style={[styles.ring, styles.track, { borderColor: color }]} />
      <Animated.View style={[styles.ring, { borderTopColor: color, transform: [{ rotate }] }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center'
  },
  ring: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent'
  },
  // Same faint tint as the close button's circle.
  track: {
    opacity: 0.08
  }
})
