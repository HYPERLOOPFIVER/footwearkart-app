import { Gift, Heart, Package, Search, ShoppingBag, UserRound } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

const ITEMS = [
  { id: 'account', title: 'Account', detail: 'Retailer profile', Icon: UserRound },
  { id: 'orders', title: 'Orders', detail: 'Track purchases', Icon: Package },
  { id: 'saved', title: 'Saved styles', detail: 'Your shortlist', Icon: Heart },
  { id: 'rewards', title: 'Rewards', detail: 'Your benefits', Icon: Gift },
  { id: 'catalog', title: 'Browse footwear', detail: 'Explore the catalog', Icon: Search },
  { id: 'cart', title: 'Shopping bag', detail: 'Review your cart', Icon: ShoppingBag },
] as const;

export type MenuAction = typeof ITEMS[number]['id'];

export default function MenuPanel({ progress, onAction, active }: { progress: SharedValue<number>; onAction: (action: MenuAction) => void; active: boolean }) {
  const panelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.18, 1], [0, 0, 1]),
    transform: [{ translateY: interpolate(progress.get(), [0, 1], [18, 0]) }],
  }));

  return (
    <Animated.View pointerEvents={active ? 'box-none' : 'none'} style={[styles.panel as ViewStyle, panelStyle]}>
      <Text style={styles.heading as TextStyle}>Your FootwearKart</Text>
      <Text style={styles.subheading as TextStyle}>Everything for your store, in one place.</Text>
      <View style={styles.divider as ViewStyle} />
      {ITEMS.map(({ id, title, detail, Icon }, index) => (
        <MenuRow key={id} index={index} progress={progress} onPress={() => onAction(id)} title={title} detail={detail} Icon={Icon} />
      ))}
    </Animated.View>
  );
}

function MenuRow({ index, progress, onPress, title, detail, Icon }: { index: number; progress: SharedValue<number>; onPress: () => void; title: string; detail: string; Icon: typeof UserRound }) {
  const style = useAnimatedStyle(() => {
    const start = Math.min(0.74, 0.18 + index * 0.055);
    return {
      opacity: interpolate(progress.get(), [0, start, Math.min(1, start + 0.16)], [0, 0, 1]),
      transform: [{ translateY: interpolate(progress.get(), [0, 1], [-10, 0]) }],
    };
  });

  return (
    <Animated.View style={[styles.rowWrap as ViewStyle, style]}>
      <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.row as ViewStyle, pressed && styles.pressed as ViewStyle]}>
        <View style={styles.iconBox as ViewStyle}><Icon size={17} color="#34322C" strokeWidth={1.8} /></View>
        <View style={styles.copy as ViewStyle}><Text style={styles.title as TextStyle}>{title}</Text><Text style={styles.detail as TextStyle}>{detail}</Text></View>
        <Text style={styles.chevron as TextStyle}>›</Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 3, paddingHorizontal: 17, paddingTop: 17, paddingBottom: 10 },
  heading: { color: '#181815', fontSize: 18, fontWeight: '700', letterSpacing: -0.35 },
  subheading: { marginTop: 3, color: '#77736B', fontSize: 10 },
  divider: { height: StyleSheet.hairlineWidth, marginTop: 13, marginBottom: 6, backgroundColor: 'rgba(60,57,50,0.14)' },
  rowWrap: { height: 44 },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 13, paddingHorizontal: 5 },
  pressed: { backgroundColor: 'rgba(255,255,255,0.55)' },
  iconBox: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.65)' },
  copy: { flex: 1, gap: 1 },
  title: { color: '#25241F', fontSize: 11, fontWeight: '600' },
  detail: { color: '#827F77', fontSize: 9 },
  chevron: { color: '#98948C', fontSize: 20 },
});
