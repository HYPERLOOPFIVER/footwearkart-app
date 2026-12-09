import { useReanimatedKeyboardAnimation } from 'react-native-keyboard-controller';
import type { TabBarProps } from './TabBar';

export default function KeyboardAwareTabBar(props: TabBarProps) {
  const { height } = useReanimatedKeyboardAnimation();
  return props.renderBar(height);
}
