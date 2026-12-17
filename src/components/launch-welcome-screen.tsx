import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFonts } from 'expo-font';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Brand } from '@/constants/theme';

type Props = { onContinue: () => void; onLogin: () => void };

export function LaunchWelcomeScreen({ onContinue, onLogin }: Props) {
  const insets = useSafeAreaInsets();
  const [fontsLoaded] = useFonts({ Anton: require('@/assets/fonts/Anton-Regular.ttf') });
  const reducedMotion = useReducedMotion();
  const enter = reducedMotion ? undefined : FadeInDown.duration(420);

  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 18) }]} accessibilityViewIsModal>
      <Image source={require('@/assets/images/onboarding/welcome-scene.jpg')} contentFit="cover" cachePolicy="memory-disk" priority="high" transition={0} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={['rgba(9,18,22,0.02)', 'rgba(9,18,22,0.08)', 'rgba(9,18,22,0.90)']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.brandRow}><View style={styles.brandLockup}><Text style={[styles.brand, fontsLoaded && styles.brandAnton]}>FootwearKart</Text><Text style={styles.brandTagline}>WHOLESALE FOOTWEAR</Text></View><Text style={styles.brandSince}>SINCE 2000</Text></View>
      <Animated.View entering={enter} style={styles.bottom}>
        <Text style={styles.eyebrow}>YOUR WHOLESALE FOOTWEAR PARTNER</Text>
        <Text style={styles.title}>A better range for every retailer.</Text>
        <Text style={styles.body}>Discover 4,100+ styles picked for your store, with FootwearKart by your side since 2000.</Text>
        <Pressable accessibilityRole="button" onPress={() => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onContinue(); }} style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}>
          <Text style={styles.primaryLabel}>Continue</Text><Text style={styles.arrow}>→</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => { void Haptics.selectionAsync(); onLogin(); }} style={styles.loginButton}>
          <Text style={styles.loginLabel}>Already have an account? <Text style={styles.loginStrong}>Log in</Text></Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 1200, justifyContent: 'space-between', overflow: 'hidden', backgroundColor: '#FFFFFF', paddingHorizontal: 24 },
  brandRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', marginTop: 18 },
  brandLockup: { gap: 1 },
  brand: { color: '#FFFFFF', fontSize: 25, fontWeight: '700', letterSpacing: -0.8 },
  brandAnton: { fontFamily: 'Anton', fontSize: 26, fontWeight: '400', letterSpacing: 0 },
  brandTagline: { color: 'rgba(255,255,255,0.9)', fontSize: 8, fontWeight: '700', letterSpacing: 1.25 },
  brandSince: { color: 'rgba(255,255,255,0.86)', fontSize: 9, fontWeight: '800', letterSpacing: 1.6 },
  bottom: { paddingBottom: 16 },
  eyebrow: { color: '#ECD8A4', fontSize: 9, fontWeight: '800', letterSpacing: 1.5 },
  title: { maxWidth: 330, marginTop: 10, color: '#FFFFFF', fontSize: 34, lineHeight: 39, fontWeight: '700', letterSpacing: -1.2 },
  body: { maxWidth: 335, marginTop: 9, marginBottom: 23, color: 'rgba(255,255,255,0.83)', fontSize: 13, lineHeight: 20 },
  primaryButton: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 13, borderRadius: 29, backgroundColor: Brand.colors.primary },
  pressed: { opacity: 0.86, transform: [{ scale: 0.985 }] },
  primaryLabel: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  arrow: { color: '#FFFFFF', fontSize: 20, lineHeight: 23 },
  loginButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  loginLabel: { color: 'rgba(255,255,255,0.86)', fontSize: 12 },
  loginStrong: { color: '#FFFFFF', fontWeight: '800' },
});
