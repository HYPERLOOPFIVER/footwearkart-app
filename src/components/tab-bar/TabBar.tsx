import type { BottomTabBarProps } from 'expo-router/build/react-navigation/bottom-tabs';
import { Compass, House, Search, ShoppingBag, UserRound } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { productImageSource, type Product } from '@/lib/catalog';
import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { LocalizedText as Text } from '@/components/localized-text';
import { CatalogProductImage } from '@/components/catalog-skeleton';
import { Brand } from '@/constants/theme';

export type TabBarProps = BottomTabBarProps & {
  lineCount: number;
  hidden: boolean;
  renderBar: (keyboardHeight: SharedValue<number>) => ReactNode;
};

const TABS = [
  { route: 'index', label: 'Home', Icon: House },
  { route: 'explore', label: 'Discover', Icon: Compass },
  { route: 'cart', label: 'Cart', Icon: ShoppingBag },
  { route: 'profile', label: 'Account', Icon: UserRound },
] as const;

export default function TabBar({ state, navigation, lineCount, lines, subtotal, hidden }: BottomTabBarProps & { lineCount: number; lines: { product: Product }[]; subtotal: number; hidden: boolean }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => setKeyboardHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  if (hidden || keyboardHeight > 0) return null;

  const maxWidth = Math.min(width - 28, 560);
  const activateTab = (routeName: string, routeKey: string) => {
    void Haptics.selectionAsync();
    const event = navigation.emit({ type: 'tabPress', target: routeKey, canPreventDefault: true });
    const focused = state.routes[state.index]?.key === routeKey;
    if (!focused && !event.defaultPrevented) navigation.navigate(routeName);
  };

  return (
    <View pointerEvents="box-none" style={[styles.positioner, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {lineCount > 0 && state.routes[state.index]?.name !== 'cart' ? <Pressable accessibilityRole="button" accessibilityLabel={`Open cart, ${Math.round(subtotal).toLocaleString('en-IN')} rupees`} onPress={() => { void Haptics.selectionAsync(); navigation.navigate('cart'); }} style={({ pressed }) => [styles.cartFloat, { bottom: Math.max(insets.bottom, 8) + 60 + 18 }, pressed && styles.pressed]}>{productImageSource(lines.at(-1)?.product.images?.[0] || lines.at(-1)?.product.image || '') ? <CatalogProductImage source={productImageSource(lines.at(-1)?.product.images?.[0] || lines.at(-1)?.product.image || '')!} style={styles.cartFloatImage} /> : null}<View style={styles.cartFloatCopy}><Text style={styles.cartFloatTitle}>View cart</Text><Text style={styles.cartFloatTotal}>₹{Math.round(subtotal).toLocaleString('en-IN')}</Text></View><ShoppingBag size={17} color="#FFFFFF" /></Pressable> : null}
      <View style={[styles.row, { width: maxWidth }]}>
        <View style={styles.tabs}>
          {TABS.map(({ route: routeName, label, Icon }) => {
            const route = state.routes.find((item) => item.name === routeName);
            if (!route) return null;
            const selected = state.routes[state.index]?.key === route.key;
            return (
              <Pressable
                key={routeName}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                hitSlop={4}
                onPress={() => activateTab(routeName, route.key)}
                style={({ pressed }) => [styles.tab, selected && styles.selectedTab, pressed && styles.pressed]}>
                <View style={styles.iconWrap}>
                  <Icon size={21} color={selected ? Brand.colors.primary : Brand.colors.secondary} strokeWidth={selected ? 2.2 : 1.8} />
                  {routeName === 'cart' && lineCount > 0 ? <View style={styles.badge}><Text style={styles.badgeText}>{lineCount > 99 ? '99+' : lineCount}</Text></View> : null}
                </View>
                <Text style={[styles.label, selected && styles.selectedLabel]} numberOfLines={1}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Search footwear"
          hitSlop={4}
          onPress={() => { void Haptics.selectionAsync(); navigation.navigate('explore'); }}
          style={({ pressed }) => [styles.searchButton, pressed && styles.pressed]}>
          <Search size={21} color={Brand.colors.primary} strokeWidth={1.9} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  positioner: { position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 999, elevation: 24, alignItems: 'center', backgroundColor: 'transparent' },
  cartFloat: { position: 'absolute', right: 18, height: 58, minWidth: 190, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 8, borderRadius: 30, backgroundColor: Brand.colors.ink, elevation: 8, shadowColor: Brand.colors.ink, shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 5 } },
  cartFloatImage: { width: 42, height: 42, borderRadius: 22, backgroundColor: '#FFFFFF' },
  cartFloatCopy: { flex: 1, gap: 2 },
  cartFloatTitle: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  cartFloatTotal: { color: '#DDD9CF', fontSize: 10, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 14 },
  tabs: { flex: 1, height: 64, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 6, borderRadius: 32, backgroundColor: Brand.colors.surface, borderWidth: 1, borderColor: Brand.colors.line, elevation: 6, shadowColor: Brand.colors.ink, shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  tab: { flex: 1, minWidth: 48, height: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 24, gap: 2 },
  selectedTab: { backgroundColor: Brand.colors.tint },
  iconWrap: { position: 'relative', width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  label: { color: Brand.colors.secondary, fontSize: 10, lineHeight: 12, fontWeight: '600' },
  selectedLabel: { color: Brand.colors.primary },
  badge: { position: 'absolute', top: -5, right: -9, minWidth: 15, height: 15, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#C84938' },
  badgeText: { color: '#FFFFFF', fontSize: 8, fontWeight: '800' },
  searchButton: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 26, backgroundColor: Brand.colors.surface, borderWidth: 1, borderColor: Brand.colors.line, elevation: 4, shadowColor: Brand.colors.ink, shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  pressed: { opacity: 0.72 },
});
