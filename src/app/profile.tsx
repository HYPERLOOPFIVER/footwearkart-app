import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand } from '@/constants/theme';
import { createUserWithEmailAndPassword, onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import * as DocumentPicker from 'expo-document-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, firebaseConfigured, storage } from '@/lib/firebase';
import { useCatalog } from '@/components/catalog-provider';
import { AccountScreenSkeleton, CatalogProductImage, RecordListSkeleton } from '@/components/catalog-skeleton';
import { useSavedProducts } from '@/components/saved-products-context';
import { useLaunchSplash } from '@/components/launch-splash-context';
import { useLanguage, type AppLanguage } from '@/components/language-context';
import { LocalizedText as Text } from '@/components/localized-text';
import { isWalkarooProduct, productImageSource, type Product } from '@/lib/catalog';
import { recordUserInteraction } from '@/lib/user-activity';

type RetailerProfile = {
  name: string;
  businessName: string;
  location: string;
  phone: string;
  categories: string[];
  buyingRange: string;
  state?: string;
  postalCode?: string;
  address?: string;
  landmark?: string;
  latitude?: number | null;
  longitude?: number | null;
};

type OrderRecord = {
  id: string;
  total: number;
  subtotal?: number;
  deliveryCharge?: number;
  status: string;
  paymentStatus?: string;
  paymentMode?: string;
  amountDueNow?: number;
  balanceDueOnDelivery?: number;
  paymentReceiptUrl?: string;
  deliveryLocation?: string;
  businessName?: string;
  carrier?: string;
  vehicleNumber?: string;
  driverName?: string;
  driverPhone?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  adminNotes?: string;
  deliveryEstimate?: string;
  items: { name?: string; brand?: string; quantity?: number; sets?: number; sizesPerSet?: string[]; sizeSetLabel?: string; wholesalePrice?: number; mrp?: number; prebook?: boolean; deliveryEstimate?: string }[];
  createdAt?: { toDate?: () => Date };
};

type RewardRecord = {
  id: string;
  title: string;
  description?: string;
  photoUrl?: string;
  quantity: number;
};

type AuthMode = 'signup' | 'signin';

const BUYING_RANGES = ['₹100–200', '₹200–500', '₹500–2,000+'];
const DEFAULT_RETAILER_CATEGORIES = ['Hawai Slippers', 'Sneakers', 'Slippers', 'Sandals', 'Loose Products', 'School Shoes', 'Formal Shoes'];

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ section?: string; auth?: string }>();
  const isSigninRoute = params.auth === 'signin';
  const { categories, config } = useCatalog();
  const { preferences, completeOnboarding } = useLaunchSplash();
  const retailerCategories = categories.length ? categories : DEFAULT_RETAILER_CATEGORIES;
  const { savedProductIds, savedProducts, loading: savedLoading, ready: savedReady, toggleSaved } = useSavedProducts();
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(!auth);
  const [modeSelection, setModeSelection] = useState<AuthMode>('signup');
  const mode: AuthMode = isSigninRoute ? 'signin' : modeSelection;
  const [signupStep, setSignupStep] = useState(0);
  const [name, setName] = useState('');
  const [businessName, setBusinessName] = useState(preferences.businessName);
  const [location, setLocation] = useState(preferences.location);
  const [selectedCategories, setSelectedCategories] = useState<string[]>(preferences.categories);
  const [buyingRange, setBuyingRange] = useState(preferences.buyingRange);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [profile, setProfile] = useState<RetailerProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profileError, setProfileError] = useState('');
  const [editingProfile, setEditingProfile] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBusinessName, setEditBusinessName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editCategories, setEditCategories] = useState<string[]>([]);
  const [editBuyingRange, setEditBuyingRange] = useState('');
  const [profileSaveBusy, setProfileSaveBusy] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState('');
  const [profileSaveNotice, setProfileSaveNotice] = useState('');
  const [orders, setOrders] = useState<OrderRecord[] | null>(null);
  const [rewards, setRewards] = useState<RewardRecord[] | null>(null);
  const [recordsError, setRecordsError] = useState('');
  const [receiptBusyId, setReceiptBusyId] = useState('');
  const [invoiceOrder, setInvoiceOrder] = useState<OrderRecord | null>(null);
  const [localSection, setLocalSection] = useState<'orders' | 'rewards' | 'saved'>('orders');
  const section = params.section === 'orders' || params.section === 'rewards' || params.section === 'saved' ? params.section : localSection;
  const openOrderLink = useCallback(async (url: string, failureMessage: string) => {
    setRecordsError('');
    try {
      await Linking.openURL(url);
    } catch {
      setRecordsError(failureMessage);
    }
  }, []);
  const setSection = (next: 'orders' | 'rewards' | 'saved') => {
    setLocalSection(next);
    router.setParams({ section: next });
  };

  useEffect(() => {
    if (!auth) {
      return;
    }
    return onAuthStateChanged(auth, (nextUser) => {
      const retailer = nextUser && !nextUser.isAnonymous ? nextUser : null;
      setUser(retailer);
      setProfile(null);
      setEditingProfile(false);
      setProfileSaveError('');
      setProfileSaveNotice('');
      setProfileLoading(Boolean(retailer));
      setProfileError('');
      setOrders(null);
      setRewards(null);
      setRecordsError('');
      setAuthReady(true);
    }, () => setAuthReady(true));
  }, []);

  useEffect(() => {
    if (!user || !db) return;
    const stopProfile = onSnapshot(doc(db, 'users', user.uid), (snapshot) => {
      if (!snapshot.exists()) {
        setProfile(null);
        setProfileError('Your retailer profile is missing. Please contact support so we can reconnect it.');
      } else {
        setProfile(snapshot.data() as RetailerProfile);
        setProfileError('');
      }
      setProfileLoading(false);
    }, () => {
      setProfileError('We could not load your retailer profile. Check your connection and try again.');
      setProfileLoading(false);
    });

    const stopOrders = onSnapshot(
      query(collection(db, 'orders'), where('userId', '==', user.uid), limit(100)),
      (snapshot) => {
        setOrders(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as OrderRecord)));
        setRecordsError('');
      },
      () => setRecordsError('Your orders could not be loaded. Please try again later.'),
    );
    const stopRewards = onSnapshot(
      query(collection(db, 'rewards'), where('userId', '==', user.uid), limit(100)),
      (snapshot) => setRewards(snapshot.docs.map((item) => ({ id: item.id, ...item.data() } as RewardRecord))),
      () => setRecordsError('Your rewards could not be loaded. Please try again later.'),
    );

    return () => {
      stopProfile();
      stopOrders();
      stopRewards();
    };
  }, [user]);

  const cleanPhone = useMemo(() => phone.replace(/\D/g, '').slice(-10), [phone]);
  const profileEditReady = Boolean(editName.trim() && editBusinessName.trim() && editLocation.trim() && editCategories.length && editBuyingRange);
  const signupStepReady = signupStep === 0
    ? selectedCategories.length > 0
    : signupStep === 1
      ? Boolean(name.trim() && businessName.trim() && location.trim())
      : cleanPhone.length === 10 && password.length >= 6;

  const saveFirebaseUserProfile = useCallback(async (user: User, createdNow: boolean) => {
    if (!auth || !db) throw new Error('Sign-in is not available because Firebase is not configured.');
    const profileRef = doc(db, 'users', user.uid);
    const existing = createdNow ? null : await getDoc(profileRef);
    const previous = existing?.data() as Partial<RetailerProfile> | undefined;
    const nextProfile: RetailerProfile = {
      name: (mode === 'signup' ? name.trim() : '') || previous?.name || 'Retailer',
      businessName: (mode === 'signup' ? businessName.trim() : '') || previous?.businessName || 'My Store',
      location: (mode === 'signup' ? location.trim() : '') || previous?.location || '',
      phone: `+91${cleanPhone}`,
      categories: (mode === 'signup' && selectedCategories.length ? selectedCategories : previous?.categories) || [],
      buyingRange: (mode === 'signup' ? buyingRange : '') || previous?.buyingRange || '',
      state: previous?.state,
      postalCode: previous?.postalCode,
      address: previous?.address,
      landmark: previous?.landmark,
      latitude: previous?.latitude,
      longitude: previous?.longitude,
    };
    await setDoc(profileRef, {
      ...nextProfile,
      ...(!existing?.exists() ? { createdAt: serverTimestamp() } : {}),
      updatedAt: serverTimestamp(),
      onboardingVersion: 1,
    }, { merge: true });
    await completeOnboarding({
      categories: nextProfile.categories,
      buyingRange: nextProfile.buyingRange,
      location: nextProfile.location,
      businessName: nextProfile.businessName,
      state: nextProfile.state,
      postalCode: nextProfile.postalCode,
      address: nextProfile.address,
      landmark: nextProfile.landmark,
    });
    setUser(user);
    setNotice('Your retailer account is ready.');
    setError('');
    recordUserInteraction({ action: mode === 'signup' ? 'account.create' : 'account.sign_in', targetType: 'account', route: '/profile' });
    router.replace('/');
  }, [buyingRange, businessName, cleanPhone, completeOnboarding, location, mode, name, selectedCategories]);

  const signInWithPassword = async () => {
    setError('');
    if (!auth || !db) {
      setError('Sign-in is unavailable because Firebase is not configured.');
      return;
    }
    if (cleanPhone.length !== 10 || password.length < 6) {
      setError('Enter your 10-digit phone number and password (at least 6 characters).');
      return;
    }
    setBusy(true);
    try {
      const credential = await signInWithEmailAndPassword(auth, `wa_91${cleanPhone}@auth.footwearbazar.invalid`, password);
      const profileRef = doc(db, 'users', credential.user.uid);
      const existing = await getDoc(profileRef);
      if (!existing.exists()) {
        await signOut(auth);
        throw new Error('No retailer profile was found for this number. Choose Create account to get started.');
      }
      const existingProfile = existing.data() as Partial<RetailerProfile>;
      await completeOnboarding({
        categories: Array.isArray(existingProfile.categories) ? existingProfile.categories : [],
        buyingRange: existingProfile.buyingRange || '',
        location: existingProfile.location || '',
        businessName: existingProfile.businessName || '',
        state: existingProfile.state || '',
        postalCode: existingProfile.postalCode || '',
        address: existingProfile.address || '',
        landmark: existingProfile.landmark || '',
      });
      setUser(credential.user);
      setNotice('Welcome back.');
      setError('');
      recordUserInteraction({ action: 'account.sign_in', targetType: 'account', route: '/profile' });
      router.replace('/');
    } catch (cause) {
      const code = (cause as { code?: string })?.code;
      setError(code === 'auth/invalid-credential' || code === 'auth/wrong-password'
        ? 'That phone number and password do not match.'
        : cause instanceof Error ? cause.message : 'Sign-in could not be completed.');
    } finally {
      setBusy(false);
    }
  };

  const createPasswordAccount = async () => {
    setError('');
    if (cleanPhone.length !== 10 || password.length < 6) {
      setError('Enter your 10-digit phone number and a password of at least 6 characters.');
      return;
    }
    setBusy(true);
    try {
      if (!auth || !db) throw new Error('Account creation is unavailable because Firebase is not configured.');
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
      await saveFirebaseUserProfile(credential.user, createdNow);
    } catch (cause) {
      const code = (cause as { code?: string }).code;
      setError(code === 'auth/operation-not-allowed'
        ? 'Enable Email/Password sign-in in Firebase Authentication to create an account.'
        : cause instanceof Error ? cause.message : 'Your account could not be created.');
    } finally {
      setBusy(false);
    }
  };

  const updateMode = (nextMode: AuthMode) => {
    setModeSelection(nextMode);
    setSignupStep(0);
    setError('');
    setNotice('');
    setPassword('');
  };

  const uploadOrderReceipt = async (orderId: string) => {
    const firestore = db;
    const fileStorage = storage;
    if (!user || !firestore || !fileStorage || receiptBusyId) return;
    setReceiptBusyId(orderId);
    setRecordsError('');
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      const file = new File(asset.uri);
      if ((asset.size ?? file.size) > 10 * 1024 * 1024) throw new Error('Choose a receipt smaller than 10 MB.');
      const mimeType = asset.mimeType || file.type || (asset.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
      if (!mimeType.startsWith('image/') && mimeType !== 'application/pdf') throw new Error('Choose an image or PDF payment receipt.');
      const safeName = asset.name.replace(/[^a-zA-Z0-9._-]/g, '-');
      const receiptRef = ref(fileStorage, `payment-receipts/${user.uid}/${orderId}/${Date.now()}-${safeName}`);
      const uploaded = await uploadBytes(receiptRef, await file.bytes(), { contentType: mimeType });
      const receiptUrl = await getDownloadURL(uploaded.ref);
      await updateDoc(doc(firestore, 'orders', orderId), { paymentReceiptUrl: receiptUrl, paymentReceiptUploadedAt: serverTimestamp() });
    } catch (cause) {
      setRecordsError(cause instanceof Error ? cause.message : 'The receipt could not be uploaded. Try another file.');
    } finally {
      setReceiptBusyId('');
    }
  };

  const startProfileEdit = () => {
    if (!profile) return;
    setEditName(profile.name || '');
    setEditBusinessName(profile.businessName || '');
    setEditLocation(profile.location || '');
    setEditCategories(profile.categories || []);
    setEditBuyingRange(profile.buyingRange || '');
    setProfileSaveError('');
    setProfileSaveNotice('');
    setEditingProfile(true);
  };

  const saveProfileEdits = async () => {
    if (!user || !db || !profileEditReady || profileSaveBusy) return;
    setProfileSaveBusy(true);
    setProfileSaveError('');
    setProfileSaveNotice('');
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        name: editName.trim(),
        businessName: editBusinessName.trim(),
        location: editLocation.trim(),
        categories: editCategories,
        buyingRange: editBuyingRange,
        updatedAt: serverTimestamp(),
      });
      setEditingProfile(false);
      setProfileSaveNotice('Your retailer details are up to date.');
    } catch {
      setProfileSaveError('Your details could not be saved. Check your connection and try again.');
    } finally {
      setProfileSaveBusy(false);
    }
  };

  if (!authReady) {
    return <AccountScreenSkeleton />;
  }

  if (user) {
    return (
      <View style={[styles.screen, { backgroundColor: config?.appearance?.colors?.background || Brand.colors.canvas }]}>
        <StatusBar style="dark" />
        <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.profileContent, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 112 }]} showsVerticalScrollIndicator={false}>
          <View style={styles.profileTop}>
            <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.navigate('/')} style={styles.backButton}><Text style={styles.backGlyph}>‹</Text></Pressable>
            <Text style={styles.topTitle}>Your account</Text>
            <View style={styles.topSpacer} />
          </View>
          <LanguageSetting />

          {profileLoading ? (
            <RecordListSkeleton rows={2} />
          ) : profile ? (
            <>
              <View style={styles.identityCard}>
                <View style={styles.avatar}><Text style={styles.avatarText}>{(profile.name || 'R').slice(0, 1).toUpperCase()}</Text></View>
                <View style={styles.identityCopy}>
                  <Text style={styles.identityName}>{profile.name || 'Retailer'}</Text>
                  <Text style={styles.identityBusiness}>{profile.businessName || 'Retail business'}</Text>
                  <Text style={styles.identityMeta}>{[profile.location, profile.phone].filter(Boolean).join(' · ')}</Text>
                </View>
                {!editingProfile ? <Pressable accessibilityRole="button" onPress={startProfileEdit} style={styles.editProfileButton}><Text style={styles.editProfileText}>Edit</Text></Pressable> : null}
              </View>

              {editingProfile ? (
                <View style={styles.editProfileCard}>
                  <Text style={styles.formSectionTitle}>Retail business details</Text>
                  <Field label="Your name" value={editName} onChangeText={setEditName} placeholder="Name" autoComplete="name" />
                  <Field label="Business name" value={editBusinessName} onChangeText={setEditBusinessName} placeholder="Store or business name" />
                  <Field label="City or district" value={editLocation} onChangeText={setEditLocation} placeholder="Where is your store?" />
                  <Text style={styles.fieldLabel}>Footwear categories</Text>
                  <View style={styles.chipWrap}>
                    {[...new Set([...categories, ...editCategories])].map((category) => {
                      const selected = editCategories.includes(category);
                      return <Pressable key={category} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => setEditCategories((current) => selected ? current.filter((item) => item !== category) : [...current, category])} style={[styles.chip, selected && styles.chipSelected]}><Text style={[styles.chipText, selected && styles.chipTextSelected]}>{category}</Text></Pressable>;
                    })}
                  </View>
                  <Text style={styles.fieldLabel}>Customer price range</Text>
                  <View style={styles.rangeRow}>
                    {BUYING_RANGES.map((range) => <Pressable key={range} accessibilityRole="radio" accessibilityState={{ selected: editBuyingRange === range }} onPress={() => setEditBuyingRange(range)} style={[styles.rangeChip, editBuyingRange === range && styles.rangeChipSelected]}><Text style={[styles.rangeText, editBuyingRange === range && styles.rangeTextSelected]}>{range}</Text></Pressable>)}
                  </View>
                  {profileSaveError ? <Text accessibilityRole="alert" style={styles.inlineError}>{profileSaveError}</Text> : null}
                  <View style={styles.editProfileActions}>
                    <Pressable disabled={profileSaveBusy} onPress={() => { setEditingProfile(false); setProfileSaveError(''); }} style={styles.cancelEditButton}><Text style={styles.cancelEditText}>Cancel</Text></Pressable>
                    <Pressable accessibilityRole="button" disabled={profileSaveBusy || !profileEditReady} onPress={() => void saveProfileEdits()} style={[styles.primaryButton, { backgroundColor: config?.appearance?.colors?.primary || '#063DBA' }, (profileSaveBusy || !profileEditReady) && styles.buttonDisabled, styles.saveProfileButton]}>
                      {profileSaveBusy ? <ActivityIndicator color={colors.white} size="small" /> : <Text style={styles.primaryButtonText}>Save changes</Text>}
                    </Pressable>
                  </View>
                </View>
              ) : (
                <View style={styles.accountFacts}>
                  <Text style={styles.sectionLabel}>YOUR RETAIL BUSINESS</Text>
                  <Text style={styles.factLabel}>Footwear categories</Text>
                  <Text style={styles.factValue}>{profile.categories?.join(', ') || 'Not set'}</Text>
                  <View style={styles.factDivider} />
                  <Text style={styles.factLabel}>Customer price range</Text>
                  <Text style={styles.factValue}>{profile.buyingRange || 'Not set'}</Text>
                </View>
              )}
              {profileSaveNotice && !editingProfile ? <Text style={styles.profileSaveNotice}>{profileSaveNotice}</Text> : null}

              <View style={styles.statsRow}>
                <View style={styles.statCard}><Text style={styles.statValue}>{orders?.length ?? '—'}</Text><Text style={styles.statLabel}>ORDERS</Text></View>
                <View style={styles.statCard}><Text style={styles.statValue}>{rewards?.length ?? '—'}</Text><Text style={styles.statLabel}>REWARDS</Text></View>
                <View style={styles.statCard}><Text style={styles.statValue}>{savedProductIds.length}</Text><Text style={styles.statLabel}>SAVED</Text></View>
              </View>

              <View style={styles.recordSwitcher}>
                <Pressable onPress={() => setSection('orders')} style={[styles.recordTab, section === 'orders' && styles.recordTabSelected]}><Text style={[styles.recordTabText, section === 'orders' && styles.recordTabTextSelected]}>Orders</Text></Pressable>
                <Pressable onPress={() => setSection('rewards')} style={[styles.recordTab, section === 'rewards' && styles.recordTabSelected]}><Text style={[styles.recordTabText, section === 'rewards' && styles.recordTabTextSelected]}>Rewards</Text></Pressable>
                <Pressable onPress={() => setSection('saved')} style={[styles.recordTab, section === 'saved' && styles.recordTabSelected]}><Text style={[styles.recordTabText, section === 'saved' && styles.recordTabTextSelected]}>Saved</Text></Pressable>
              </View>

              {recordsError ? <Text style={styles.inlineError}>{recordsError}</Text> : null}
              {section === 'orders' ? <OrderList orders={orders} onUploadReceipt={uploadOrderReceipt} onViewInvoice={setInvoiceOrder} onOpenLink={openOrderLink} receiptBusyId={receiptBusyId} /> : section === 'rewards' ? <RewardList rewards={rewards} /> : <SavedStyleList products={savedProducts} loading={savedLoading || !savedReady} onOpen={(productId) => router.push({ pathname: '/product/[productId]', params: { productId } })} onRemove={(productId) => void toggleSaved(productId).catch(() => setRecordsError('This style could not be removed. Check your connection and try again.'))} />}
              {profileError ? <Text style={styles.inlineError}>{profileError}</Text> : null}

              <Pressable accessibilityRole="button" onPress={() => auth && void signOut(auth)} style={styles.signOutButton}>
                <Text style={styles.signOutText}>Sign out</Text>
              </Pressable>
            </>
          ) : (
            <View style={styles.emptyPanel}><Text style={styles.emptyTitle}>Profile unavailable</Text><Text style={styles.muted}>{profileError || 'We could not find this retailer profile.'}</Text></View>
          )}
        </ScrollView>
        </KeyboardAvoidingView>
        <OrderSummaryModal order={invoiceOrder} onClose={() => setInvoiceOrder(null)} onOpenLink={openOrderLink} />
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: config?.appearance?.colors?.background || Brand.colors.canvas }]}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.authContent, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 30 }]} showsVerticalScrollIndicator={false}>
          <View style={styles.profileTop}>
            <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.navigate('/')} style={styles.backButton}><Text style={styles.backGlyph}>‹</Text></Pressable>
            <Text style={styles.topTitle}>Retailer account</Text>
            <View style={styles.topSpacer} />
          </View>
          {!isSigninRoute ? <LanguageSetting /> : null}

          <View style={styles.authIntro}>
            <Text style={styles.eyebrow}>FOOTWEARKART · FOR RETAILERS</Text>
            <Text style={styles.authTitle}>{mode === 'signup' ? 'Buy better for your store.' : 'Welcome back.'}</Text>
            {!isSigninRoute ? <Text style={styles.authSubtitle}>{mode === 'signup' ? 'Save your shortlist, manage orders and keep your store details in one place.' : 'Sign in to pick up where your store left off.'}</Text> : null}
          </View>

          {!isSigninRoute ? <View style={styles.modeSwitch}>
            <Pressable onPress={() => updateMode('signup')} style={[styles.modeButton, mode === 'signup' && styles.modeButtonSelected]}><Text style={[styles.modeText, mode === 'signup' && styles.modeTextSelected]}>Create account</Text></Pressable>
            <Pressable onPress={() => updateMode('signin')} style={[styles.modeButton, mode === 'signin' && styles.modeButtonSelected]}><Text style={[styles.modeText, mode === 'signin' && styles.modeTextSelected]}>Sign in</Text></Pressable>
          </View> : null}

          {!firebaseConfigured ? <Text style={styles.inlineError}>Firebase is not configured on this build. Account access is unavailable.</Text> : null}

          {mode === 'signup' ? <View style={styles.stepHeader}><View style={styles.stepProgress}>{[0, 1, 2].map((step) => <View key={step} style={[styles.stepTrack, step <= signupStep && styles.stepTrackActive]} />)}</View><Text style={styles.stepCount}>STEP {signupStep + 1} OF 3</Text></View> : null}
          <View style={styles.formCard}>
                {signupStep === 0 ? <>
                  <Image source={require('@/assets/images/onboarding/what-you-deal-in.jpg')} contentFit="cover" cachePolicy="memory-disk" transition={0} style={styles.dealBanner} />
                  <Text style={styles.formSectionTitle}>What do you deal in?</Text>
                  <Text style={styles.muted}>Choose what you stock so we can shape your first picks.</Text>
                  {retailerCategories.length ? <View style={styles.chipWrap}>{retailerCategories.map((category) => {
                    const selected = selectedCategories.includes(category);
                    return <Pressable key={category} accessibilityRole="checkbox" accessibilityState={{ checked: selected }} onPress={() => setSelectedCategories((current) => selected ? current.filter((item) => item !== category) : [...current, category])} style={[styles.chip, selected && styles.chipSelected]}><Text style={[styles.chipText, selected && styles.chipTextSelected]}>{category}</Text></Pressable>;
                  })}</View> : <Text style={styles.muted}>Choose the categories you plan to stock.</Text>}
                  <Text style={styles.fieldLabel}>Typical customer price range <Text style={styles.muted}>(optional)</Text></Text>
                  <View style={styles.rangeRow}>{BUYING_RANGES.map((range) => <Pressable key={range} accessibilityRole="button" accessibilityState={{ selected: buyingRange === range }} onPress={() => setBuyingRange((current) => current === range ? '' : range)} style={[styles.rangeChip, buyingRange === range && styles.chipSelected]}><Text style={[styles.rangeText, buyingRange === range && styles.chipTextSelected]}>{range}</Text></Pressable>)}</View>
                </> : null}

                {signupStep === 1 ? <>
                  <Text style={styles.formSectionTitle}>Tell us about your store.</Text>
                  <Text style={styles.muted}>We use these details for your retailer profile and delivery options.</Text>
                  <Field label="Your name" value={name} onChangeText={setName} placeholder="Full name" autoComplete="name" />
                  <Field label="Business name" value={businessName} onChangeText={setBusinessName} placeholder="Store or business name" />
                  <Field label="City or district" value={location} onChangeText={setLocation} placeholder="e.g. Siwan, Bihar" />
                </> : null}

                {signupStep === 2 ? <>
                  <Text style={styles.formSectionTitle}>Secure your account</Text>
                  <Text style={styles.muted}>Create a password to finish. You’ll sign in with this mobile number.</Text>
                  <Text style={styles.fieldLabel}>Mobile number</Text>
                  <View style={styles.phoneField}>
                    <Text style={styles.countryCode}>+91</Text>
                    <TextInput value={phone} onChangeText={(value) => { setPhone(value.replace(/\D/g, '').slice(0, 10)); setError(''); }} keyboardType="number-pad" autoComplete="tel-national" maxLength={10} placeholder="10-digit mobile number" placeholderTextColor={colors.placeholder} style={styles.phoneInput} accessibilityLabel="10-digit mobile number" />
                  </View>
                  <Field label="Password" value={password} onChangeText={(value) => { setPassword(value); setError(''); }} placeholder="At least 6 characters" secureTextEntry autoComplete="new-password" />
                </> : null}

                {mode === 'signin' ? <>
                  <Text style={styles.formSectionTitle}>Sign in with your mobile</Text>
                  <Text style={styles.fieldLabel}>Mobile number</Text>
                  <View style={styles.phoneField}><Text style={styles.countryCode}>+91</Text><TextInput value={phone} onChangeText={(value) => { setPhone(value.replace(/\D/g, '').slice(0, 10)); setError(''); }} keyboardType="number-pad" autoComplete="tel-national" maxLength={10} placeholder="10-digit mobile number" placeholderTextColor={colors.placeholder} style={styles.phoneInput} accessibilityLabel="10-digit mobile number" /></View>
                  <Field label="Password" value={password} onChangeText={(value) => { setPassword(value); setError(''); }} placeholder="Your account password" secureTextEntry autoComplete="current-password" />
                </> : null}

                {error ? <Text accessibilityRole="alert" style={styles.inlineError}>{error}</Text> : null}
                {notice ? <Text style={styles.notice}>{notice}</Text> : null}

                {mode === 'signup' && signupStep < 2 ? <Pressable accessibilityRole="button" disabled={!signupStepReady} onPress={() => { setError(''); setSignupStep((step) => Math.min(2, step + 1)); }} style={({ pressed }) => [styles.primaryButton, { backgroundColor: config?.appearance?.colors?.primary || '#063DBA' }, !signupStepReady && styles.buttonDisabled, pressed && styles.buttonPressed]}><Text style={styles.primaryButtonText}>Continue</Text></Pressable> : (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy || !firebaseConfigured}
                    onPress={() => mode === 'signin' ? void signInWithPassword() : void createPasswordAccount()}
                    style={({ pressed }) => [styles.primaryButton, { backgroundColor: config?.appearance?.colors?.primary || '#063DBA' }, (busy || !firebaseConfigured) && styles.buttonDisabled, pressed && !busy && styles.buttonPressed]}>
                    {busy ? <ActivityIndicator color={colors.white} /> : <Text style={styles.primaryButtonText}>{mode === 'signin' ? 'Sign in' : 'Create account'}</Text>}
                  </Pressable>
                )}

                {mode === 'signup' && signupStep > 0 ? <Pressable onPress={() => { setError(''); setSignupStep((step) => Math.max(0, step - 1)); }} style={styles.secondaryAction}><Text style={styles.secondaryActionText}>Back</Text></Pressable> : null}
          </View>
          <Text style={styles.privacyNote}>{mode === 'signup' ? 'Create a free account to save styles and place retailer orders.' : 'Sign in with the mobile number and password linked to your retailer account.'}</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

function Field({ label, value, onChangeText, placeholder, ...props }: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?: 'default' | 'number-pad' | 'email-address';
  autoComplete?: 'name' | 'off' | 'one-time-code' | 'current-password' | 'new-password';
  secureTextEntry?: boolean;
  maxLength?: number;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.placeholder} style={styles.input} {...props} />
    </View>
  );
}

function LanguageSetting() {
  const { language, setLanguage } = useLanguage();
  const choices: { value: AppLanguage; label: string }[] = [{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिन्दी' }];
  return <View style={styles.languageCard}>
    <Text style={styles.languageTitle}>Language / भाषा</Text>
    <View style={styles.languageOptions}>{choices.map(({ value, label }) => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ selected: language === value }} onPress={() => setLanguage(value)} style={[styles.languageOption, language === value && styles.languageOptionSelected]}><Text style={[styles.languageOptionText, language === value && styles.languageOptionTextSelected]}>{label}</Text></Pressable>)}</View>
  </View>;
}

function OrderList({ orders, onUploadReceipt, onViewInvoice, onOpenLink, receiptBusyId }: { orders: OrderRecord[] | null; onUploadReceipt: (orderId: string) => void; onViewInvoice: (order: OrderRecord) => void; onOpenLink: (url: string, failureMessage: string) => void; receiptBusyId: string }) {
  if (orders === null) return <RecordListSkeleton />;
  if (!orders.length) return <EmptyRecords title="Your orders will appear here" detail="When you place a wholesale order, you can track its status here." />;
  return (
    <View style={styles.recordList}>
      {[...orders].sort((a, b) => timestamp(b.createdAt) - timestamp(a.createdAt)).map((order) => {
        const itemCount = Array.isArray(order.items) ? order.items.length : 0;
        const status = order.status || 'awaiting_payment';
        return <View key={order.id} style={styles.recordCard}>
          <View style={styles.recordCardTop}><Text style={styles.recordTitle}>Order {order.id.slice(-7).toUpperCase()}</Text><Text style={styles.recordStatus}>{humanize(order.status || 'processing')}</Text></View>
              <Text style={styles.recordMeta}>{itemCount} {itemCount === 1 ? 'style' : 'styles'}{order.deliveryLocation ? ` · ${order.deliveryLocation}` : ''}{order.createdAt?.toDate ? ` · ${new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(order.createdAt.toDate())}` : ''}</Text>
          <Text style={styles.recordAmount}>₹{Number(order.total || 0).toLocaleString('en-IN')}</Text>
          <Text style={styles.recordMeta}>Payment · {humanize(order.paymentMode || 'pending')} · {humanize(order.paymentStatus || 'pending')}{order.amountDueNow ? ` · Due ${formatRupees(order.amountDueNow)}` : ''}</Text>
          {order.items?.length ? <View style={styles.orderItems}>{order.items.map((item, index) => <Text key={`${order.id}-item-${index}`} numberOfLines={1} style={styles.recordMeta}>{item.name || 'Footwear style'} × {Number(item.quantity || 0)} pairs{item.sizeSetLabel ? ` · ${item.sizeSetLabel}` : ''}</Text>)}</View> : null}
          {status === 'cancelled' ? <Text style={styles.cancelledOrder}>This order was cancelled.</Text> : <OrderTimeline status={status} />}
          {(order.carrier || order.vehicleNumber || order.driverName || order.trackingNumber || status === 'shipped' || status === 'delivered') ? (
            <View style={styles.deliveryCard}>
              <Text style={styles.sectionLabel}>DELIVERY</Text>
              {order.carrier ? <Text style={styles.recordMeta}>Carrier · {order.carrier}</Text> : null}
              {order.deliveryEstimate ? <Text style={styles.recordMeta}>Expected · {order.deliveryEstimate}</Text> : null}
              {order.vehicleNumber ? <Text style={styles.recordMeta}>Vehicle · {order.vehicleNumber}</Text> : null}
              {order.driverName ? <Text style={styles.recordMeta}>Driver · {order.driverName}</Text> : null}
              {order.driverPhone ? <Pressable accessibilityRole="button" onPress={() => void onOpenLink(`tel:${order.driverPhone}`, `Calling isn't available here. The delivery driver's number is ${order.driverPhone}.`)}><Text style={styles.receiptLinkText}>Call delivery driver</Text></Pressable> : null}
              {order.trackingNumber ? <Text style={styles.recordMeta}>Tracking · {order.trackingNumber}</Text> : null}
              {order.trackingUrl ? <Pressable accessibilityRole="link" onPress={() => void onOpenLink(order.trackingUrl!, 'Could not open the tracking page. Try again later or contact FootwearKart support.')}><Text style={styles.receiptLinkText}>Track shipment</Text></Pressable> : null}
              {order.adminNotes ? <Text style={styles.recordMeta}>{order.adminNotes}</Text> : null}
              {!order.vehicleNumber && !order.driverName && !order.trackingNumber && !order.carrier ? <Text style={styles.recordMeta}>Delivery details will appear when your order is dispatched.</Text> : null}
            </View>
          ) : null}
          {order.paymentReceiptUrl ? <Pressable accessibilityRole="button" onPress={() => void onOpenLink(order.paymentReceiptUrl!, 'Could not open the payment receipt. Try again later.')} style={styles.receiptLink}><Text style={styles.receiptLinkText}>View payment receipt</Text></Pressable> : null}
          {!order.paymentReceiptUrl && order.paymentStatus !== 'paid' ? <Pressable accessibilityRole="button" disabled={Boolean(receiptBusyId)} onPress={() => onUploadReceipt(order.id)} style={styles.receiptLink}>{receiptBusyId === order.id ? <ActivityIndicator color={colors.ink} size="small" /> : <Text style={styles.receiptLinkText}>Upload payment receipt</Text>}</Pressable> : null}
          <Pressable accessibilityRole="button" onPress={() => onViewInvoice(order)} style={styles.receiptLink}><Text style={styles.receiptLinkText}>View order summary</Text></Pressable>
        </View>;
      })}
    </View>
  );
}

function OrderTimeline({ status }: { status: string }) {
  const stages = ['awaiting_payment', 'confirmed', 'packed', 'shipped', 'delivered'];
  const labels = ['Received', 'Confirmed', 'Packed', 'Shipped', 'Delivered'];
  const currentStage = Math.max(0, stages.indexOf(status));
  return (
    <View style={styles.timeline} accessibilityLabel={`Order progress: ${humanize(status)}`}>
      {labels.map((label, index) => (
        <View key={label} style={styles.timelineStep}>
          <View style={styles.timelineTrack}>
            <View style={[styles.timelineDot, index <= currentStage && styles.timelineDotActive]} />
            {index < labels.length - 1 ? <View style={[styles.timelineLine, index < currentStage && styles.timelineLineActive]} /> : null}
          </View>
          <Text style={[styles.timelineLabel, index <= currentStage && styles.timelineLabelActive]}>{label}</Text>
        </View>
      ))}
    </View>
  );
}

function OrderSummaryModal({ order, onClose, onOpenLink }: { order: OrderRecord | null; onClose: () => void; onOpenLink: (url: string, failureMessage: string) => void }) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const exportInvoice = async () => {
    if (!order || exporting) return;
    setExporting(true); setExportError('');
    try {
      const rows = (order.items || []).map((item) => `<tr><td>${escapeHtml(item.name || 'Footwear style')}<br><small>${escapeHtml(item.sizeSetLabel || 'Standard set')}</small></td><td>${Number(item.quantity || 0)}</td><td>${formatRupees(Number(item.wholesalePrice || 0))}</td><td>${formatRupees(Number(item.quantity || 0) * Number(item.wholesalePrice || 0))}</td></tr>`).join('');
      const html = `<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font-family:Arial,sans-serif;padding:28px;color:#222}h1{font-size:22px}small{color:#777}table{width:100%;border-collapse:collapse;margin-top:24px}td,th{text-align:left;padding:10px 6px;border-bottom:1px solid #ddd;font-size:12px}.total{font-size:18px;font-weight:bold;text-align:right;margin-top:24px}</style></head><body><h1>FOOTWEARKART · Order ${escapeHtml(order.id)}</h1><p>${escapeHtml(order.businessName || '')} · ${escapeHtml(order.deliveryLocation || '')}</p><table><thead><tr><th>Product</th><th>Pairs</th><th>Rate</th><th>Amount</th></tr></thead><tbody>${rows}</tbody></table><p>Items: ${formatRupees(order.subtotal || 0)}</p><p>Delivery: ${formatRupees(order.deliveryCharge || 0)}</p><p class="total">Order total: ${formatRupees(order.total || 0)}</p><p>Payment: ${escapeHtml(humanize(order.paymentMode || 'pending'))} · ${escapeHtml(humanize(order.paymentStatus || 'pending'))}</p></body></html>`;
      const file = await Print.printToFileAsync({ html });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: `FootwearKart order ${order.id}` });
      else setExportError('PDF was created, but sharing is unavailable on this device.');
    } catch { setExportError('Could not export this order as a PDF. Please try again.'); }
    finally { setExporting(false); }
  };
  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={Boolean(order)}>
      <View style={styles.invoiceBackdrop}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close order summary" onPress={onClose} style={StyleSheet.absoluteFill} />
        {order ? (
          <View style={styles.invoiceSheet}>
            <View style={styles.invoiceTop}>
              <View><Text style={styles.sectionLabel}>FOOTWEARKART · ORDER SUMMARY</Text><Text style={styles.invoiceTitle}>Order {order.id.slice(-7).toUpperCase()}</Text></View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close order summary" onPress={onClose} style={styles.invoiceClose}><Text style={styles.invoiceCloseText}>×</Text></Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.invoiceContent}>
              {order.businessName ? <Text style={styles.invoiceMeta}>{order.businessName}{order.deliveryLocation ? ` · ${order.deliveryLocation}` : ''}</Text> : order.deliveryLocation ? <Text style={styles.invoiceMeta}>{order.deliveryLocation}</Text> : null}
              {order.items?.map((item, index) => {
                const quantity = Number(item.quantity || 0);
                const rate = Number(item.wholesalePrice || 0);
                return <View key={`${order.id}-invoice-${index}`} style={styles.invoiceItem}>
                  <View style={styles.invoiceItemCopy}>
                    <Text style={styles.invoiceItemName}>{item.name || 'Footwear style'}</Text>
                    <Text style={styles.recordMeta}>{item.sizeSetLabel || 'Standard set'}{item.sizesPerSet?.length ? ` · ${item.sizesPerSet.join(' / ')}` : ''}</Text>
                    <Text style={styles.recordMeta}>{formatRupees(rate)} per pair × {quantity} pairs</Text>
                  </View>
                  <Text style={styles.invoiceLineTotal}>{formatRupees(quantity * rate)}</Text>
                </View>;
              })}
              <View style={styles.invoiceTotals}>
                <View style={styles.invoiceTotalRow}><Text style={styles.invoiceMeta}>Items</Text><Text style={styles.invoiceMeta}>{formatRupees(order.subtotal ?? (order.items || []).reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.wholesalePrice || 0), 0))}</Text></View>
                <View style={styles.invoiceTotalRow}><Text style={styles.invoiceMeta}>Delivery</Text><Text style={styles.invoiceMeta}>{formatRupees(order.deliveryCharge || 0)}</Text></View>
                <View style={[styles.invoiceTotalRow, styles.invoiceGrandTotal]}><Text style={styles.invoiceTotalLabel}>Order total</Text><Text style={styles.invoiceTotalLabel}>{formatRupees(order.total)}</Text></View>
                <View style={styles.invoiceTotalRow}><Text style={styles.invoiceMeta}>Payment</Text><Text style={styles.invoiceMeta}>{humanize(order.paymentMode || 'pending')} · {humanize(order.paymentStatus || 'pending')}</Text></View>
                {order.amountDueNow ? <View style={styles.invoiceTotalRow}><Text style={styles.invoiceMeta}>Due now</Text><Text style={styles.invoiceMeta}>{formatRupees(order.amountDueNow)}</Text></View> : null}
                {order.balanceDueOnDelivery ? <View style={styles.invoiceTotalRow}><Text style={styles.invoiceMeta}>Balance on delivery</Text><Text style={styles.invoiceMeta}>{formatRupees(order.balanceDueOnDelivery)}</Text></View> : null}
              </View>
              {order.paymentReceiptUrl ? <Pressable accessibilityRole="button" onPress={() => void onOpenLink(order.paymentReceiptUrl!, 'Could not open the payment receipt. Try again later.')} style={styles.receiptLink}><Text style={styles.receiptLinkText}>View payment receipt</Text></Pressable> : null}
            </ScrollView>
            {exportError ? <Text style={styles.invoiceMeta}>{exportError}</Text> : null}
            <Pressable accessibilityRole="button" onPress={() => void exportInvoice()} disabled={exporting} style={styles.invoiceExportButton}><Text style={styles.invoiceExportLabel}>{exporting ? 'Preparing PDF…' : 'Export / share PDF bill'}</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={onClose} style={styles.doneInvoiceButton}><Text style={styles.doneInvoiceLabel}>Done</Text></Pressable>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] || character);
}

function SavedStyleList({ products, loading, onOpen, onRemove }: { products: Product[]; loading: boolean; onOpen: (productId: string) => void; onRemove: (productId: string) => void }) {
  if (loading) return <RecordListSkeleton rows={3} />;
  if (!products.length) return <EmptyRecords title="Your shortlist is ready" detail="Tap the heart on a style in Discover and it will be saved here." />;
  return (
    <View style={styles.savedList}>
      {products.map((product) => {
        const image = productImageSource(product.images[0] || product.image);
        return <View key={product.id} style={styles.savedCard}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Open ${product.name}`} onPress={() => onOpen(product.id)} style={styles.savedImageButton}>
            {image ? <CatalogProductImage source={image} style={styles.savedImage} /> : <Text style={styles.savedFallback}>FK</Text>}
          </Pressable>
          <View style={styles.savedCopy}>
            <Pressable accessibilityRole="button" onPress={() => onOpen(product.id)}>
              <Text numberOfLines={1} style={styles.savedBrand}>{product.brand || product.category}</Text>
              <Text numberOfLines={2} style={styles.savedName}>{product.name}</Text>
            </Pressable>
            <Text style={styles.savedPrice}>{formatRupees(product.price || product.netRate || 0)} <Text style={styles.savedUnit}>/ pair · {isWalkarooProduct(product) ? '1 set = 6 pairs' : `MOQ ${product.moq}`}</Text></Text>
            <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${product.name} from saved styles`} onPress={() => onRemove(product.id)} style={styles.savedRemove}><Text style={styles.savedRemoveText}>Remove</Text></Pressable>
          </View>
        </View>;
      })}
    </View>
  );
}

function RewardList({ rewards }: { rewards: RewardRecord[] | null }) {
  if (rewards === null) return <RecordListSkeleton />;
  if (!rewards.length) return <EmptyRecords title="Good things are on the way" detail="Rewards assigned to your retailer account will show up here." />;
  return (
    <View style={styles.recordList}>
      {rewards.map((reward) => {
        const photo = reward.photoUrl ? productImageSource(reward.photoUrl) : null;
        return <View key={reward.id} style={styles.rewardCard}>
        <View style={styles.rewardMark}>{photo ? <Image source={photo} contentFit="cover" cachePolicy="memory-disk" style={styles.rewardPhoto} /> : <Text style={styles.rewardMarkText}>FK</Text>}</View>
        <View style={styles.rewardCopy}><Text style={styles.recordTitle}>{reward.title || 'Retailer reward'}</Text>{reward.description ? <Text style={styles.recordMeta}>{reward.description}</Text> : null}</View>
        <Text style={styles.rewardQuantity}>×{Number(reward.quantity || 0)}</Text>
      </View>;
      })}
    </View>
  );
}

function EmptyRecords({ title, detail }: { title: string; detail: string }) {
  return <View style={styles.emptyPanel}><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.muted}>{detail}</Text></View>;
}

function humanize(value: string) {
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatRupees(value: number) {
  return `₹${Number(value || 0).toLocaleString('en-IN')}`;
}

function timestamp(value?: { toDate?: () => Date }) {
  return value?.toDate ? value.toDate().getTime() : 0;
}

const colors = {
  ink: Brand.colors.ink,
  muted: Brand.colors.secondary,
  white: Brand.colors.surface,
  canvas: Brand.colors.canvas,
  line: Brand.colors.line,
  wheat: Brand.colors.tint,
  placeholder: '#8A96AB',
  red: Brand.colors.danger,
  green: Brand.colors.success,
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  keyboard: { flex: 1 },
  loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas },
  authContent: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 22, gap: 20 },
  profileContent: { width: '100%', maxWidth: 680, alignSelf: 'center', paddingHorizontal: 22, gap: 20 },
  profileTop: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 42 },
  languageCard: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 15, borderRadius: 22, backgroundColor: colors.white },
  languageTitle: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  languageOptions: { flexDirection: 'row', gap: 5, padding: 3, borderRadius: 999, backgroundColor: colors.canvas },
  languageOption: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  languageOptionSelected: { backgroundColor: Brand.colors.primary },
  languageOptionText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  languageOptionTextSelected: { color: colors.white },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: colors.white },
  backGlyph: { color: colors.ink, fontSize: 31, lineHeight: 34, marginTop: -4 },
  topTitle: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: '800' },
  topSpacer: { width: 38 },
  authIntro: { gap: 8, paddingTop: 10, paddingBottom: 2 },
  eyebrow: { color: colors.muted, fontSize: 11, fontWeight: '600', letterSpacing: 0.2 },
  authTitle: { color: colors.ink, fontSize: 34, lineHeight: 40, letterSpacing: -1, fontWeight: '700' },
  authSubtitle: { maxWidth: 420, color: colors.muted, fontSize: 15, lineHeight: 22 },
  modeSwitch: { flexDirection: 'row', padding: 4, borderRadius: 999, backgroundColor: colors.canvas },
  modeButton: { flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  modeButtonSelected: { backgroundColor: colors.white },
  modeText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  modeTextSelected: { color: colors.ink },
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 2 },
  stepProgress: { flex: 1, flexDirection: 'row', gap: 6 },
  stepTrack: { flex: 1, height: 4, borderRadius: 3, backgroundColor: colors.line },
  stepTrackActive: { backgroundColor: Brand.colors.primary },
  stepCount: { color: colors.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  formCard: { gap: 16, padding: 20, borderRadius: 26, backgroundColor: colors.white },
  dealBanner: { width: '100%', height: 130, marginBottom: 8, borderRadius: 24, backgroundColor: colors.canvas },
  formSectionTitle: { marginBottom: 1, color: colors.ink, fontSize: 16, fontWeight: '800', letterSpacing: -0.25 },
  field: { gap: 7 },
  fieldLabel: { color: colors.ink, fontSize: 11, fontWeight: '700' },
  input: { minHeight: 54, paddingHorizontal: 17, borderRadius: 17, backgroundColor: colors.canvas, color: colors.ink, fontSize: 15 },
  phoneField: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 16, borderRadius: 17, backgroundColor: colors.canvas },
  countryCode: { paddingRight: 11, borderRightWidth: 1, borderRightColor: colors.line, color: colors.ink, fontSize: 14, fontWeight: '700' },
  phoneInput: { flex: 1, minHeight: 48, color: colors.ink, fontSize: 14 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 999, backgroundColor: colors.canvas },
  chipSelected: { backgroundColor: Brand.colors.primary },
  chipText: { color: colors.ink, fontSize: 11, fontWeight: '600' },
  chipTextSelected: { color: colors.white },
  rangeLabel: { marginTop: 4 },
  rangeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  rangeChip: { minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 15, borderRadius: 999, backgroundColor: colors.canvas },
  rangeChipSelected: { backgroundColor: Brand.colors.primary },
  rangeText: { color: colors.ink, fontSize: 10, fontWeight: '700' },
  rangeTextSelected: { color: colors.white },
  inlineError: { color: colors.red, fontSize: 12, lineHeight: 17 },
  notice: { color: colors.green, fontSize: 12, lineHeight: 17 },
  primaryButton: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 4, paddingHorizontal: 20, borderRadius: 999, backgroundColor: Brand.colors.primary },
  primaryButtonText: { color: colors.white, fontSize: 13, fontWeight: '800' },
  buttonDisabled: { opacity: 0.48 },
  buttonPressed: { opacity: 0.78 },
  secondaryAction: { minHeight: 34, alignItems: 'center', justifyContent: 'center' },
  secondaryActionText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  privacyNote: { paddingHorizontal: 8, color: colors.muted, fontSize: 10, lineHeight: 15, textAlign: 'center' },
  profileLoading: { minHeight: 120, alignItems: 'center', justifyContent: 'center', gap: 12 },
  muted: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  identityCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 20, borderRadius: 26, backgroundColor: colors.white },
  editProfileButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 999, backgroundColor: Brand.colors.tint },
  editProfileText: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  editProfileCard: { gap: 16, padding: 20, borderRadius: 24, backgroundColor: colors.white },
  editProfileActions: { flexDirection: 'row', gap: 9, marginTop: 3 },
  cancelEditButton: { minHeight: 50, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderWidth: 1, borderColor: colors.line, borderRadius: 15, backgroundColor: colors.white },
  cancelEditText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  saveProfileButton: { flex: 1 },
  profileSaveNotice: { color: colors.green, fontSize: 11, fontWeight: '600' },
  avatar: { width: 62, height: 62, alignItems: 'center', justifyContent: 'center', borderRadius: 31, backgroundColor: Brand.colors.primary },
  avatarText: { color: colors.white, fontSize: 23, fontWeight: '800' },
  identityCopy: { flex: 1, gap: 3 },
  identityName: { color: colors.ink, fontSize: 18, fontWeight: '800' },
  identityBusiness: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  identityMeta: { color: colors.muted, fontSize: 10 },
  accountFacts: { gap: 11, padding: 20, borderRadius: 24, backgroundColor: colors.white },
  sectionLabel: { marginBottom: 1, color: colors.muted, fontSize: 11, fontWeight: '600', letterSpacing: 0 },
  factLabel: { color: colors.muted, fontSize: 10 },
  factValue: { color: colors.ink, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  factDivider: { height: 1, marginVertical: 3, backgroundColor: colors.line },
  statsRow: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, gap: 5, padding: 16, borderRadius: 22, backgroundColor: colors.white },
  statValue: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  statLabel: { color: colors.muted, fontSize: 10, fontWeight: '600', letterSpacing: 0 },
  recordSwitcher: { flexDirection: 'row', gap: 5, padding: 4, borderRadius: 999, backgroundColor: colors.canvas },
  recordTab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 999 },
  recordTabSelected: { backgroundColor: colors.white },
  recordTabText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  recordTabTextSelected: { color: colors.ink },
  recordList: { gap: 9 },
  orderItems: { gap: 3, paddingTop: 3 },
  cancelledOrder: { padding: 10, borderRadius: 12, backgroundColor: '#F8EEEE', color: colors.red, fontSize: 11, fontWeight: '700' },
  timeline: { flexDirection: 'row', paddingVertical: 10 },
  timelineStep: { flex: 1, minWidth: 0 },
  timelineTrack: { flexDirection: 'row', alignItems: 'center' },
  timelineDot: { width: 10, height: 10, borderWidth: 1.5, borderColor: '#D4D1C8', borderRadius: 8, backgroundColor: colors.white },
  timelineDotActive: { borderColor: Brand.colors.primary, backgroundColor: Brand.colors.primary },
  timelineLine: { flex: 1, height: 2, backgroundColor: '#E8E5DE' },
  timelineLineActive: { backgroundColor: Brand.colors.primary },
  timelineLabel: { marginTop: 5, color: '#96938C', fontSize: 7, fontWeight: '600' },
  timelineLabelActive: { color: colors.ink, fontWeight: '800' },
  deliveryCard: { gap: 5, padding: 12, borderRadius: 14, backgroundColor: colors.canvas },
  invoiceBackdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15, 15, 13, 0.38)' },
  invoiceSheet: { maxHeight: '88%', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 20, borderTopLeftRadius: 25, borderTopRightRadius: 25, backgroundColor: colors.white },
  invoiceTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingBottom: 12 },
  invoiceTitle: { marginTop: 4, color: colors.ink, fontSize: 20, fontWeight: '800' },
  invoiceClose: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: colors.canvas },
  invoiceCloseText: { color: colors.ink, fontSize: 23, lineHeight: 26 },
  invoiceContent: { gap: 5, paddingBottom: 14 },
  invoiceMeta: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  invoiceItem: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderColor: colors.line },
  invoiceItemCopy: { flex: 1, gap: 4 },
  invoiceItemName: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  invoiceLineTotal: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  invoiceTotals: { gap: 8, paddingTop: 12 },
  invoiceTotalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  invoiceGrandTotal: { marginTop: 4, paddingTop: 10, borderTopWidth: 1, borderColor: colors.line },
  invoiceTotalLabel: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  doneInvoiceButton: { minHeight: 52, alignItems: 'center', justifyContent: 'center', marginTop: 10, borderRadius: 999, backgroundColor: Brand.colors.primary },
  doneInvoiceLabel: { color: colors.white, fontSize: 12, fontWeight: '800' },
  invoiceExportButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', marginTop: 8, borderWidth: 1, borderColor: colors.ink, borderRadius: 14, backgroundColor: colors.white },
  invoiceExportLabel: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  savedList: { gap: 9 },
  savedCard: { minHeight: 112, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 22, backgroundColor: colors.white },
  savedImageButton: { width: 92, height: 92, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: colors.white },
  savedImage: { width: '100%', height: '100%' },
  savedFallback: { color: colors.muted, fontSize: 16, fontWeight: '800' },
  savedCopy: { flex: 1, alignItems: 'flex-start', gap: 4 },
  savedBrand: { color: colors.muted, fontSize: 9, fontWeight: '800', letterSpacing: 0.7, textTransform: 'uppercase' },
  savedName: { color: colors.ink, fontSize: 12, fontWeight: '700', lineHeight: 16 },
  savedPrice: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  savedUnit: { color: colors.muted, fontSize: 9, fontWeight: '500' },
  savedRemove: { paddingVertical: 2 },
  savedRemoveText: { color: colors.red, fontSize: 10, fontWeight: '700' },
  recordCard: { gap: 8, padding: 18, borderRadius: 22, backgroundColor: colors.white },
  recordCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  recordTitle: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '800' },
  recordStatus: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 10, backgroundColor: colors.wheat, color: colors.ink, fontSize: 9, fontWeight: '700' },
  recordMeta: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  recordAmount: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  receiptLink: { alignSelf: 'flex-start', marginTop: 1, paddingVertical: 4 },
  receiptLinkText: { color: colors.ink, fontSize: 10, fontWeight: '800', textDecorationLine: 'underline' },
  rewardCard: { minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 22, backgroundColor: colors.white },
  rewardMark: { width: 42, height: 42, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.wheat },
  rewardPhoto: { width: '100%', height: '100%' },
  rewardMarkText: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  rewardCopy: { flex: 1, gap: 4 },
  rewardQuantity: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  emptyPanel: { gap: 9, padding: 22, borderRadius: 24, backgroundColor: colors.white },
  emptyTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  signOutButton: { minHeight: 52, alignItems: 'center', justifyContent: 'center', borderRadius: 999, backgroundColor: colors.wheat },
  signOutText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
});
