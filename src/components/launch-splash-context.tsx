import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';

export type RetailerPreferences = {
  categories: string[];
  buyingRange: string;
  location: string;
  businessName: string;
  postalCode?: string;
  state?: string;
  address?: string;
  landmark?: string;
};

export type LaunchStage = 'splash' | 'welcome' | 'onboarding' | 'login' | 'complete';

const ONBOARDING_STORAGE_KEY = 'footwearkart.onboarding.v1';
const EMPTY_PREFERENCES: RetailerPreferences = { categories: [], buyingRange: '', location: '', businessName: '', postalCode: '', state: '', address: '', landmark: '' };

type LaunchSplashContextValue = {
  stage: LaunchStage;
  ready: boolean;
  alreadyOnboarded: boolean;
  preferences: RetailerPreferences;
  finishSplash: () => void;
  startOnboarding: () => void;
  openLogin: () => void;
  returnToWelcome: () => void;
  completeOnboarding: (preferences: RetailerPreferences) => Promise<void>;
};

const LaunchSplashContext = createContext<LaunchSplashContextValue | null>(null);

export function LaunchSplashProvider({ children }: PropsWithChildren) {
  const [stage, setStage] = useState<LaunchStage>('splash');
  const [ready, setReady] = useState(false);
  const [preferences, setPreferences] = useState(EMPTY_PREFERENCES);
  const [alreadyOnboarded, setAlreadyOnboarded] = useState(false);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(ONBOARDING_STORAGE_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const saved = JSON.parse(raw) as Partial<RetailerPreferences> & { complete?: boolean };
        if (!saved.complete) return;
        setPreferences({
          categories: Array.isArray(saved.categories) ? saved.categories.filter((item): item is string => typeof item === 'string') : [],
          buyingRange: typeof saved.buyingRange === 'string' ? saved.buyingRange : '',
          location: typeof saved.location === 'string' ? saved.location : '',
          businessName: typeof saved.businessName === 'string' ? saved.businessName : '',
          postalCode: typeof saved.postalCode === 'string' ? saved.postalCode : '',
          state: typeof saved.state === 'string' ? saved.state : '',
          address: typeof saved.address === 'string' ? saved.address : '',
          landmark: typeof saved.landmark === 'string' ? saved.landmark : '',
        });
        setAlreadyOnboarded(true);
      })
      .catch(() => undefined)
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);

  const finishSplash = useCallback(() => setStage(alreadyOnboarded ? 'complete' : 'welcome'), [alreadyOnboarded]);
  const startOnboarding = useCallback(() => setStage('onboarding'), []);
  const openLogin = useCallback(() => setStage('login'), []);
  const returnToWelcome = useCallback(() => setStage('welcome'), []);
  const completeOnboarding = useCallback(async (nextPreferences: RetailerPreferences) => {
    const savedPreferences = {
      ...nextPreferences,
      categories: [...new Set(nextPreferences.categories)],
      location: nextPreferences.location.trim(),
      businessName: nextPreferences.businessName.trim(),
      postalCode: nextPreferences.postalCode?.replace(/\D/g, '').slice(0, 6) ?? '',
      state: nextPreferences.state?.trim() ?? '',
      address: nextPreferences.address?.trim() ?? '',
      landmark: nextPreferences.landmark?.trim() ?? '',
    };
    await AsyncStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify({ ...savedPreferences, complete: true }));
    setPreferences(savedPreferences);
    setAlreadyOnboarded(true);
    setStage('complete');
  }, []);

  const value = useMemo(
    () => ({ stage, ready, alreadyOnboarded, preferences, finishSplash, startOnboarding, openLogin, returnToWelcome, completeOnboarding }),
    [stage, ready, alreadyOnboarded, preferences, finishSplash, startOnboarding, openLogin, returnToWelcome, completeOnboarding],
  );

  return <LaunchSplashContext.Provider value={value}>{children}</LaunchSplashContext.Provider>;
}

export function useLaunchSplash() {
  const context = useContext(LaunchSplashContext);
  if (!context) throw new Error('useLaunchSplash must be used within LaunchSplashProvider.');
  return context;
}
