import { Compass, House, PackageCheck, UserRound } from 'lucide-react-native';
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';

const ICONS = [House, Compass, PackageCheck, UserRound] as const;
const LABELS = ['Home', 'Discover', 'Cart', 'Account'] as const;

type Props = {
  index: number;
  selected: boolean;
  menuProgress: SharedValue<number>;
  searchProgress: SharedValue<number>;
  width: number;
  badge?: number;
  onPress: () => void;
  onMenuPress?: () => void;
};

export default function TabIcon({ index, selected, menuProgress, searchProgress, width, badge, onPress, onMenuPress }: Props) {
  const Icon = ICONS[index] ?? House;
  const activate = () => {
    void Haptics.selectionAsync();
    onPress();
  };
  const openMenu = () => {
    if (!onMenuPress) return;
    void Haptics.selectionAsync();
    onMenuPress();
  };
  const animatedStyle = useAnimatedStyle(() => {
    const menu = menuProgress.get();
    const search = searchProgress.get();
    return {
      opacity: interpolate(search, [0, 1], [1, index === 0 ? 0.2 : 0]),
      transform: [
        { translateY: interpolate(menu, [0, 1], [0, index === 3 ? 0 : -6]) },
        { scale: interpolate(menu, [0, 1], [1, index === 3 ? 1 : 0.9]) },
      ],
    };
  });

  return (
    <Animated.View style={[styles.cell, { width }, animatedStyle]}>
      <Pressable accessibilityRole="tab" accessibilityLabel={LABELS[index]} accessibilityHint={onMenuPress ? 'Long press to open more account options' : undefined} accessibilityState={{ selected }} onPress={activate} onLongPress={onMenuPress ? openMenu : undefined} pressRetentionOffset={12} style={({ pressed }) => [styles.button, selected && styles.selected, pressed && styles.pressed]}>
        <View style={styles.iconWrap}>
          <Icon size={20} strokeWidth={selected ? 2.2 : 1.75} color={selected ? '#191916' : '#6E6B64'} />
          {badge ? <View style={styles.badge}><Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text></View> : null}
        </View>
        {selected ? <Text numberOfLines={1} style={styles.label}>{LABELS[index]}</Text> : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cell: { height: 48, justifyContent: 'center', alignItems: 'center' },
  button: { minWidth: 42, height: 44, paddingHorizontal: 9, alignItems: 'center', justifyContent: 'center', borderRadius: 23, gap: 2 },
  selected: { backgroundColor: 'rgba(255,255,255,0.88)', shadowColor: '#77736A', shadowOpacity: 0.12, shadowRadius: 7, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  pressed: { opacity: 0.76, transform: [{ scale: 0.96 }] },
  iconWrap: { position: 'relative', width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -5, right: -8, minWidth: 15, height: 15, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#C84938' },
  badgeText: { color: '#fff', fontSize: 8, fontWeight: '800' },
  label: { color: '#25241F', fontSize: 9, lineHeight: 10, fontWeight: '700' },
});
