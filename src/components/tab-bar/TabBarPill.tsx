import Animated, { cancelAnimation, interpolate, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { StyleSheet } from 'react-native';
import GlassMaterial from './GlassMaterial';
import MenuPanel, { type MenuAction } from './MenuPanel';
import TabIcon from './TabIcon';
import { BOUNCY_SPRING, PILL_HEIGHT, PILL_RADIUS } from './constants';

type Props = {
  width: number;
  tabWidth: number;
  selectedIndex: number;
  lineCount: number;
  menuProgress: SharedValue<number>;
  searchProgress: SharedValue<number>;
  menuOpen: boolean;
  onTabPress: (index: number) => void;
  onMenuToggle: () => void;
  onMenuAction: (action: MenuAction) => void;
};

export default function TabBarPill({ width, tabWidth, selectedIndex, lineCount, menuProgress, searchProgress, menuOpen, onTabPress, onMenuToggle, onMenuAction }: Props) {
  const squeeze = useSharedValue(1);
  const animatePress = (index: number) => {
    cancelAnimation(squeeze);
    squeeze.set(withSequence(withTiming(0.7, { duration: 80 }), withTiming(0.85, { duration: 100 }), withSpring(1, BOUNCY_SPRING)));
    onTabPress(index);
  };
  const heightStyle = useAnimatedStyle(() => ({
    height: interpolate(menuProgress.get(), [0, 1], [PILL_HEIGHT, 420]),
    borderRadius: interpolate(menuProgress.get(), [0, 1], [PILL_RADIUS, 28]),
  }));
  const railStyle = useAnimatedStyle(() => ({
    transform: [
      { scaleX: squeeze.get() },
    ],
  }));

  return (
    <Animated.View style={[styles.outer, { width }, heightStyle]}>
      <GlassMaterial radius={menuOpen ? 28 : PILL_RADIUS} intensity={42} style={styles.glass}>
        <MenuPanel progress={menuProgress} onAction={onMenuAction} active={menuOpen} />
        <Animated.View style={[styles.rail, { width }, railStyle]}>
          {[0, 1, 2].map((index) => (
            <TabIcon key={index} index={index} width={tabWidth} selected={selectedIndex === index} menuProgress={menuProgress} searchProgress={searchProgress} onPress={() => animatePress(index)} badge={index === 2 ? lineCount : undefined} />
          ))}
          <TabIcon index={3} width={tabWidth} selected={selectedIndex === 3} menuProgress={menuProgress} searchProgress={searchProgress} onPress={() => animatePress(3)} onMenuPress={onMenuToggle} />
        </Animated.View>
      </GlassMaterial>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  outer: { overflow: 'hidden', borderRadius: PILL_RADIUS },
  glass: { flex: 1, borderRadius: PILL_RADIUS },
  rail: { position: 'absolute', bottom: 3, left: 0, height: PILL_HEIGHT - 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});
