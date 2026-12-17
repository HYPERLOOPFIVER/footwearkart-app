import { useLanguage, type AppLanguage } from '@/components/language-context';
import type { RetailerPreferences } from '@/components/launch-splash-context';
import {
    distanceFromStoreCoordinates,
    estimateDistanceFromStore,
    calculateDeliveryEstimate,
    saveStoreLocation,
} from '@/lib/delivery';
import { lookupIndiaPin } from '@/lib/india-pincode';
import { recordUserInteraction } from '@/lib/user-activity';
import { auth, db } from '@/lib/firebase';
import * as Haptics from 'expo-haptics';
import * as Location from 'expo-location';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, type User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ArrowLeft, Check, Clock3, Eye, EyeOff, Globe, LocateFixed, MapPin } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, BackHandler, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand } from '@/constants/theme';

const CATEGORIES = [
  'Hawai Slippers',
  'Sneakers',
  'Slippers',
  'Sandals',
  'Loose Products',
  'School Shoes',
  'Formal Shoes',
];

const BUYING_RANGES = ['₹100–₹200', '₹200–₹500', '₹500–₹2,000+'];
const ONBOARDING_STEP_COUNT = 7;
const EMPTY_PREFERENCES: RetailerPreferences = { categories: [], buyingRange: '', location: '', businessName: '', postalCode: '', state: '', address: '', landmark: '' };
type Props = {
  initialPreferences: RetailerPreferences;
  onBackToWelcome: () => void;
  onComplete: (preferences: RetailerPreferences) => Promise<void>;
};

export function OnboardingFlow({ initialPreferences, onBackToWelcome, onComplete }: Props) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { language, setLanguage } = useLanguage();

  const [step, setStep] = useState(0);
  const [preferences, setPreferences] = useState<RetailerPreferences>(initialPreferences ?? EMPTY_PREFERENCES);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [joined, setJoined] = useState(false);

  // Store Location GPS Detection
  const [detectedCoords, setDetectedCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [detectingLocation, setDetectingLocation] = useState(false);
  const [pinLookupStatus, setPinLookupStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [pinLookupError, setPinLookupError] = useState('');
  const [pinLookupRetry, setPinLookupRetry] = useState(0);
  const [pinPostOffice, setPinPostOffice] = useState('');

  const cleanPhone = useMemo(() => phone.replace(/\D/g, '').slice(-10), [phone]);

  // Use the saved PIN area to estimate the delivery window.
  const calculatedDistance = useMemo(() => {
    if (detectedCoords) {
      return distanceFromStoreCoordinates(detectedCoords.latitude, detectedCoords.longitude);
    }
    if (preferences.location.trim()) return estimateDistanceFromStore([preferences.location, preferences.state].filter(Boolean).join(', '));
    return null;
  }, [detectedCoords, preferences.location, preferences.state]);
  const deliveryEstimate = useMemo(() => calculateDeliveryEstimate(calculatedDistance), [calculatedDistance]);

  useEffect(() => {
    const postalCode = preferences.postalCode || '';
    if (!/^[1-9]\d{5}$/.test(postalCode)) return;

    let active = true;
    let requestController: AbortController | null = null;
    let requestTimeout: ReturnType<typeof setTimeout> | undefined;
    let requestTimedOut = false;
    const debounce = setTimeout(() => {
      requestController = new AbortController();
      setPinLookupStatus('loading');
      setPinLookupError('');
      requestTimeout = setTimeout(() => {
        requestTimedOut = true;
        requestController?.abort();
      }, 10_000);

      void lookupIndiaPin(postalCode, requestController.signal)
        .then((result) => {
          if (!active) return;
          if (result.latitude !== null && result.longitude !== null) {
            setDetectedCoords({ latitude: result.latitude, longitude: result.longitude });
          }
          setPinPostOffice(result.postOffice);
          setPreferences((current) => current.postalCode === postalCode
            ? { ...current, location: result.district, state: result.state }
            : current);
          setPinLookupStatus('success');
        })
        .catch((cause: unknown) => {
          if (!active) return;
          setPinPostOffice('');
          setPinLookupStatus('error');
          setPinLookupError(requestTimedOut
            ? language === 'hi' ? 'PIN खोजने में समय लग रहा है। फिर से कोशिश करें।' : 'PIN lookup timed out. Try again.'
            : cause instanceof Error && cause.message.toLowerCase().includes('not found')
              ? language === 'hi' ? 'यह PIN नहीं मिला। 6 अंक जाँचें।' : 'PIN not found. Check the 6 digits.'
              : language === 'hi' ? 'PIN की जानकारी नहीं मिल सकी। फिर से कोशिश करें।' : 'Could not look up this PIN. Try again.');
        })
        .finally(() => { if (requestTimeout) clearTimeout(requestTimeout); });
    }, 450);

    return () => {
      active = false;
      clearTimeout(debounce);
      if (requestTimeout) clearTimeout(requestTimeout);
      requestController?.abort();
    };
  }, [language, pinLookupRetry, preferences.postalCode]);

  useEffect(() => {
    if (!joined) return;
    const completeTimer = setTimeout(() => {
      void onComplete(preferences).catch(() => {
        setJoined(false);
        setError('Your account is ready, but we could not save this device setup. Please try again.');
      });
    }, 650);
    return () => clearTimeout(completeTimer);
  }, [joined, onComplete, preferences]);

  const toggleCategory = useCallback((category: string) => {
    const wasSelected = preferences.categories.includes(category);
    recordUserInteraction({ action: wasSelected ? 'preference.category_remove' : 'preference.category_add', targetType: 'category', targetId: category, route: '/onboarding' });
    setPreferences((current) => ({
      ...current,
      categories: current.categories.includes(category)
        ? current.categories.filter((item) => item !== category)
        : [...current.categories, category],
    }));
    setError('');
    void Haptics.selectionAsync();
  }, [preferences.categories]);

  const handleLanguageChange = (lang: AppLanguage) => {
    void Haptics.selectionAsync();
    setLanguage(lang);
  };

  const handleAutoDetectLocation = async () => {
    setError('');
    setDetectingLocation(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setError(language === 'hi' ? 'लोकेशन की अनुमति अस्वीकृत। कृपया शहर या पिन कोड टाइप करें।' : 'Location permission denied. Enter your city or PIN code.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      setDetectedCoords({ latitude, longitude });

      let resolvedCity = '';
      let resolvedState = '';
      let resolvedPostalCode = '';
      try {
        const [geo] = await Location.reverseGeocodeAsync({ latitude, longitude });
        if (geo) {
          resolvedCity = geo.city || geo.subregion || geo.district || '';
          resolvedState = geo.region || '';
          resolvedPostalCode = geo.postalCode || '';
        }
      } catch {
        // fallback
      }

      setPreferences((cur) => ({
        ...cur,
        location: resolvedCity || cur.location,
        state: resolvedState || cur.state,
        postalCode: resolvedPostalCode.replace(/\D/g, '').slice(0, 6) || cur.postalCode,
      }));
      const dist = distanceFromStoreCoordinates(latitude, longitude);
      await saveStoreLocation({
        location: resolvedCity || preferences.location,
        state: resolvedState || preferences.state,
        postalCode: resolvedPostalCode || preferences.postalCode,
        latitude,
        longitude,
        distanceKm: dist,
      });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      setError(language === 'hi' ? 'लोकेशन नहीं खोजी जा सकी। कृपया शहर या पिन लिखें।' : 'Could not detect location. Please enter manually.');
    } finally {
      setDetectingLocation(false);
    }
  };

  const saveAccountProfile = useCallback(
    async (user: User, createdNow: boolean) => {
      if (!db) throw new Error('Account setup is unavailable because Firebase is not configured.');
      const profileRef = doc(db, 'users', user.uid);
      const existing = createdNow ? null : await getDoc(profileRef);
      const dist = calculatedDistance;

      await setDoc(
        profileRef,
        {
          name: preferences.businessName.trim() || 'Retailer',
          businessName: preferences.businessName.trim() || 'My Store',
          location: preferences.location.trim(),
          state: preferences.state?.trim() || '',
          postalCode: preferences.postalCode || '',
          address: preferences.address?.trim() || '',
          landmark: preferences.landmark?.trim() || '',
          latitude: detectedCoords?.latitude ?? null,
          longitude: detectedCoords?.longitude ?? null,
          phone: `+91${cleanPhone}`,
          categories: preferences.categories,
          buyingRange: preferences.buyingRange,
          distanceFromSiwanKm: dist,
          ...(!existing?.exists() ? { createdAt: serverTimestamp() } : {}),
          updatedAt: serverTimestamp(),
          onboardingVersion: 1,
        },
        { merge: true }
      );

      // Keep this location with the new retailer account on this device.
      await saveStoreLocation({
        location: preferences.location.trim(),
        state: preferences.state?.trim() || '',
        postalCode: preferences.postalCode || '',
        address: preferences.address?.trim() || '',
        landmark: preferences.landmark?.trim() || '',
        latitude: detectedCoords?.latitude ?? null,
        longitude: detectedCoords?.longitude ?? null,
        distanceKm: dist,
      }, user.uid);

      Keyboard.dismiss();
      setJoined(true);
      recordUserInteraction({ action: createdNow ? 'account.create' : 'account.sign_in', targetType: 'account', route: '/onboarding' });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    [calculatedDistance, cleanPhone, detectedCoords, preferences]
  );

  const createPasswordAccount = async () => {
    setError('');
    if (cleanPhone.length !== 10) {
      setError(language === 'hi' ? 'मान्य 10 अंकों का मोबाइल नंबर दर्ज करें।' : 'Enter a valid 10-digit mobile number.');
      return;
    }
    if (password.length < 6) {
      setError(language === 'hi' ? 'कम से कम 6 अक्षरों का पासवर्ड चुनें।' : 'Choose a password with at least 6 characters.');
      return;
    }
    if (!auth || !db) {
      setError('Firebase account setup is unavailable. Check the Firebase configuration.');
      return;
    }
    setBusy(true);
    try {
      const email = `wa_91${cleanPhone}@auth.footwearbazar.invalid`;
      let credential;
      let createdNow = false;
      try {
        credential = await createUserWithEmailAndPassword(auth, email, password);
        createdNow = true;
      } catch (cause) {
        if ((cause as { code?: string }).code !== 'auth/email-already-in-use') throw cause;
        credential = await signInWithEmailAndPassword(auth, email, password);
      }
      await saveAccountProfile(credential.user, createdNow);
    } catch (cause) {
      const code = (cause as { code?: string }).code;
      setError(
        code === 'auth/operation-not-allowed'
          ? 'Enable Email/Password sign-in in Firebase Authentication to create an account.'
          : cause instanceof Error
          ? cause.message
          : 'Your account could not be created.'
      );
    } finally {
      setBusy(false);
    }
  };

  const goNext = () => {
    setError('');
    if (step === 1 && !preferences.categories.length) {
      setError(language === 'hi' ? 'अपने फीड के लिए कम से कम एक श्रेणी चुनें।' : 'Choose at least one category to build your feed.');
      return;
    }
    if (step === 4) {
      const pinAreaAvailable = pinLookupStatus === 'success' || Boolean(detectedCoords && preferences.location.trim());
      if (!/^[1-9]\d{5}$/.test(preferences.postalCode || '') || !pinAreaAvailable || !preferences.location.trim()) {
        setError(language === 'hi' ? 'पहले सही 6 अंकों का PIN दर्ज करें और उसका क्षेत्र लोड होने दें।' : 'Enter a valid 6-digit PIN and wait for its area to load.');
        return;
      }
      if (!preferences.address?.trim()) {
        setError(language === 'hi' ? 'डिलीवरी के लिए दुकान का पूरा पता दर्ज करें।' : 'Enter the shop number, market, street, or area for delivery.');
        return;
      }
      if (calculatedDistance === null) {
        setError(language === 'hi' ? 'इस PIN के लिए डिलीवरी का अनुमान नहीं मिल सका। GPS लोकेशन इस्तेमाल करें।' : 'Delivery timing is unavailable for this PIN. Use GPS to estimate it.');
        return;
      }
    }
    if (step === 5 && cleanPhone.length !== 10) {
      setError(language === 'hi' ? 'मान्य 10 अंकों का मोबाइल नंबर दर्ज करें।' : 'Enter a valid 10-digit mobile number.');
      return;
    }
    Keyboard.dismiss();
    setStep((current) => Math.min(ONBOARDING_STEP_COUNT - 1, current + 1));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const goBack = useCallback(() => {
    if (step === 0) {
      onBackToWelcome();
      return;
    }
    setError('');
    setStep((current) => Math.max(0, current - 1));
    void Haptics.selectionAsync();
  }, [onBackToWelcome, step]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;

    const backSubscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy || joined) return true;
      goBack();
      return true;
    });

    return () => backSubscription.remove();
  }, [busy, goBack, joined]);

  if (joined) {
    return (
      <View style={[styles.successScreen, { paddingTop: insets.top, paddingBottom: insets.bottom }]} accessibilityViewIsModal>
        <Animated.View
          entering={FadeInDown.duration(reducedMotion ? 0 : 480)}
          style={styles.successCopy}
        >
          <Text style={styles.successTitle}>
            {language === 'hi' ? 'फुटवेयरकार्ट में स्वागत है,' : 'Thanks for joining FootwearKart,'}
          </Text>
          <Text style={styles.successName}>{preferences.businessName.trim() || 'Retailer'}.</Text>
          <Text style={styles.successBody}>
            {language === 'hi' ? 'आपकी थोक खरीदारी का सफ़र यहाँ से शुरू होता है।' : 'Your footwear journey starts here.'}
          </Text>
        </Animated.View>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + 9, paddingBottom: Math.max(insets.bottom, 14) }]} accessibilityViewIsModal>
      {/* Top Header */}
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={step === 0 ? 'Back to welcome' : 'Previous step'}
          onPress={goBack}
          style={styles.backButton}
        >
          <ArrowLeft size={18} color="#282823" />
        </Pressable>

        <View style={styles.brandLockup}><Text style={styles.brand}>FootwearKart</Text><Text style={styles.brandTagline}>WHOLESALE FOOTWEAR</Text></View>

        <View style={styles.topSpacer} />
      </View>

      {/* Progress through setup */}
      <View style={[styles.progressWrap, step === 1 && styles.categoryProgressWrap]}>
        <Text style={styles.progressLabel}>{language === 'hi' ? `चरण ${step + 1} / ${ONBOARDING_STEP_COUNT}` : `Step ${step + 1} of ${ONBOARDING_STEP_COUNT}`}</Text>
        <View style={styles.progressTrack}>
          <View style={[styles.progressValue, { width: `${((step + 1) / ONBOARDING_STEP_COUNT) * 100}%` }]} />
        </View>
      </View>

      <KeyboardAvoidingView style={styles.avoiding} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          key={step}
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* STEP 0: Language */}
          {step === 0 ? (
            <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(350)}>
              <View style={styles.stepIntro}>
                <View style={styles.stepIcon}><Globe size={22} color={Brand.colors.primary} /></View>
                <Text style={styles.title}>{language === 'hi' ? 'अपनी भाषा चुनें' : 'Choose your language'}</Text>
                <Text style={styles.body}>{language === 'hi' ? 'आप इसे बाद में भी बदल सकते हैं।' : 'You can change this later in your account.'}</Text>
              </View>
              <View style={styles.languageOptionsRow}>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: language === 'en' }} onPress={() => handleLanguageChange('en')} style={[styles.languageOption, language === 'en' && styles.languageOptionSelected]}>
                  <Text style={[styles.languageOptionTitle, language === 'en' && styles.languageOptionTitleSelected]}>English</Text>
                  {language === 'en' ? <Check size={16} color={Brand.colors.primary} strokeWidth={3} /> : null}
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityState={{ selected: language === 'hi' }} onPress={() => handleLanguageChange('hi')} style={[styles.languageOption, language === 'hi' && styles.languageOptionSelected]}>
                  <Text style={[styles.languageOptionTitle, language === 'hi' && styles.languageOptionTitleSelected]}>हिन्दी (Hindi)</Text>
                  {language === 'hi' ? <Check size={16} color={Brand.colors.primary} strokeWidth={3} /> : null}
                </Pressable>
              </View>
            </Animated.View>
          ) : null}

          {/* STEP 1: Product categories */}
          {step === 1 ? (
            <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(350)}>
              <Text style={styles.title}>
                {language === 'hi' ? 'आप क्या बेचते हैं?' : 'What do you sell?'}
              </Text>
              <Text style={[styles.body, styles.categoryBody]}>
                {language === 'hi'
                  ? 'अपनी दुकान की फुटवेयर श्रेणियाँ चुनें ताकि हम आपके लिए सही उत्पाद और सिफारिशें दिखा सकें।'
                  : 'Choose the footwear you stock. We’ll use it to shape your personalized retailer feed.'}
              </Text>

              <View style={styles.categoryList}>
                {CATEGORIES.map((category, index) => {
                  const selected = preferences.categories.includes(category);
                  return (
                    <Pressable
                      key={category}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: selected }}
                      onPress={() => toggleCategory(category)}
                      style={[styles.categoryRow, selected && styles.categoryRowSelected, index === CATEGORIES.length - 1 && styles.categoryRowLast]}
                    >
                      <Text numberOfLines={1} style={[styles.categoryName, selected && styles.categoryNameSelected]}>
                        {category}
                      </Text>
                      <View style={[styles.selectionMark, selected && styles.selectionMarkSelected]}>
                        {selected ? <Check size={13} color="#FFFFFF" strokeWidth={3} /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.selectionHint}>{preferences.categories.length ? `${preferences.categories.length} selected` : 'Select at least one category'}</Text>

            </Animated.View>
          ) : null}

          {/* STEP 2: Typical customer price range */}
          {step === 2 ? (
            <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(350)}>
              <Text style={styles.title}>{language === 'hi' ? 'आपके ग्राहक किस कीमत में खरीदते हैं?' : 'What do your customers usually spend?'}</Text>
              <Text style={styles.body}>{language === 'hi' ? 'इससे हम आपके लिए सही कीमत वाले उत्पाद दिखा सकेंगे।' : 'This helps us bring relevant price points forward in your catalogue.'}</Text>
              <Text style={styles.sectionLabel}>{language === 'hi' ? 'सामान्य ग्राहक मूल्य सीमा' : 'Typical customer price range'}</Text>
              <View style={styles.rangeList}>
                {BUYING_RANGES.map((range) => {
                  const selected = preferences.buyingRange === range;
                  return <Pressable key={range} accessibilityRole="radio" accessibilityState={{ selected }} onPress={() => { setPreferences((current) => ({ ...current, buyingRange: current.buyingRange === range ? '' : range })); void Haptics.selectionAsync(); }} style={[styles.rangeOption, selected && styles.rangeOptionSelected]}>
                    <Text style={[styles.rangeLabel, selected && styles.rangeLabelSelected]}>{range}</Text>
                    <View style={[styles.selectionMark, selected && styles.selectionMarkSelected]}>{selected ? <Check size={13} color="#FFFFFF" strokeWidth={3} /> : null}</View>
                  </Pressable>;
                })}
              </View>
            </Animated.View>
          ) : null}

          {/* STEP 3: Store name */}
          {step === 3 ? (
            <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(350)}>
              <Text style={styles.title}>{language === 'hi' ? 'आपकी दुकान का नाम क्या है?' : 'What is your store called?'}</Text>
              <Text style={styles.body}>{language === 'hi' ? 'यह नाम आपके रिटेलर प्रोफ़ाइल और ऑर्डर में दिखेगा।' : 'We’ll use this on your retailer profile and orders.'}</Text>
              <Text style={styles.fieldLabel}>{language === 'hi' ? 'दुकान / व्यवसाय का नाम · वैकल्पिक' : 'Store or business name · optional'}</Text>
              <TextInput
                value={preferences.businessName}
                onChangeText={(val) => setPreferences((cur) => ({ ...cur, businessName: val }))}
                placeholder={language === 'hi' ? 'उदा. न्यू जनता फुटवेयर' : 'e.g. Modern Footwear Store'}
                placeholderTextColor="#8F8C84"
                style={styles.input}
                autoCapitalize="words"
                returnKeyType="done"
              />
            </Animated.View>
          ) : null}

          {/* STEP 4: Store location with delivery estimate */}
          {step === 4 ? (
            <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(350)}>
              <Text style={styles.title}>
                {language === 'hi' ? 'स्टोर की लोकेशन सेट करें' : 'Set your store location'}
              </Text>
              <Text style={styles.body}>
                {language === 'hi'
                  ? 'PIN से आपका डिलीवरी क्षेत्र भर जाएगा। दुकान का पूरा पता भी जोड़ें।'
                  : 'Your PIN fills in the delivery area. Add the complete shop address so your order can reach you.'}
              </Text>
              <View style={styles.locationForm}>
                <Text style={styles.fieldLabel}>
                  {language === 'hi' ? '6 अंकों का PIN कोड *' : '6-digit PIN code *'}
                </Text>
                <View style={styles.locationInputRow}>
                  <MapPin size={19} color={Brand.colors.secondary} strokeWidth={1.8} />
                  <TextInput
                    value={preferences.postalCode || ''}
                    onChangeText={(val) => {
                      const postalCode = val.replace(/\D/g, '').slice(0, 6);
                      setPreferences((cur) => ({ ...cur, postalCode, location: '', state: '' }));
                      setDetectedCoords(null);
                      setPinPostOffice('');
                      setPinLookupStatus('idle');
                      setPinLookupError('');
                      setError('');
                    }}
                    placeholder="841226"
                    placeholderTextColor="#8F8C84"
                    style={styles.locationInput}
                    keyboardType="number-pad"
                    maxLength={6}
                    returnKeyType="done"
                  />
                  {pinLookupStatus === 'loading' ? <ActivityIndicator size="small" color={Brand.colors.primary} /> : null}
                </View>
                {pinLookupStatus === 'success' ? (
                  <View style={styles.pinResult}>
                    <View style={styles.pinResultCheck}><Check size={13} color="#FFFFFF" strokeWidth={3} /></View>
                    <View style={styles.pinResultCopy}>
                      <Text style={styles.pinResultLabel}>{language === 'hi' ? 'PIN क्षेत्र' : 'PIN area'}</Text>
                      <Text style={styles.pinResultValue}>{[pinPostOffice, preferences.location, preferences.state].filter(Boolean).join(', ')}</Text>
                    </View>
                  </View>
                ) : pinLookupStatus === 'error' ? (
                  <View style={styles.pinErrorRow}>
                    <Text style={styles.errorText}>{pinLookupError}</Text>
                    <Pressable accessibilityRole="button" onPress={() => setPinLookupRetry((count) => count + 1)}>
                      <Text style={styles.retryText}>{language === 'hi' ? 'फिर कोशिश करें' : 'Retry'}</Text>
                    </Pressable>
                  </View>
                ) : null}

                {pinLookupStatus === 'success' || (detectedCoords && preferences.location) ? (
                  <>
                    <Text style={[styles.fieldLabel, styles.addressLabel]}>
                      {language === 'hi' ? 'शहर / ज़िला' : 'City / district'}
                    </Text>
                    <TextInput
                      value={preferences.location}
                      onChangeText={(location) => setPreferences((current) => ({ ...current, location }))}
                      placeholder={language === 'hi' ? 'PIN से मिला क्षेत्र' : 'Area selected from PIN'}
                      placeholderTextColor="#8F8C84"
                      style={styles.input}
                      autoCapitalize="words"
                    />
                  </>
                ) : null}

                <Text style={[styles.fieldLabel, styles.addressLabel]}>
                  {language === 'hi' ? 'दुकान का पूरा पता *' : 'Full shop address *'}
                </Text>
                <TextInput
                  value={preferences.address || ''}
                  onChangeText={(address) => setPreferences((current) => ({ ...current, address }))}
                  placeholder={language === 'hi' ? 'दुकान नंबर, बाज़ार, सड़क या इलाका' : 'Shop number, market, street, or area'}
                  placeholderTextColor="#8F8C84"
                  style={[styles.input, styles.addressInput]}
                  multiline
                  textAlignVertical="top"
                  autoCapitalize="sentences"
                />

                <Text style={[styles.fieldLabel, styles.landmarkLabel]}>
                  {language === 'hi' ? 'नज़दीकी पहचान की जगह · वैकल्पिक' : 'Nearby landmark · optional'}
                </Text>
                <TextInput
                  value={preferences.landmark || ''}
                  onChangeText={(landmark) => setPreferences((current) => ({ ...current, landmark }))}
                  placeholder={language === 'hi' ? 'जैसे रेलवे स्टेशन के पास' : 'e.g. Near the railway station'}
                  placeholderTextColor="#8F8C84"
                  style={styles.input}
                  autoCapitalize="sentences"
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={language === 'hi' ? 'वर्तमान लोकेशन इस्तेमाल करें' : 'Use current location'}
                  onPress={handleAutoDetectLocation}
                  disabled={detectingLocation}
                  style={({ pressed }) => [styles.detectBtn, pressed && styles.pressed, detectingLocation && styles.detectBtnDisabled]}
                >
                  {detectingLocation ? <ActivityIndicator size="small" color={Brand.colors.primary} /> : <LocateFixed size={17} color={Brand.colors.primary} strokeWidth={2} />}
                  <Text style={styles.detectBtnText}>
                    {detectingLocation
                      ? language === 'hi' ? 'लोकेशन खोजी जा रही है…' : 'Finding your location…'
                      : language === 'hi' ? 'GPS से PIN भरें' : 'Fill PIN from current location'}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.estimateCard}>
                <View style={styles.estimateIcon}>
                  <Clock3 size={18} color={Brand.colors.primary} strokeWidth={1.8} />
                </View>
                <View style={styles.estimateContent}>
                  <Text style={styles.estimateEyebrow}>
                    {language === 'hi' ? 'डिलीवरी का अनुमान' : 'Expected delivery'}
                  </Text>
                  <Text style={styles.estimateVal}>
                    {calculatedDistance !== null
                      ? language === 'hi'
                        ? deliveryEstimate.days === 1 ? '1 दिन के भीतर डिलीवरी' : `${deliveryEstimate.earliestDays}–${deliveryEstimate.days} दिनों में डिलीवरी`
                        : deliveryEstimate.label
                      : language === 'hi' ? 'डिलीवरी का समय देखने के लिए PIN दर्ज करें' : 'Enter a PIN to see the expected delivery window'}
                  </Text>
                  <Text style={styles.distanceText}>
                    {language === 'hi' ? 'आपके PIN क्षेत्र के लिए अनुमानित समय' : 'Estimated for your PIN area'}
                  </Text>
                </View>
              </View>
            </Animated.View>
          ) : null}

          {/* STEP 5: Phone number */}
          {step === 5 ? (
            <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(350)}>
              <View style={styles.accountIntro}>
                <Text style={styles.accountEyebrow}>{language === 'hi' ? 'रिटेलर खाता' : 'RETAILER ACCOUNT'}</Text>
                <Text style={styles.title}>{language === 'hi' ? 'आपका मोबाइल नंबर' : 'Your mobile number'}</Text>
                <Text style={styles.accountBody}>
                  {language === 'hi'
                    ? 'हम इसका उपयोग आपका रिटेलर खाता बनाने के लिए करेंगे।'
                    : 'We’ll use this to create your retailer sign-in.'}
                </Text>
              </View>

              <View style={styles.accountField}>
                <Text style={styles.fieldLabel}>{language === 'hi' ? 'मोबाइल नंबर' : 'Mobile number'}</Text>
                <View style={styles.phoneInputRow}>
                  <View style={styles.prefixBox}><Text style={styles.prefixText}>+91</Text></View>
                  <TextInput
                    value={phone}
                    onChangeText={(value) => { setPhone(value.replace(/\D/g, '').slice(0, 10)); setError(''); }}
                    placeholder={language === 'hi' ? '10 अंकों का नंबर' : '00000 00000'}
                    placeholderTextColor="#8F8C84"
                    keyboardType="phone-pad"
                    autoComplete="tel-national"
                    maxLength={10}
                    returnKeyType="done"
                    onSubmitEditing={goNext}
                    style={styles.phoneInput}
                  />
                </View>
                <Text style={styles.passwordHint}>{language === 'hi' ? 'भारत का मोबाइल नंबर' : 'India country code is selected'}</Text>
              </View>
            </Animated.View>
          ) : null}

          {/* STEP 6: Password */}
          {step === 6 ? (
            <Animated.View entering={reducedMotion ? undefined : FadeInDown.duration(350)}>
              <View style={styles.accountIntro}>
                <Text style={styles.accountEyebrow}>{language === 'hi' ? 'लगभग पूरा हुआ' : 'ONE LAST STEP'}</Text>
                <Text style={styles.title}>{language === 'hi' ? 'पासवर्ड बनाएँ' : 'Create a password'}</Text>
                <Text style={styles.accountBody}>
                  {language === 'hi'
                    ? 'अपने मोबाइल नंबर से सुरक्षित रूप से साइन इन करें।'
                    : 'Choose a password for signing in with your mobile number.'}
                </Text>
              </View>

              <View style={styles.accountField}>
                <Text style={styles.fieldLabel}>{language === 'hi' ? 'पासवर्ड' : 'Password'}</Text>
                <View style={styles.passwordInputRow}>
                  <TextInput
                    value={password}
                    onChangeText={(value) => { setPassword(value); setError(''); }}
                    placeholder={language === 'hi' ? 'कम से कम 6 अक्षर' : 'At least 6 characters'}
                    placeholderTextColor="#8F8C84"
                    secureTextEntry={!showPassword}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="done"
                    onSubmitEditing={() => Keyboard.dismiss()}
                    style={styles.passwordInput}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? (language === 'hi' ? 'पासवर्ड छिपाएँ' : 'Hide password') : (language === 'hi' ? 'पासवर्ड दिखाएँ' : 'Show password')}
                    onPress={() => setShowPassword((visible) => !visible)}
                    style={styles.passwordVisibility}
                  >
                    {showPassword ? <EyeOff size={18} color={Brand.colors.secondary} /> : <Eye size={18} color={Brand.colors.secondary} />}
                  </Pressable>
                </View>
                <Text style={styles.passwordHint}>{language === 'hi' ? `+91 ${phone} पर खाता बनाया जाएगा` : `Account number: +91 ${phone}`}</Text>
              </View>

            </Animated.View>
          ) : null}

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </ScrollView>

        {/* Step Navigation Bar */}
        {step < ONBOARDING_STEP_COUNT ? (
          <View style={styles.bottomBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={busy ? (language === 'hi' ? 'खाता बनाया जा रहा है' : 'Creating account') : undefined}
              accessibilityState={{ disabled: busy, busy }}
              disabled={busy}
              onPress={step === ONBOARDING_STEP_COUNT - 1 ? createPasswordAccount : goNext}
              style={({ pressed }) => [styles.continueButton, pressed && styles.pressed, busy && styles.continueButtonDisabled]}
            >
              {busy ? <View style={styles.buttonLoading}><ActivityIndicator color="#FFFFFF" /><Text style={styles.continueButtonText}>{language === 'hi' ? 'खाता बनाया जा रहा है…' : 'Creating account…'}</Text></View> : <Text style={styles.continueButtonText}>
                {step === ONBOARDING_STEP_COUNT - 1
                  ? language === 'hi' ? 'खाता बनाएँ' : 'Create account'
                  : language === 'hi' ? 'अगला कदम →' : 'Continue →'}
              </Text>}
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, zIndex: 1200, elevation: 20, backgroundColor: Brand.colors.canvas, paddingHorizontal: 22 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 46 },
  topSpacer: { width: 44, height: 44 },
  backButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  brandLockup: { alignItems: 'center', justifyContent: 'center', gap: 1 },
  brand: { color: Brand.colors.ink, fontSize: 17, fontWeight: '700', letterSpacing: -0.3 },
  brandTagline: { color: Brand.colors.secondary, fontSize: 7, fontWeight: '700', letterSpacing: 1.15 },
  progressWrap: { gap: 9, marginTop: 13, marginBottom: 22 },
  categoryProgressWrap: { marginTop: 7, marginBottom: 12 },
  progressLabel: { color: Brand.colors.secondary, fontSize: 12, fontWeight: '600' },
  progressTrack: { height: 3, overflow: 'hidden', borderRadius: 2, backgroundColor: Brand.colors.line },
  progressValue: { height: '100%', borderRadius: 2, backgroundColor: Brand.colors.primary },
  avoiding: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: { paddingBottom: 24 },
  stepIntro: { marginTop: 26, marginBottom: 32, alignItems: 'flex-start' },
  stepIcon: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: Brand.colors.tint, marginBottom: 24 },
  languageOptionsRow: { flexDirection: 'column', gap: 10 },
  languageOption: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, borderWidth: 1, borderColor: Brand.colors.line, borderRadius: 16, backgroundColor: Brand.colors.surface },
  languageOptionSelected: { borderColor: Brand.colors.primary, backgroundColor: Brand.colors.surface },
  languageOptionTitle: { color: Brand.colors.ink, fontSize: 16, fontWeight: '500' },
  languageOptionTitleSelected: { color: Brand.colors.primary, fontWeight: '600' },
  title: { color: Brand.colors.ink, fontSize: 30, lineHeight: 46, fontWeight: '700', letterSpacing: 0, includeFontPadding: true, marginTop: 4 },
  body: { marginTop: 9, marginBottom: 26, color: Brand.colors.secondary, fontSize: 15, lineHeight: 22 },
  accountIntro: { marginTop: 34, marginBottom: 34 },
  accountIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: Brand.colors.tint, marginBottom: 14 },
  accountEyebrow: { color: Brand.colors.primary, fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  accountBody: { maxWidth: 310, marginTop: 2, color: Brand.colors.secondary, fontSize: 14, lineHeight: 21 },
  categoryBody: { marginTop: 6, marginBottom: 14 },
  categoryList: { overflow: 'hidden', paddingHorizontal: 14, borderRadius: 20, backgroundColor: Brand.colors.surface },
  categoryRow: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Brand.colors.line },
  categoryRowSelected: { backgroundColor: 'transparent' },
  categoryRowLast: { borderBottomWidth: 0 },
  categoryName: { flex: 1, color: Brand.colors.ink, fontSize: 15, fontWeight: '500' },
  categoryNameSelected: { color: Brand.colors.primary, fontWeight: '600' },
  selectionMark: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#C6CEDB', borderRadius: 11, backgroundColor: Brand.colors.surface },
  selectionMarkSelected: { borderColor: Brand.colors.primary, backgroundColor: Brand.colors.primary },
  selectionHint: { marginTop: 10, color: Brand.colors.secondary, fontSize: 13 },
  sectionLabel: { marginBottom: 10, color: Brand.colors.secondary, fontSize: 13, fontWeight: '600' },
  rangeList: { overflow: 'hidden', paddingHorizontal: 16, borderRadius: 20, backgroundColor: Brand.colors.surface },
  rangeOption: { minHeight: 60, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Brand.colors.line },
  rangeOptionSelected: { backgroundColor: 'transparent' },
  rangeLabel: { color: Brand.colors.ink, fontSize: 15, fontWeight: '500' },
  rangeLabelSelected: { color: Brand.colors.primary, fontWeight: '600' },
  fieldLabel: { color: Brand.colors.ink, fontSize: 13, fontWeight: '600', marginBottom: 8 },
  optional: { color: Brand.colors.secondary, fontWeight: '400' },
  input: { minHeight: 54, paddingHorizontal: 15, borderWidth: 1, borderColor: Brand.colors.line, borderRadius: 13, backgroundColor: Brand.colors.surface, color: Brand.colors.ink, fontSize: 16 },
  locationForm: { marginTop: 8 },
  locationInputRow: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderWidth: 1, borderColor: Brand.colors.line, borderRadius: 16, backgroundColor: Brand.colors.surface },
  locationInput: { flex: 1, minHeight: 54, paddingVertical: 0, color: Brand.colors.ink, fontSize: 16 },
  detectBtn: { minHeight: 42, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2, marginTop: 8 },
  detectBtnDisabled: { opacity: 0.65 },
  detectBtnText: { color: Brand.colors.primary, fontSize: 14, fontWeight: '600' },
  pinResult: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, padding: 12, borderRadius: 13, backgroundColor: Brand.colors.tint },
  pinResultCheck: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: Brand.colors.success },
  pinResultCopy: { flex: 1, gap: 2 },
  pinResultLabel: { color: Brand.colors.secondary, fontSize: 11, fontWeight: '600' },
  pinResultValue: { color: Brand.colors.ink, fontSize: 14, fontWeight: '600' },
  pinErrorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  retryText: { color: Brand.colors.primary, fontSize: 13, fontWeight: '700' },
  addressLabel: { marginTop: 18 },
  addressInput: { minHeight: 80, paddingTop: 13, paddingBottom: 13 },
  landmarkLabel: { marginTop: 14 },
  estimateCard: { marginTop: 18, minHeight: 90, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 15, borderWidth: 1, borderColor: Brand.colors.line, borderRadius: 18, backgroundColor: Brand.colors.surface },
  estimateIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: Brand.colors.tint },
  estimateContent: { flex: 1, gap: 3 },
  estimateEyebrow: { color: Brand.colors.secondary, fontSize: 12, fontWeight: '600' },
  distanceText: { color: Brand.colors.secondary, fontSize: 12, fontWeight: '500' },
  estimateVal: { color: Brand.colors.ink, fontSize: 16, fontWeight: '700' },
  phoneInputRow: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, borderWidth: 1, borderColor: Brand.colors.line, borderRadius: 16, backgroundColor: Brand.colors.surface },
  accountPanel: { gap: 18, padding: 18, borderRadius: Brand.radius.card, borderWidth: 1, borderColor: Brand.colors.line, backgroundColor: Brand.colors.surface },
  accountField: { gap: 8 },
  prefixBox: { minHeight: 30, justifyContent: 'center', paddingRight: 12, borderRightWidth: 1, borderRightColor: Brand.colors.line },
  prefixText: { color: Brand.colors.ink, fontSize: 16, fontWeight: '600' },
  phoneInput: { flex: 1, minHeight: 62, paddingHorizontal: 4, paddingRight: 14, color: Brand.colors.ink, fontSize: 20, fontWeight: '500', letterSpacing: 0.5 },
  passwordInputRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: Brand.colors.line, borderRadius: Brand.radius.control, backgroundColor: Brand.colors.canvas },
  passwordInput: { flex: 1, minHeight: 54, paddingLeft: 15, color: Brand.colors.ink, fontSize: 16 },
  passwordVisibility: { width: 48, height: 52, alignItems: 'center', justifyContent: 'center' },
  passwordHint: { marginTop: -2, color: Brand.colors.secondary, fontSize: 12 },
  bottomBar: { paddingTop: 12, paddingBottom: 6, backgroundColor: Brand.colors.canvas },
  continueButton: { minHeight: 56, borderRadius: Brand.radius.control, backgroundColor: Brand.colors.primary, alignItems: 'center', justifyContent: 'center' },
  continueButtonDisabled: { opacity: 0.72 },
  continueButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
  buttonLoading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
  errorText: { color: '#B9281C', fontSize: 12, fontWeight: '600', marginTop: 8 },
  successScreen: { ...StyleSheet.absoluteFill, zIndex: 1200, elevation: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: Brand.colors.canvas, paddingHorizontal: 28 },
  successCopy: { alignItems: 'center', gap: 6 },
  successBrand: { color: Brand.colors.primary, fontSize: 32, fontWeight: '700', letterSpacing: -0.6 },
  successTitle: { color: Brand.colors.secondary, fontSize: 15, fontWeight: '600' },
  successName: { color: Brand.colors.ink, fontSize: 28, fontWeight: '800', textAlign: 'center' },
  successBody: { color: Brand.colors.secondary, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 4 },
});
