import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import MaskedView from '@react-native-masked-view/masked-view';
import { Platform, StyleSheet, View } from 'react-native';
import type { ReactNode } from 'react';

type Props = { children?: ReactNode; style?: object; radius?: number; intensity?: number };

export default function GlassMaterial({ children, style, radius = 30, intensity = 42 }: Props) {
  return (
    <View style={[styles.clip, { borderRadius: radius }, style]}>
      <BlurView intensity={intensity} tint="light" style={StyleSheet.absoluteFill} />
      <LinearGradient
        colors={Platform.OS === 'ios' ? ['rgba(255,255,255,0.78)', 'rgba(255,255,255,0.56)'] : ['rgba(255,255,255,0.94)', 'rgba(250,249,246,0.90)']}
        style={StyleSheet.absoluteFill}
      />
      {children}
      <MaskedView
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        maskElement={<View style={[styles.borderMask, { borderRadius: radius }]} />}
      >
        <LinearGradient colors={['rgba(255,255,255,0.95)', 'rgba(255,255,255,0.18)', 'rgba(255,255,255,0.72)']} style={StyleSheet.absoluteFill} />
      </MaskedView>
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.56)', backgroundColor: 'rgba(248,247,243,0.78)' },
  borderMask: { flex: 1, borderWidth: 1, borderColor: '#fff' },
});
