/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#101B5A',
    background: '#FFFFFF',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#F0F5FF',
    textSecondary: '#69738A',
    accent: '#063DBA',
    onAccent: '#FFFFFF',
    accentSoft: '#E6ECF8',
  },
  dark: {
    text: '#101B5A',
    background: '#FFFFFF',
    backgroundElement: '#FFFFFF',
    backgroundSelected: '#F0F5FF',
    textSecondary: '#69738A',
    accent: '#063DBA',
    onAccent: '#FFFFFF',
    accentSoft: '#E6ECF8',
  },
} as const;

export const Brand = {
  colors: {
    ink: '#101B5A',
    primary: '#063DBA',
    secondary: '#69738A',
    canvas: '#F6F8FC',
    surface: '#FFFFFF',
    line: '#E6ECF8',
    tint: '#F0F5FF',
    success: '#1F7A4D',
    warning: '#8A6519',
    danger: '#A32A35',
  },
  radius: {
    control: 16,
    card: 22,
    hero: 28,
    pill: 999,
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'sans-serif',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
