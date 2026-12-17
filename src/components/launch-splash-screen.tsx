import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Animated, { FadeIn, FadeOut, useReducedMotion } from 'react-native-reanimated';
import { Brand } from '@/constants/theme';

const SCENES = [
  { headline: 'FootwearKart', subline: 'Wholesale footwear for retailers.', brand: true },
];

type Props = { onComplete: () => void; firstRun: boolean };

export function LaunchSplashScreen({ onComplete, firstRun }: Props) {
  const [scene, setScene] = useState(0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const delays = firstRun ? [300] : [120];
    let timer: ReturnType<typeof setTimeout> | undefined;
    let index = 0;
    const advance = () => {
      const duration = reducedMotion ? 120 : delays[index] ?? 300;
      timer = setTimeout(() => {
        index += 1;
        if (index >= delays.length) onComplete();
        else setScene(index);
        if (index < delays.length) advance();
      }, duration);
    };
    advance();
    return () => { if (timer) clearTimeout(timer); };
  }, [firstRun, onComplete, reducedMotion]);

  const currentScene = SCENES[scene] ?? SCENES[0];
  return (
    <View style={styles.screen} accessibilityViewIsModal>
      <StatusBar style="dark" />
      <Animated.View key={scene} entering={FadeIn.duration(reducedMotion ? 0 : 180)} exiting={FadeOut.duration(reducedMotion ? 0 : 120)} style={styles.copy}>
        <Text accessibilityLabel={currentScene.headline} accessible style={[styles.headline, currentScene.brand && styles.brand]}>{currentScene.headline}</Text>
        {currentScene.subline ? <Text style={styles.subline}>{currentScene.subline}</Text> : null}
        <Text style={styles.wholesaleOnly}>WHOLESALE ONLY</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, zIndex: 1300, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  copy: { width: '100%', maxWidth: 360, minHeight: 120, alignItems: 'center', justifyContent: 'center' },
  headline: { color: Brand.colors.ink, fontSize: 28, lineHeight: 36, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center' },
  brand: { color: Brand.colors.primary, fontSize: 38, lineHeight: 46, fontWeight: '700', letterSpacing: -0.8 },
  subline: { maxWidth: 320, marginTop: 12, color: '#66645F', fontSize: 13, lineHeight: 20, textAlign: 'center' },
  wholesaleOnly: { marginTop: 10, color: '#000000', fontSize: 12, lineHeight: 16, fontWeight: '900', letterSpacing: 1.6, textAlign: 'center' },
});
