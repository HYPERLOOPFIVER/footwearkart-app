import { DefaultTheme, ThemeProvider } from 'expo-router';

import AppTabs from '@/components/app-tabs';
import { CartProvider } from '@/components/cart-provider';
import { CatalogProvider } from '@/components/catalog-provider';
import { LanguageProvider } from '@/components/language-context';
import { LaunchGate } from '@/components/launch-gate';
import { LaunchSplashProvider } from '@/components/launch-splash-context';
import { SavedProductsProvider } from '@/components/saved-products-context';
import Constants from 'expo-constants';
import type { ComponentType, ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

export default function TabLayout() {
  const app = (
    <ThemeProvider value={DefaultTheme}>
      <LaunchSplashProvider>
        <CatalogProvider>
          <SavedProductsProvider>
            <CartProvider>
              <LanguageProvider>
                <AppTabs />
                <LaunchGate />
              </LanguageProvider>
            </CartProvider>
          </SavedProductsProvider>
        </CatalogProvider>
      </LaunchSplashProvider>
    </ThemeProvider>
  );

  let KeyboardProvider: ComponentType<{ children: ReactNode }> | null = null;
  if (Constants.appOwnership !== 'expo') {
    try {
      // Expo Go does not include this native module; only load it in standalone/development builds.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      KeyboardProvider = require('react-native-keyboard-controller').KeyboardProvider as ComponentType<{ children: ReactNode }>;
    } catch { /* Keep the Keyboard event fallback available if the native module is absent. */ }
  }
  return <GestureHandlerRootView style={{ flex: 1 }}>{KeyboardProvider ? <KeyboardProvider>{app}</KeyboardProvider> : app}</GestureHandlerRootView>;
}
