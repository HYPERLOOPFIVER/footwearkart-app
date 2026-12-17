import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { LocalizedText as Text } from '@/components/localized-text';

export const ROUTE_LOADING_DURATION_MS = 1_500;

export function RouteLoadingScreen({ label }: { label: string }) {
  const reducedMotion = useReducedMotion();
  const step = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) return;
    step.set(withRepeat(withTiming(1, { duration: 420, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.System }), -1, true));
    return () => step.set(0);
  }, [reducedMotion, step]);

  const progressStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -28 + 56 * step.get() }],
    opacity: 0.45 + 0.55 * step.get(),
  }));

  return <View style={styles.screen} accessibilityRole="progressbar" accessibilityLabel={label}>
    <Text style={styles.brand}>FootwearKart</Text>
    <View style={styles.progressTrack}><Animated.View style={[styles.progressFill, progressStyle]} /></View>
    <Text style={styles.label}>{label}</Text>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: '#FFFFFF' },
  brand: { color: '#1D1D1F', fontSize: 17, fontWeight: '600', letterSpacing: -0.35 },
  progressTrack: { width: 72, height: 2, overflow: 'hidden', borderRadius: 1, backgroundColor: '#E4EDF9' },
  progressFill: { width: 24, height: '100%', borderRadius: 1, backgroundColor: '#1769D2' },
  label: { marginTop: 1, color: '#65758A', fontSize: 11, fontWeight: '500' },
});
