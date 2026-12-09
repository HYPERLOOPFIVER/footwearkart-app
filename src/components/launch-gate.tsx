import { useLaunchSplash } from '@/components/launch-splash-context';
import { LaunchSplashScreen } from '@/components/launch-splash-screen';
import { LaunchWelcomeScreen } from '@/components/launch-welcome-screen';
import { OnboardingFlow } from '@/components/onboarding-flow';
import { useSavedProducts } from '@/components/saved-products-context';
import { auth } from '@/lib/firebase';
import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

export function LaunchGate() {
  const pathname = usePathname();
  const previousPathname = useRef(pathname);
  const { stage, ready, alreadyOnboarded, preferences, finishSplash, startOnboarding, openLogin, returnToWelcome, completeOnboarding } = useLaunchSplash();
  const { authReady } = useSavedProducts();
  const hasSignedInUser = Boolean(auth?.currentUser && !auth.currentUser.isAnonymous);
  const [splashFinished, setSplashFinished] = useState(false);
  const handleSplashComplete = useCallback(() => setSplashFinished(true), []);

  useEffect(() => {
    if (stage === 'splash' && ready && splashFinished) finishSplash();
  }, [finishSplash, ready, splashFinished, stage]);

  useEffect(() => {
    if (!ready || !authReady) return;
    if (!hasSignedInUser && stage === 'complete') {
      returnToWelcome();
      if (pathname !== '/') router.replace('/');
      return;
    }
    if (!hasSignedInUser && stage === 'welcome' && pathname !== '/') router.replace('/');
  }, [authReady, hasSignedInUser, pathname, ready, returnToWelcome, stage]);

  useEffect(() => {
    const changed = previousPathname.current !== pathname;
    previousPathname.current = pathname;
    if (changed && stage === 'login' && pathname !== '/profile') returnToWelcome();
  }, [pathname, returnToWelcome, stage]);

  if (stage === 'splash') return <LaunchSplashScreen firstRun={!alreadyOnboarded} onComplete={handleSplashComplete} />;
  if (!ready) return <LaunchSplashScreen firstRun={!alreadyOnboarded} onComplete={handleSplashComplete} />;
  // Let the app render while Firebase restores a returning user's session.
  // Once auth settles, the effect below will route signed-out users to welcome.
  if (stage === 'complete' && !authReady) return null;
  if (stage === 'welcome' || (stage === 'complete' && authReady && !hasSignedInUser)) {
    return <LaunchWelcomeScreen
      onContinue={startOnboarding}
      onLogin={() => {
        openLogin();
        router.replace({ pathname: '/profile', params: { auth: 'signin' } });
      }}
    />;
  }
  if (stage === 'onboarding') {
    return <OnboardingFlow initialPreferences={preferences} onBackToWelcome={returnToWelcome} onComplete={completeOnboarding} />;
  }
  return null;
}
