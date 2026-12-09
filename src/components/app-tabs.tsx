import { Tabs } from 'expo-router';
import { useLaunchSplash } from '@/components/launch-splash-context';
import { useCart } from '@/components/cart-provider';
import LinearTabBar from '@/components/tab-bar/TabBar';

export default function AppTabs() {
  const { lineCount, lines, subtotal } = useCart();
  const { stage } = useLaunchSplash();
  const hideTabs = stage !== 'complete';

  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: 'none' }}
      tabBar={(props) => <LinearTabBar {...props} lineCount={lineCount} lines={lines} subtotal={subtotal} hidden={hideTabs || ['product/[productId]', 'search-results'].includes(props.state.routes[props.state.index]?.name ?? '')} />}>
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="explore" options={{ title: 'Discover' }} />
      <Tabs.Screen name="search-results" options={{ href: null, title: 'Search results' }} />
      <Tabs.Screen name="cart" options={{ title: 'Cart' }} />
      <Tabs.Screen name="profile" options={{ title: 'Account' }} />
      <Tabs.Screen name="category/[category]" options={{ href: null }} />
      <Tabs.Screen name="product/[productId]" options={{ href: null }} />
      <Tabs.Screen name="new-arrivals" options={{ href: null }} />
      <Tabs.Screen name="trending-wholesale" options={{ href: null }} />
      <Tabs.Screen name="retailer-winter-scheme" options={{ href: null, title: 'Retailer Winter Scheme' }} />
    </Tabs>
  );
}
