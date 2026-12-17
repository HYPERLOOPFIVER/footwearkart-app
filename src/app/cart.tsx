import { useEffect, useMemo, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Gift,
  MapPin,
  PhoneCall,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand } from '@/constants/theme';
import * as DocumentPicker from 'expo-document-picker';
import * as Location from 'expo-location';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  runTransaction,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { File } from 'expo-file-system';
import { useCart } from '@/components/cart-provider';
import { useCatalog } from '@/components/catalog-provider';
import { CartScreenSkeleton, CatalogProductImage } from '@/components/catalog-skeleton';
import { LocalizedText as Text } from '@/components/localized-text';
import { auth, db, storage } from '@/lib/firebase';
import { productFromFirestore, productImageSource, quantityDiscountPercent } from '@/lib/catalog';
import { reserveProductStock } from '@/lib/inventory';
import { recordUserInteraction } from '@/lib/user-activity';
import { SCHEME_REWARDS } from '@/lib/winter-scheme';
import {
  calculateDeliveryEstimate,
  distanceFromStoreCoordinates,
  estimateDistanceFromStore,
  ORIGIN_CITY,
  SUPPORT_PHONE,
  UPI_BANK,
  UPI_ID,
  useStoreLocation,
} from '@/lib/delivery';

type SavedDeliveryAddress = { id: string; label?: string; name?: string; phone?: string; address: string; landmark?: string; city?: string; postalCode?: string; state?: string; latitude?: number | null; longitude?: number | null };
type RetailerProfile = { name?: string; businessName?: string; location?: string; state?: string; postalCode?: string; address?: string; phone?: string; landmark?: string; latitude?: number | null; longitude?: number | null; addresses?: SavedDeliveryAddress[] };
type PaymentMode = 'cod' | 'upi';
type CheckoutOrder = {
  id: string;
  total: number;
  amountDueNow: number;
  balanceDueOnDelivery: number;
  paymentMode: PaymentMode;
  utrNumber?: string;
  paymentReceiptUrl?: string;
  deliveryEstimateLabel?: string;
};

type AppliedCoupon = {
  code: string;
  discountAmount: number;
  description: string;
  validatedSubtotal: number;
};

const MAX_RECEIPT_SIZE = 10 * 1024 * 1024;
const formatPrice = (value: number) => `₹${Math.round(value).toLocaleString('en-IN')}`;

export default function CartScreen() {
  const insets = useSafeAreaInsets();
  const { config } = useCatalog();
  const { lines, pairCount, subtotal, ready: cartReady, synced: cartSynced, syncError: cartSyncError, setQuantity, remove, clear } = useCart();

  // Checkout: cart → delivery → payment method → UPI payment → confirmation.
  const [step, setStep] = useState<0 | 1 | 2 | 3 | 4>(0);

  // User auth & profile
  const [user, setUser] = useState<User | null>(auth?.currentUser ?? null);
  const previousAuthUserId = useRef<string | null>(auth?.currentUser?.uid ?? null);
  const hydratedProfileUserId = useRef<string | null>(null);
  const { storeLocation, updateLocation } = useStoreLocation(user?.uid);
  const [profile, setProfile] = useState<RetailerProfile | null>(null);
  const [selectedAddressId, setSelectedAddressId] = useState('');
  const [addingAddress, setAddingAddress] = useState(false);

  // Delivery details
  const [deliveryName, setDeliveryName] = useState('');
  const [deliveryPhone, setDeliveryPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLandmark, setDeliveryLandmark] = useState('');
  const [deliveryCity, setDeliveryCity] = useState('');
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationBusy, setLocationBusy] = useState(false);

  // Payment
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cod');
  const [utrNumber, setUtrNumber] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [upiPaymentInitiated, setUpiPaymentInitiated] = useState(false);

  // Coupon state
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const [couponError, setCouponError] = useState('');

  // Processing state
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [placedOrder, setPlacedOrder] = useState<CheckoutOrder | null>(null);

  // Auth listener
  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (nextUser) => {
      const retailer = nextUser && !nextUser.isAnonymous ? nextUser : null;
      const nextUserId = retailer?.uid ?? null;
      if (previousAuthUserId.current !== nextUserId) {
        previousAuthUserId.current = nextUserId;
        hydratedProfileUserId.current = null;
        setProfile(null);
        setDeliveryName('');
        setDeliveryPhone('');
        setDeliveryAddress('');
        setDeliveryLandmark('');
        setDeliveryCity('');
        setSelectedAddressId('');
        setAddingAddress(false);
        setCoordinates(null);
        setAppliedCoupon(null);
        setUpiPaymentInitiated(false);
        setUtrNumber('');
        setStep(0);
        setPlacedOrder(null);
      }
      setUser(retailer);
      if (retailer?.phoneNumber) {
        setDeliveryPhone((cur) => cur || retailer.phoneNumber?.replace('+91', '') || '');
      }
    });
  }, []);

  useEffect(() => {
    if (step === 0 || step === 4 || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setError('');
      setNotice('');
      setStep((current) => current > 0 && current < 4 ? (current - 1) as 0 | 1 | 2 | 3 : current);
      return true;
    });
    return () => subscription.remove();
  }, [step]);

  // Profile listener
  useEffect(() => {
    if (!user || !db) return;
    return onSnapshot(doc(db, 'users', user.uid), (snapshot) => {
      if (snapshot.exists()) {
        const nextProfile = snapshot.data() as RetailerProfile;
        setProfile(nextProfile);
        if (hydratedProfileUserId.current === user.uid) return;
        hydratedProfileUserId.current = user.uid;
        const savedAddresses = addressesForProfile(nextProfile);
        const preferredAddress = savedAddresses[0];
        if (preferredAddress) {
          setSelectedAddressId((current) => current || preferredAddress.id);
          setDeliveryName((current) => current || preferredAddress.name || nextProfile.name || nextProfile.businessName || '');
          setDeliveryPhone((current) => current || preferredAddress.phone?.replace('+91', '') || nextProfile.phone?.replace('+91', '') || user.phoneNumber?.replace('+91', '') || '');
          setDeliveryAddress((current) => current || preferredAddress.address);
          setDeliveryCity((current) => current || preferredAddress.city || [preferredAddress.postalCode, preferredAddress.state].filter(Boolean).join(', ') || nextProfile.location || '');
          setDeliveryLandmark((current) => current || preferredAddress.landmark || '');
          if (typeof preferredAddress.latitude === 'number' && typeof preferredAddress.longitude === 'number') setCoordinates({ latitude: preferredAddress.latitude, longitude: preferredAddress.longitude });
        } else {
          setDeliveryName((current) => current || nextProfile.name || nextProfile.businessName || '');
          setDeliveryPhone((current) => current || nextProfile.phone?.replace('+91', '') || user.phoneNumber?.replace('+91', '') || '');
          setDeliveryAddress((current) => current || nextProfile.address || '');
          setDeliveryCity((current) => current || [nextProfile.location, nextProfile.state, nextProfile.postalCode].filter(Boolean).join(', ') || nextProfile.location || '');
          setDeliveryLandmark((current) => current || nextProfile.landmark || '');
          if (typeof nextProfile.latitude === 'number' && typeof nextProfile.longitude === 'number') setCoordinates({ latitude: nextProfile.latitude, longitude: nextProfile.longitude });
        }
      }
    });
  }, [user]);

  const savedAddresses = useMemo(() => addressesForProfile(profile), [profile]);

  // Delivery distance calculation
  const deliveryOrigin = config?.deliveryOrigin || ORIGIN_CITY;
  const calculatedDistance = useMemo(() => {
    if (coordinates) {
      return distanceFromStoreCoordinates(coordinates.latitude, coordinates.longitude, deliveryOrigin);
    }
    const query = deliveryCity || deliveryAddress || [storeLocation?.location, storeLocation?.state, storeLocation?.postalCode].filter(Boolean).join(', ');
    if (query) {
      return estimateDistanceFromStore(query, deliveryOrigin);
    }
    return null;
  }, [coordinates, deliveryCity, deliveryAddress, storeLocation?.location, storeLocation?.state, storeLocation?.postalCode, deliveryOrigin]);

  const deliveryDistanceKm = calculatedDistance ?? 0;
  const deliveryEstimate = useMemo(() => calculateDeliveryEstimate(deliveryDistanceKm), [deliveryDistanceKm]);

  // Shipping & Totals
  const freeDeliveryThreshold = config?.freeDeliveryThreshold ?? 4_999;
  const minimumCartValue = Math.max(0, config?.minimumCartValue ?? 0);
  const cartMinimumRemaining = Math.max(0, minimumCartValue - subtotal);
  const meetsMinimumCartValue = cartMinimumRemaining === 0;
  const distanceLimitKm = config?.distanceLimitKm ?? 10;
  const deliveryFee = config?.deliveryFee ?? 85;
  const shippingCharge = deliveryDistanceKm > distanceLimitKm && subtotal < freeDeliveryThreshold ? deliveryFee : 0;
  const volumeSavings = useMemo(() => lines.reduce((sum, line) => {
    const pairs = line.quantity * line.pairsPerSet;
    const rate = line.sizeSet?.price ?? line.product.price ?? line.product.netRate ?? 0;
    return sum + pairs * rate * quantityDiscountPercent(config?.offers ?? [], line.product.id, pairs) / 100;
  }, 0), [config?.offers, lines]);
  const cartRewardOffers = (config?.offers ?? []).filter((offer) => offer.kind === 'cart_reward' && (offer.thresholdAmount || 0) > 0).sort((a, b) => (a.thresholdAmount || 0) - (b.thresholdAmount || 0));
  const latestUnlockedCartReward = cartRewardOffers.filter((offer) => subtotal >= (offer.thresholdAmount || 0)).at(-1);
  const nextCartReward = cartRewardOffers.find((offer) => (offer.thresholdAmount || 0) > subtotal) || cartRewardOffers[cartRewardOffers.length - 1];
  const unlockedSchemeReward = SCHEME_REWARDS.filter((reward) => subtotal >= reward.threshold).at(-1);
  const nextSchemeReward = SCHEME_REWARDS.find((reward) => reward.threshold > subtotal);
  const currentSchemeThreshold = unlockedSchemeReward?.threshold || 0;
  const schemeProgress = nextSchemeReward
    ? Math.max(0, Math.min(1, (subtotal - currentSchemeThreshold) / (nextSchemeReward.threshold - currentSchemeThreshold)))
    : 1;

  // Coupon discount computation
  const activeCoupon = appliedCoupon?.validatedSubtotal === subtotal ? appliedCoupon : null;
  const couponDiscountAmount = activeCoupon?.discountAmount ?? 0;
  const total = Math.max(0, subtotal - couponDiscountAmount + shippingCharge);

  // COD: 10% advance required via UPI deeplink; remaining 90% in cash on arrival.
  // UPI: 100% full payment now via UPI deeplink.
  const amountDueNow = paymentMode === 'cod' ? Math.round(total * 0.1) : total;
  const balanceDueOnDelivery = paymentMode === 'cod' ? total - amountDueNow : 0;

  // UPI deeplink URL with the configured UPI ID 7004766211@ibl
  const upiDeeplinkUrl = useMemo(() => {
    const params = new URLSearchParams({
      pa: UPI_ID,
      pn: 'FootwearKart',
      am: amountDueNow.toFixed(2),
      cu: 'INR',
      tn: `FootwearKart Order`,
    });
    return `upi://pay?${params.toString()}`;
  }, [amountDueNow]);

  const handleCopyUpi = async () => {
    void Haptics.selectionAsync();
    try {
      await Clipboard.setStringAsync(UPI_ID);
      setError('');
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2500);
    } catch {
      setError('Could not copy the UPI ID. You can select and copy it manually from the payment details below.');
    }
  };

  const handleCallSupport = async () => {
    setError('');
    try {
      await Linking.openURL(`tel:${SUPPORT_PHONE}`);
    } catch {
      setError(`Calling isn't available here. Contact FootwearKart support at ${SUPPORT_PHONE}.`);
    }
  };

  const handleCartBack = () => {
    if (step > 0 && step < 4) {
      setStep((current) => (current - 1) as 0 | 1 | 2 | 3);
      setError('');
      setNotice('');
      return;
    }
    if (step === 4) {
      router.navigate('/my-orders');
      return;
    }
    router.back();
  };

  const handleOpenUpiApp = async () => {
    setError('');
    setNotice('');
    setUpiPaymentInitiated(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      // Don't preflight with canOpenURL: Android package visibility can report
      // false for installed UPI apps unless each app scheme is declared.
      await Linking.openURL(upiDeeplinkUrl);
    } catch {
      setError(`UPI app couldn't open. Pay ${formatPrice(amountDueNow)} to ${UPI_ID} (${UPI_BANK}) manually, then enter the UTR below.`);
    }
  };

  const handlePaymentModeChange = (mode: PaymentMode) => {
    setPaymentMode(mode);
    setUpiPaymentInitiated(false);
    setUtrNumber('');
  };

  const handleDetectLocation = async () => {
    setError('');
    setLocationBusy(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setError('Location access was denied. You can manually enter your city or PIN code.');
        return;
      }
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = loc.coords;
      setCoordinates({ latitude, longitude });

      let locName = '';
      try {
        const [geo] = await Location.reverseGeocodeAsync({ latitude, longitude });
        if (geo) {
          const parts = [geo.city || geo.subregion || geo.district, geo.postalCode].filter(Boolean);
          locName = parts.join(', ');
        }
      } catch {
        // fallback
      }
      if (!locName) locName = `Lat: ${latitude.toFixed(2)}, Lon: ${longitude.toFixed(2)}`;

      setDeliveryCity(locName);
      if (!deliveryAddress) setDeliveryAddress(locName);

      // Save to store location
      const dist = distanceFromStoreCoordinates(latitude, longitude, deliveryOrigin);
      await updateLocation({
        location: locName,
        latitude,
        longitude,
        distanceKm: dist,
      });

      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setNotice(`Location updated: ${locName}`);
    } catch {
      setError('Could not detect location. Please type your city or PIN.');
    } finally {
      setLocationBusy(false);
    }
  };

  const handleApplyCoupon = async () => {
    setCouponError('');
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError('Please enter a coupon code.');
      return;
    }

    void Haptics.selectionAsync();
    if (!db) {
      setCouponError('Coupons are temporarily unavailable. Please try again later.');
      return;
    }

    try {
      const snap = await getDoc(doc(db, 'coupons', code));
      if (!snap.exists()) {
        setCouponError('This coupon is invalid or has expired.');
        return;
      }
      const data = snap.data();
      const now = Date.now();
      const asMillis = (value: unknown) => {
        if (value && typeof value === 'object' && 'toMillis' in value && typeof value.toMillis === 'function') return value.toMillis();
        if (value instanceof Date) return value.getTime();
        if (typeof value === 'string' || typeof value === 'number') return new Date(value).getTime();
        return null;
      };
      const startsAt = asMillis(data.startsAt);
      const expiresAt = asMillis(data.expiresAt);
      const maxUses = Math.max(0, Number(data.maxUses) || 0);
      const usedCount = Math.max(0, Number(data.usedCount) || 0);
      const allowedUserIds = Array.isArray(data.allowedUserIds) ? data.allowedUserIds.map(String) : [];
      const maxUsesPerUser = Math.max(0, Number(data.maxUsesPerUser) || 0);
      const redemptionsByUser = data.redemptionsByUser && typeof data.redemptionsByUser === 'object' ? data.redemptionsByUser as Record<string, unknown> : {};
      const currentUserRedemptions = user?.uid ? Math.max(0, Number(redemptionsByUser[user.uid]) || 0) : 0;
      if ((data.startsAt != null && startsAt === null) || (data.expiresAt != null && expiresAt === null) || data.active === false || (startsAt !== null && startsAt > now) || (expiresAt !== null && expiresAt < now) || (maxUses > 0 && usedCount >= maxUses) || (maxUsesPerUser > 0 && currentUserRedemptions >= maxUsesPerUser) || (allowedUserIds.length > 0 && (!user?.uid || !allowedUserIds.includes(user.uid)))) {
        setCouponError('This coupon is invalid or has expired.');
        return;
      }
      const discountPercent = Math.max(0, Math.min(100, Number(data.discountPercent) || 0));
      const flatDiscount = Number(data.flatDiscount) || 0;
      const minimumOrder = Number(data.minimumOrder) || 0;
      if (minimumOrder > 0 && subtotal < minimumOrder) {
        setCouponError(`This coupon requires a minimum order of ${formatPrice(minimumOrder)}.`);
        return;
      }
      const percentageDiscount = discountPercent > 0 ? Math.round((subtotal * discountPercent) / 100) : 0;
      const maxDiscount = Number(data.maxDiscount) || 0;
      const computed = Math.min(subtotal, maxDiscount > 0 ? Math.min(percentageDiscount, maxDiscount) : percentageDiscount) || Math.min(subtotal, flatDiscount);
      if (computed <= 0) {
        setCouponError('This coupon is not configured with a valid discount.');
        return;
      }
      setAppliedCoupon({ code, discountAmount: computed, description: data.description || 'Wholesale discount coupon', validatedSubtotal: subtotal });
      setCouponInput('');
    } catch {
      setCouponError('Could not validate this coupon. Check your connection and try again.');
    }
  };

  const handleRemoveCoupon = () => {
    void Haptics.selectionAsync();
    setAppliedCoupon(null);
  };

  const handleGoToDeliveryStep = () => {
    setError('');
    if (!lines.length) return;
    if (!meetsMinimumCartValue) {
      setError(`Add ${formatPrice(cartMinimumRemaining)} more to meet the minimum order value of ${formatPrice(minimumCartValue)}.`);
      return;
    }
    if (!user) {
      setNotice('Sign in to your retailer account before checkout so this order is saved to your account.');
      router.navigate('/profile');
      return;
    }
    if (!cartSynced) {
      setNotice('Syncing your saved cart. You can keep editing; checkout will be ready in a moment.');
      return;
    }
    recordUserInteraction({ action: 'checkout.start', targetType: 'cart', route: '/cart' });
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setStep(1);
  };

  const handleSelectSavedAddress = (address: SavedDeliveryAddress) => {
    setSelectedAddressId(address.id);
    setAddingAddress(false);
    setDeliveryName(address.name || profile?.name || profile?.businessName || '');
    setDeliveryPhone((address.phone || profile?.phone || user?.phoneNumber || '').replace('+91', ''));
    setDeliveryAddress(address.address);
    setDeliveryLandmark(address.landmark || '');
    setDeliveryCity(address.city || [address.postalCode, address.state].filter(Boolean).join(', '));
    setCoordinates(typeof address.latitude === 'number' && typeof address.longitude === 'number' ? { latitude: address.latitude, longitude: address.longitude } : null);
  };

  const handleGoToPaymentStep = async () => {
    setError('');
    if (!meetsMinimumCartValue) {
      setError(`Your order must be at least ${formatPrice(minimumCartValue)} before continuing.`);
      setStep(0);
      return;
    }
    if (!cartSynced) {
      setNotice('Syncing your saved cart. Please wait a moment before continuing to payment.');
      return;
    }
    if (!deliveryName.trim()) {
      setError('Please enter the recipient / contact name.');
      return;
    }
    const cleanPh = deliveryPhone.replace(/\D/g, '');
    if (cleanPh.length < 10) {
      setError('Please enter a valid 10-digit delivery phone number.');
      return;
    }
    if (!deliveryAddress.trim()) {
      setError('Please enter the complete delivery address.');
      return;
    }
    if (!/[1-9]\d{5}/.test(deliveryCity)) {
      setError('Enter the delivery PIN code with your city.');
      return;
    }
    if (calculatedDistance === null) {
      setError('We could not estimate delivery for this PIN. Use GPS to confirm the delivery location.');
      return;
    }
    if (!selectedAddressId || addingAddress) {
      if (user && db) {
        const postalCode = deliveryCity.match(/[1-9]\d{5}/)?.[0] || profile?.postalCode || storeLocation?.postalCode || '';
        const addressId = `address-${Date.now()}`;
        const newAddress: SavedDeliveryAddress = {
          id: addressId,
          label: `Address ${savedAddresses.length + 1}`,
          name: deliveryName.trim(),
          phone: cleanPh,
          address: deliveryAddress.trim(),
          landmark: deliveryLandmark.trim(),
          city: deliveryCity.trim(),
          postalCode,
          state: profile?.state || storeLocation?.state || '',
          ...(coordinates ? { latitude: coordinates.latitude, longitude: coordinates.longitude } : {}),
        };
        const nextAddresses = [...savedAddresses, newAddress];
        try {
          await setDoc(doc(db, 'users', user.uid), { addresses: nextAddresses }, { merge: true });
          setProfile((current) => ({ ...(current || {}), addresses: nextAddresses }));
          setSelectedAddressId(addressId);
          setAddingAddress(false);
          setNotice('Address saved for your next order.');
        } catch {
          setNotice('Address could not be saved this time. You can still continue with checkout.');
        }
      }
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setStep(2);
  };

  const handleContinueToPayment = () => {
    setError('');
    if (!cartSynced) {
      setNotice('Syncing your saved cart. Please wait a moment before continuing.');
      return;
    }
    setUpiPaymentInitiated(false);
    setUtrNumber('');
    setStep(3);
  };

  const handleVerifyAndPlaceOrder = async () => {
    setError('');
    setNotice('');
    if (!user) {
      setError('Sign in to your retailer account before placing this order.');
      router.navigate('/profile');
      return;
    }
    if (!cartSynced) {
      setNotice('Syncing your saved cart. Please wait a moment before placing the order.');
      return;
    }
    if (!meetsMinimumCartValue) {
      setError(`Your order must be at least ${formatPrice(minimumCartValue)} before placing it.`);
      setStep(0);
      return;
    }

    if (!upiPaymentInitiated) {
      setError('Tap the fixed Pay via UPI button first, then enter the transaction reference.');
      return;
    }

    const cleanUtr = utrNumber.trim();
    if (!cleanUtr) {
      setError('Please enter the 12-digit UPI Transaction / UTR number from your payment app.');
      return;
    }
    if (cleanUtr.length < 6) {
      setError('Please enter a valid UPI Transaction / UTR reference number.');
      return;
    }

    const firestore = db;
    if (!firestore) {
      setError('Order service is currently unavailable. Please check your connection.');
      return;
    }

    setCheckoutBusy(true);
    try {
      // Build order items
      const orderItems = lines.map((line) => {
        const pairs = line.quantity * line.pairsPerSet;
        const discountPercent = quantityDiscountPercent(config?.offers ?? [], line.product.id, pairs);
        const baseRate = line.sizeSet?.price ?? line.product.price ?? line.product.netRate ?? 0;
        const finalWholesaleRate = baseRate * (1 - discountPercent / 100);
        return {
          productId: line.product.id,
          variantId: line.sizeSet?.id ?? null,
          name: line.product.name,
          brand: line.product.brand,
          category: line.product.category,
          quantity: pairs,
          sets: line.quantity,
          sizesPerSet: line.sizeSet?.sizes ?? line.product.sizes ?? [],
          sizeSetLabel: line.sizeSet?.label ?? 'Standard size set',
          wholesalePrice: finalWholesaleRate,
          listWholesalePrice: line.product.price,
          schemeDiscountPercent: discountPercent,
          mrp: line.product.mrp ?? null,
        };
      });

      const orderRef = doc(collection(firestore, 'orders'));
      const orderData = {
        userId: user.uid,
        customerName: deliveryName.trim(),
        phone: deliveryPhone.trim(),
        businessName: profile?.businessName || deliveryName.trim(),
        deliveryAddress: {
          name: deliveryName.trim(),
          phone: deliveryPhone.trim(),
          address: deliveryAddress.trim(),
          landmark: deliveryLandmark.trim(),
          city: deliveryCity.trim() || 'Siwan',
          postalCode: profile?.postalCode || storeLocation?.postalCode || null,
          state: profile?.state || storeLocation?.state || null,
        },
        deliveryLocation: [deliveryAddress.trim(), deliveryLandmark.trim(), deliveryCity.trim()].filter(Boolean).join(', '),
        items: orderItems,
        subtotal: subtotal + volumeSavings,
        quantityDiscount: volumeSavings,
        couponCode: activeCoupon?.code ?? null,
        couponDiscount: couponDiscountAmount,
        deliveryDistanceKm,
        deliveryCharge: shippingCharge,
        deliveryEstimate: deliveryEstimate.label,
        total,
        amountDueNow,
        balanceDueOnDelivery,
        advancePercent: paymentMode === 'cod' ? 10 : 100,
        status: 'placed',
        paymentStatus: 'pending_verification',
        paymentMode: paymentMode === 'cod' ? 'cod_advance_upi' : 'upi_full',
        paymentProvider: 'upi_deeplink',
        upiAddress: UPI_ID,
        upiBank: UPI_BANK,
        transactionNumber: cleanUtr,
        utrNumber: cleanUtr,
        createdAt: serverTimestamp(),
      };

      const productRefs = new Map(lines.map((line) => [line.product.id, doc(firestore, 'products', line.product.id)]));
      await runTransaction(firestore, async (transaction) => {
        const liveSnapshots = await Promise.all([...productRefs.entries()].map(async ([productId, reference]) => [productId, await transaction.get(reference)] as const));
        const liveCommerceSnapshot = await transaction.get(doc(firestore, 'store_config', 'commerce'));
        const liveMinimumCartValue = Math.max(0, Number(liveCommerceSnapshot.data()?.minimumCartValue) || 0);
        if (subtotal < liveMinimumCartValue) throw new Error(`This store now requires a minimum cart value of ${formatPrice(liveMinimumCartValue)}.`);
        const workingProducts = new Map<string, Record<string, unknown>>();
        const parsedProducts = new Map<string, ReturnType<typeof productFromFirestore>>();
        for (const [productId, snapshot] of liveSnapshots) {
          if (!snapshot.exists()) throw new Error(`${lines.find((line) => line.product.id === productId)?.product.name || 'A style'} is no longer in the catalog.`);
          const raw = snapshot.data();
          const product = productFromFirestore(productId, raw);
          if (raw.active === false || ['draft', 'archived', 'inactive', 'sold_out'].includes(String(raw.status || '').toLowerCase())) {
            throw new Error(`${product.name} is no longer available. Remove it from your cart to continue.`);
          }
          const previous = lines.find((line) => line.product.id === productId)?.product;
          if (previous && Math.abs((previous.price || previous.netRate || 0) - (product.price || product.netRate || 0)) >= 0.01) {
            throw new Error(`${product.name}'s wholesale price changed. Return to your cart to review the updated price.`);
          }
          workingProducts.set(productId, { ...raw });
          parsedProducts.set(productId, product);
        }

        const warehouseIds = [...new Set(lines.flatMap((line) => {
          const product = parsedProducts.get(line.product.id);
          if (!product?.inventoryTracked) return [];
          const variant = product.sizeSets.find((set) => (line.sizeSet?.id && set.id === line.sizeSet.id) || set.label === line.sizeSet?.label);
          return Object.keys(variant?.stockByWarehouse || product.stockByWarehouse || {});
        }))];
        const warehouseSnapshots = await Promise.all(warehouseIds.map(async (warehouseId) => [warehouseId, await transaction.get(doc(firestore, 'warehouses', warehouseId))] as const));
        const activeWarehouseIds = warehouseSnapshots.filter(([, snapshot]) => snapshot.exists() && snapshot.data().active !== false).map(([warehouseId]) => warehouseId);
        const couponRef = activeCoupon ? doc(firestore, 'coupons', activeCoupon.code) : null;
        const couponSnapshot = couponRef ? await transaction.get(couponRef) : null;
        if (activeCoupon && (!couponSnapshot?.exists() || couponSnapshot.data().active === false)) {
          throw new Error('This coupon is no longer available. Remove it and try again.');
        }
        if (activeCoupon && couponSnapshot?.exists()) {
          const coupon = couponSnapshot.data();
          const maxUses = Math.max(0, Number(coupon.maxUses) || 0);
          const usedCount = Math.max(0, Number(coupon.usedCount) || 0);
          const maxUsesPerUser = Math.max(0, Number(coupon.maxUsesPerUser) || 0);
          const redemptionsByUser = coupon.redemptionsByUser && typeof coupon.redemptionsByUser === 'object' ? coupon.redemptionsByUser as Record<string, unknown> : {};
          const userRedemptions = user?.uid ? Math.max(0, Number(redemptionsByUser[user.uid]) || 0) : 0;
          const allowedUserIds = Array.isArray(coupon.allowedUserIds) ? coupon.allowedUserIds.map(String) : [];
          const startsAt = coupon.startsAt?.toMillis?.() ?? (coupon.startsAt ? new Date(coupon.startsAt).getTime() : null);
          const expiresAt = coupon.expiresAt?.toMillis?.() ?? (coupon.expiresAt ? new Date(coupon.expiresAt).getTime() : null);
          if ((maxUses > 0 && usedCount >= maxUses) || (maxUsesPerUser > 0 && userRedemptions >= maxUsesPerUser) || (allowedUserIds.length > 0 && (!user?.uid || !allowedUserIds.includes(user.uid))) || (startsAt !== null && startsAt > Date.now()) || (expiresAt !== null && expiresAt < Date.now())) {
            throw new Error('This coupon is no longer available. Remove it and try again.');
          }
          if (subtotal < (Number(coupon.minimumOrder) || 0)) throw new Error('Your cart no longer meets this coupon’s minimum order amount.');
        }
        const reservedItems = [] as (typeof orderItems[number] & { inventoryAllocations?: { warehouseId: string; sets: number }[] })[];

        for (let index = 0; index < lines.length; index += 1) {
          const line = lines[index];
          const productId = line.product.id;
          const raw = workingProducts.get(productId)!;
          const product = parsedProducts.get(productId)!;
          const variant = product.sizeSets.find((set) => (line.sizeSet?.id && set.id === line.sizeSet.id) || set.label === line.sizeSet?.label);
          const livePrice = variant?.price ?? product.price ?? product.netRate ?? 0;
          const cartPrice = line.sizeSet?.price ?? line.product.price ?? line.product.netRate ?? 0;
          if (Math.abs(livePrice - cartPrice) >= 0.01) throw new Error(`${product.name} changed price. Return to your cart to review it.`);
          let inventoryAllocations: { warehouseId: string; sets: number }[] = [];
          if (product.inventoryTracked) {
            const reservation = reserveProductStock(raw, line.sizeSet?.id, line.sizeSet?.label || 'Standard size run', line.quantity, activeWarehouseIds);
            raw.sizeSets = reservation.sizeSets;
            if (!Array.isArray(raw.sizeSets) || raw.sizeSets.length === 0) raw.stockByWarehouse = reservation.stockByWarehouse;
            inventoryAllocations = reservation.allocations.map(({ warehouseId, sets }) => ({ warehouseId, sets }));
            for (const allocation of reservation.allocations) {
              const movementRef = doc(collection(firestore, 'stock_movements'));
              const previousBalance = allocation.balanceAfter + allocation.sets;
              transaction.set(movementRef, {
                productId,
                productName: product.name,
                variantId: line.sizeSet?.id || line.sizeSet?.label || 'standard',
                variantLabel: line.sizeSet?.label || 'Standard size run',
                warehouseId: allocation.warehouseId,
                warehouseName: warehouseSnapshots.find(([id]) => id === allocation.warehouseId)?.[1].data()?.name || '',
                type: 'order_reservation',
                delta: -allocation.sets,
                balanceBefore: previousBalance,
                balanceAfter: allocation.balanceAfter,
                reason: 'retailer_order',
                orderId: orderRef.id,
                adminId: user?.uid || 'retailer',
                createdAt: serverTimestamp(),
              });
            }
          }
          reservedItems.push({ ...orderItems[index], name: product.name, brand: product.brand, category: product.category, mrp: variant?.mrp ?? product.mrp ?? null, inventoryAllocations });
        }

        for (const [productId, product] of workingProducts) {
          const liveProduct = parsedProducts.get(productId);
          if (liveProduct?.inventoryTracked) transaction.update(productRefs.get(productId)!, { sizeSets: product.sizeSets, stockByWarehouse: product.stockByWarehouse, updatedAt: serverTimestamp() });
        }
        if (couponRef && couponSnapshot?.exists()) {
          const coupon = couponSnapshot.data();
          const redemptionsByUser = coupon.redemptionsByUser && typeof coupon.redemptionsByUser === 'object' ? coupon.redemptionsByUser as Record<string, number> : {};
          if (user?.uid) redemptionsByUser[user.uid] = Math.max(0, Number(redemptionsByUser[user.uid]) || 0) + 1;
          transaction.update(couponRef, { usedCount: Math.max(0, Number(coupon.usedCount) || 0) + 1, redemptionsByUser, lastRedeemedAt: serverTimestamp() });
        }
        transaction.set(orderRef, { ...orderData, items: reservedItems });
      });

      setPlacedOrder({
        id: orderRef.id,
        total,
        amountDueNow,
        balanceDueOnDelivery,
        paymentMode,
        utrNumber: cleanUtr,
        deliveryEstimateLabel: deliveryEstimate.label,
      });

      // Clear cart on successful order creation
      clear();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStep(4);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not place order. Please try again or call support.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleUploadReceipt = async () => {
    if (!placedOrder || !db || !storage || receiptBusy) return;
    setError('');
    setReceiptBusy(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['image/*', 'application/pdf'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled) return;
      const asset = picked.assets[0];
      const file = new File(asset.uri);
      const size = asset.size ?? file.size;
      if (size !== null && size > MAX_RECEIPT_SIZE) {
        throw new Error('Please choose a file smaller than 10 MB.');
      }
      const safeName = asset.name.replace(/[^a-zA-Z0-9._-]/g, '-');
      const receiptRef = ref(storage, `payment-receipts/${placedOrder.id}/${Date.now()}-${safeName}`);
      const uploaded = await uploadBytes(receiptRef, await file.bytes(), {
        contentType: asset.mimeType || 'image/jpeg',
      });
      const receiptUrl = await getDownloadURL(uploaded.ref);
      await updateDoc(doc(db, 'orders', placedOrder.id), {
        paymentReceiptUrl: receiptUrl,
        paymentReceiptUploadedAt: serverTimestamp(),
      });
      setPlacedOrder((cur) => (cur ? { ...cur, paymentReceiptUrl: receiptUrl } : cur));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setNotice('Payment receipt uploaded successfully!');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Failed to upload receipt. You can share it on WhatsApp.');
    } finally {
      setReceiptBusy(false);
    }
  };

  const handleShareWhatsApp = async () => {
    if (!placedOrder) return;
    const msg = `FootwearKart Order #${placedOrder.id.slice(-6).toUpperCase()}\nTotal: ${formatPrice(placedOrder.total)}\nAmount Paid via UPI: ${formatPrice(placedOrder.amountDueNow)}\nUTR: ${placedOrder.utrNumber}\nEst. Delivery: ${placedOrder.deliveryEstimateLabel || deliveryEstimate.label}\nSupport Helpline: ${SUPPORT_PHONE}`;
    try {
      await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(msg)}`);
    } catch {
      setNotice(`Your order is placed. WhatsApp couldn't open; you can find the order in My Orders. Support: ${SUPPORT_PHONE}.`);
    }
  };

  if (!cartReady) {
    return <CartScreenSkeleton />;
  }

  return (
    <View style={[styles.screen, { backgroundColor: config?.appearance?.colors?.background || Brand.colors.canvas }]}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.header, { paddingTop: insets.top + 6, backgroundColor: config?.appearance?.colors?.background || Brand.colors.canvas }]}>
          <View style={styles.headerLeft}>
            <Pressable accessibilityRole="button" accessibilityLabel={step > 0 && step < 4 ? 'Back to previous checkout step' : step === 4 ? 'View your orders' : 'Go back to shopping'} onPress={handleCartBack} style={styles.backButton}>
              <ArrowLeft size={19} color="#1D1D1F" />
            </Pressable>
            <View>
              <Text style={styles.title}>
                {step === 0 && 'Your cart'}
                {step === 1 && 'Delivery details'}
                {step === 2 && 'Payment method'}
                {step === 3 && 'Make payment'}
                {step === 4 && 'Order placed'}
              </Text>
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Call support" onPress={handleCallSupport} style={styles.supportButtonTop}>
            <PhoneCall size={17} color="#6E6E73" />
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: 10, paddingBottom: insets.bottom + 112 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Checkout progress */}
          {lines.length > 0 && step < 4 ? (
            <View style={styles.progressBlock}>
              <View style={styles.progressMeta}><Text style={styles.progressLabel}>CHECKOUT</Text><Text style={styles.progressCount}>STEP {step + 1} OF 4</Text></View>
              <View style={styles.progressTrack}><View style={[styles.progressValue, { width: `${((step + 1) / 4) * 100}%` }]} /></View>
              <Text style={styles.progressStage}>{['Cart', 'Delivery', 'Payment method', 'Payment'][step]}</Text>
            </View>
          ) : null}

          {/* Error and Notice banners */}
          {cartSyncError && step < 4 ? <Text style={styles.errorBox}>{cartSyncError}</Text> : !cartSynced && step < 4 ? <Text style={styles.noticeBox}>Syncing your saved cart to your account.</Text> : null}
          {error ? <Text style={styles.errorBox}>{error}</Text> : null}
          {notice ? <Text style={styles.noticeBox}>{notice}</Text> : null}

          {/* STEP 0: Cart Items List & Review */}
          {step === 0 && (
            <>
              {lines.length ? (
                <>
                  {/* Delivery timing pill on cart */}
                  <View style={styles.deliveryBadge}>
                    <Truck size={16} color="#2A6436" />
                    <Text style={styles.deliveryBadgeText}>
                      {calculatedDistance !== null
                        ? deliveryEstimate.label
                        : 'Add a delivery PIN to see expected delivery'}
                    </Text>
                  </View>

                  {/* List of items */}
                  <View style={styles.lineList}>
                    {lines.map((line) => {
                      const image = productImageSource(line.product.images[0] || line.product.image);
                      const pairs = line.quantity * line.pairsPerSet;
                      const baseRate = line.sizeSet?.price ?? line.product.price ?? line.product.netRate ?? 0;
                      const discountPercent = quantityDiscountPercent(config?.offers ?? [], line.product.id, pairs);
                      const lineTotal = pairs * baseRate * (1 - discountPercent / 100);
                      const lineSavings = pairs * baseRate * discountPercent / 100;
                      const productReward = (config?.offers ?? []).find((offer) => offer.kind === 'product_reward' && offer.productId === line.product.id);

                      return (
                        <View key={line.key} style={styles.lineCard}>
                          {/* Pressing product navigates to Product Detail Screen */}
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => router.push({ pathname: '/product/[productId]', params: { productId: line.product.id } })}
                            style={styles.lineTop}
                          >
                            <View style={styles.lineImageWrap}>
                              {image ? (
                                <CatalogProductImage source={image} style={styles.lineImage} />
                              ) : (
                                <View style={styles.imageFallback}>
                                  <Text style={styles.imageFallbackText}>{line.product.brand.slice(0, 1) || 'F'}</Text>
                                </View>
                              )}
                            </View>

                            <View style={styles.lineInfo}>
                              <Text style={styles.lineBrand}>{line.product.brand || line.product.category}</Text>
                              <Text numberOfLines={2} style={styles.lineName}>
                                {line.product.name}
                              </Text>
                              <Text style={styles.lineVariant}>
                                {line.sizeSet?.label || 'Set'} · {line.quantity} {line.quantity === 1 ? 'set' : 'sets'} ({pairs} pairs)
                              </Text>
                              <Text style={styles.unitPrice}>
                                {formatPrice(baseRate)} / pair
                              </Text>
                              {discountPercent > 0 ? <Text style={styles.lineOffer}>Volume offer · {discountPercent}% off · save {formatPrice(lineSavings)}</Text> : null}
                              {productReward ? <Text style={styles.lineOffer}>{productReward.title}</Text> : null}
                            </View>
                          </Pressable>

                          <View style={styles.lineDivider} />

                          <View style={styles.lineBottom}>
                            <View style={styles.stepper}>
                              <Pressable
                                accessibilityRole="button"
                                onPress={() => setQuantity(line.key, line.quantity - 1)}
                                disabled={line.quantity <= Math.ceil((line.sizeSet?.moq ?? line.product.moq) / line.pairsPerSet)}
                                style={[
                                  styles.stepperButton,
                                  line.quantity <= Math.ceil((line.sizeSet?.moq ?? line.product.moq) / line.pairsPerSet) && styles.stepperDisabled,
                                ]}
                              >
                                <Text style={styles.stepperGlyph}>−</Text>
                              </Pressable>
                              <Text style={styles.stepperValue}>
                                {line.quantity} {line.quantity === 1 ? 'set' : 'sets'}
                              </Text>
                              <Pressable
                                accessibilityRole="button"
                                onPress={() => setQuantity(line.key, line.quantity + 1)}
                                style={styles.stepperButton}
                              >
                                <Text style={styles.stepperGlyph}>+</Text>
                              </Pressable>
                            </View>

                            <View style={styles.lineTotalGroup}>
                              <Text style={styles.lineTotal}>{formatPrice(lineTotal)}</Text>
                              <Pressable
                                accessibilityRole="button"
                                onPress={() => remove(line.key)}
                                hitSlop={8}
                                style={styles.removeButton}
                              >
                                <Trash2 size={16} color="#A03226" />
                              </Pressable>
                            </View>
                          </View>
                        </View>
                      );
                    })}
                  </View>

                  <View style={styles.rewardsSection}>
                    <View style={styles.rewardsHeading}>
                      <View style={styles.rewardIcon}><Gift size={17} color={colors.ink} /></View>
                      <View style={styles.rewardsHeadingCopy}><Text style={styles.rewardsTitle}>Retailer rewards</Text><Text style={styles.rewardsSubtitle}>Your order progress and active offers</Text></View>
                    </View>
                    {latestUnlockedCartReward ? <View style={styles.cartRewardRow}>
                      <View style={styles.rewardCopy}><Text style={styles.cartRewardTitle}>{latestUnlockedCartReward.title}</Text><Text style={styles.cartRewardMeta}>{latestUnlockedCartReward.description || 'Unlocked for this order'}</Text></View>
                      <Text style={[styles.rewardStatus, styles.rewardStatusUnlocked]}>UNLOCKED</Text>
                    </View> : null}
                    {nextCartReward && nextCartReward.thresholdAmount && nextCartReward.id !== latestUnlockedCartReward?.id && subtotal < nextCartReward.thresholdAmount ? <View style={styles.cartRewardRow}>
                      <View style={styles.rewardCopy}><Text style={styles.cartRewardTitle}>{nextCartReward.title}</Text><Text style={styles.cartRewardMeta}>{nextCartReward.description || `${formatPrice(nextCartReward.thresholdAmount - subtotal)} away`}</Text></View>
                      <Text style={styles.rewardStatus}>{formatPrice(nextCartReward.thresholdAmount)}</Text>
                    </View> : null}
                    <Pressable accessibilityRole="button" accessibilityLabel="View winter retailer scheme rewards" onPress={() => router.push('/retailer-winter-scheme')} style={({ pressed }) => [styles.schemeBanner, pressed && styles.pressed]}>
                      <View style={styles.schemeIcon}><Gift size={18} color={colors.ink} /></View>
                      <View style={styles.schemeCopy}>
                        <Text style={styles.schemeEyebrow}>FOOTWEARKART WINTER SCHEME</Text>
                        <Text style={styles.schemeTitle}>{unlockedSchemeReward ? `${unlockedSchemeReward.reward} unlocked` : `Unlock ${SCHEME_REWARDS[0].reward}`}</Text>
                        <View style={styles.schemeProgressTrack}><View style={[styles.schemeProgressFill, { width: `${Math.max(3, schemeProgress * 100)}%` }]} /></View>
                        <Text style={styles.schemeHint}>{unlockedSchemeReward ? `${unlockedSchemeReward.amount}+ purchase reward${nextSchemeReward ? ` · Add ${formatPrice(nextSchemeReward.threshold - subtotal)} for ${nextSchemeReward.reward}` : ' · All scheme rewards unlocked'}` : `Add ${formatPrice(SCHEME_REWARDS[0].threshold - subtotal)} to unlock ${SCHEME_REWARDS[0].reward}`}</Text>
                      </View>
                      <ArrowRight size={16} color={colors.ink} />
                    </Pressable>
                    {!cartRewardOffers.length && !volumeSavings ? <Text style={styles.noOfferHint}>More retailer offers will appear here when available.</Text> : null}
                  </View>

                  {/* Coupon Code Card */}
                  <View style={styles.card}>
                    <View style={styles.cardHeader}>
                      <Tag size={16} color={colors.muted} />
                      <Text style={styles.cardTitle}>Promo code</Text>
                    </View>

                    {activeCoupon ? (
                      <View style={styles.appliedCouponRow}>
                        <View style={styles.appliedCouponInfo}>
                          <Text style={styles.appliedCouponCode}>{activeCoupon.code} APPLIED</Text>
                          <Text style={styles.appliedCouponDesc}>{activeCoupon.description} · -{formatPrice(activeCoupon.discountAmount)}</Text>
                        </View>
                        <Pressable onPress={handleRemoveCoupon} style={styles.removeCouponBtn}>
                          <Text style={styles.removeCouponText}>Remove</Text>
                        </Pressable>
                      </View>
                    ) : (
                      <>
                        <View style={styles.couponInputRow}>
                          <TextInput
                            value={couponInput}
                            onChangeText={setCouponInput}
                            placeholder="Enter coupon code"
                            placeholderTextColor="#99958C"
                            autoCapitalize="characters"
                            style={styles.couponInput}
                          />
                          <Pressable onPress={handleApplyCoupon} style={styles.applyCouponBtn}>
                            <Text style={styles.applyCouponBtnText}>Apply</Text>
                          </Pressable>
                        </View>
                        {couponError ? <Text style={styles.couponErrorText}>{couponError}</Text> : null}
                      </>
                    )}
                  </View>

                  {/* Price Summary */}
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Order Summary</Text>
                    <SummaryRow label={`Items subtotal (${pairCount} pairs)`} amount={formatPrice(subtotal + volumeSavings)} />
                    {volumeSavings > 0 ? <SummaryRow label="Quantity offer savings" amount={`−${formatPrice(volumeSavings)}`} highlight /> : null}
                    {activeCoupon ? (
                      <SummaryRow label={`Coupon Discount (${activeCoupon.code})`} amount={`-${formatPrice(activeCoupon.discountAmount)}`} highlight />
                    ) : null}
                    <SummaryRow
                      label="Delivery Charges"
                      amount={shippingCharge > 0 ? formatPrice(shippingCharge) : 'FREE'}
                    />
                    <View style={styles.divider} />
                    <SummaryRow label="Total Order Value" amount={formatPrice(total)} strong />
                    {minimumCartValue > 0 ? <View style={[styles.minimumOrderNote, meetsMinimumCartValue ? styles.minimumOrderMet : styles.minimumOrderNeeded]}>
                      <View style={styles.minimumOrderCopy}>
                        <Text style={styles.minimumOrderTitle}>{meetsMinimumCartValue ? 'Minimum order reached' : `Add ${formatPrice(cartMinimumRemaining)} to continue`}</Text>
                        <Text style={styles.minimumOrderCaption}>Minimum cart value · {formatPrice(minimumCartValue)}</Text>
                      </View>
                      {meetsMinimumCartValue ? <CheckCircle2 size={18} color="#247346" /> : <ShoppingBag size={18} color="#9A5D0B" />}
                    </View> : null}

                  </View>

                  {/* Support Contact helper */}
                  <Pressable accessibilityRole="button" onPress={handleCallSupport} style={styles.supportHelpBox}>
                    <PhoneCall size={18} color={colors.muted} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.supportHelpTitle}>Need help with wholesale order?</Text>
                      <Text style={styles.supportHelpSub}>Call Support FootwearKart: {SUPPORT_PHONE}</Text>
                    </View>
                  </Pressable>
                </>
              ) : (
                <View style={styles.emptyCart}>
                  <View style={styles.emptyCartIconWrap}>
                    <ShoppingBag size={30} color={colors.muted} />
                  </View>
                  <Text style={styles.emptyTitle}>Your Wholesale Cart is Empty</Text>
                  <Text style={styles.emptyBody}>
                    Browse through top footwear brands from Siwan at wholesale rates and add styles to your cart.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.navigate('/explore')}
                    style={styles.primaryButton}
                  >
                    <Text style={styles.primaryButtonText}>Browse Wholesale Styles</Text>
                    <ArrowRight size={18} color="#FFFFFF" />
                  </Pressable>
                </View>
              )}
            </>
          )}

          {/* STEP 1: Delivery Address & Payment Method Selection */}
          {step === 1 && (
            <>
              {/* Delivery Address Card */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <MapPin size={17} color={colors.muted} />
                  <Text style={styles.cardTitle}>Delivery Address</Text>
                </View>

                {savedAddresses.length > 0 && !addingAddress ? <>
                  <Text style={styles.cardSubtitle}>Choose a saved address for this order.</Text>
                  {savedAddresses.map((address, index) => {
                    const selected = selectedAddressId === address.id;
                    return <View key={address.id} style={[styles.savedAddressCard, selected && styles.savedAddressCardSelected]}>
                      <View style={styles.savedAddressTop}>
                        <View style={styles.savedAddressLabelWrap}><MapPin size={15} color={colors.muted} /><Text style={styles.savedAddressLabel}>{address.label || `Address ${index + 1}`}</Text></View>
                        {selected ? <CheckCircle2 size={18} color="#247346" /> : null}
                      </View>
                      <Text style={styles.savedAddressName}>{address.name || 'Delivery address'} · {address.phone || deliveryPhone}</Text>
                      <Text style={styles.savedAddressText}>{[address.address, address.landmark, address.city, address.state].filter(Boolean).join(', ')}</Text>
                      <Pressable accessibilityRole="button" onPress={() => handleSelectSavedAddress(address)} style={[styles.deliverAddressButton, selected && styles.deliverAddressButtonSelected]}>
                        <Text style={[styles.deliverAddressButtonText, selected && styles.deliverAddressButtonTextSelected]}>{selected ? 'Delivering to this address' : 'Deliver to this address'}</Text>
                        {selected ? <Check size={15} color="#FFFFFF" /> : <ArrowRight size={15} color={colors.muted} />}
                      </Pressable>
                    </View>;
                  })}
                  <Pressable accessibilityRole="button" onPress={() => { setAddingAddress(true); setSelectedAddressId(''); setDeliveryName(''); setDeliveryPhone(user?.phoneNumber?.replace('+91', '') || ''); setDeliveryAddress(''); setDeliveryLandmark(''); setDeliveryCity(''); setCoordinates(null); }} style={styles.addAddressButton}>
                    <Text style={styles.addAddressButtonText}>+ Add another address</Text>
                  </Pressable>
                </> : <>
                {savedAddresses.length > 0 ? <Text style={styles.cardSubtitle}>New address · saved as Address {savedAddresses.length + 1} for next time.</Text> : null}

                {/* Auto detect location */}
                <Pressable
                  accessibilityRole="button"
                  onPress={handleDetectLocation}
                  disabled={locationBusy}
                  style={styles.detectLocationBtn}
                >
                  {locationBusy ? (
                    <ActivityIndicator size="small" color={colors.ink} />
                  ) : (
                    <MapPin size={16} color={colors.muted} />
                  )}
                  <Text style={styles.detectLocationText}>
                    {locationBusy ? 'Detecting your location...' : 'Automatically Detect Location (GPS)'}
                  </Text>
                </Pressable>

                <Text style={styles.fieldLabel}>Recipient / Store Owner Name *</Text>
                <TextInput
                  value={deliveryName}
                  onChangeText={setDeliveryName}
                  placeholder="e.g. Ramesh Kumar / Janata Footwear"
                  placeholderTextColor="#99958C"
                  style={styles.input}
                />

                <Text style={styles.fieldLabel}>Delivery Phone Number (10 digits) *</Text>
                <TextInput
                  value={deliveryPhone}
                  onChangeText={setDeliveryPhone}
                  placeholder="10-digit mobile number"
                  placeholderTextColor="#99958C"
                  keyboardType="phone-pad"
                  style={styles.input}
                />

                <Text style={styles.fieldLabel}>Full Address (Shop No., Market, Street) *</Text>
                <TextInput
                  value={deliveryAddress}
                  onChangeText={setDeliveryAddress}
                  placeholder="e.g. Shop #12, Main Market"
                  placeholderTextColor="#99958C"
                  multiline
                  style={[styles.input, { minHeight: 64 }]}
                />

                <Text style={styles.fieldLabel}>City / PIN Code *</Text>
                <TextInput
                  value={deliveryCity}
                  onChangeText={(value) => {
                    setDeliveryCity(value);
                    setCoordinates(null);
                  }}
                  placeholder="e.g. Gopalganj, 841428"
                  placeholderTextColor="#99958C"
                  style={styles.input}
                />

                <Text style={styles.fieldLabel}>Nearby Landmark (Optional)</Text>
                <TextInput
                  value={deliveryLandmark}
                  onChangeText={setDeliveryLandmark}
                  placeholder="Near Railway Station, Bus Stand, etc."
                  placeholderTextColor="#99958C"
                  style={styles.input}
                />
                {savedAddresses.length > 0 ? <Pressable accessibilityRole="button" onPress={() => { setAddingAddress(false); const first = savedAddresses[0]; if (first) handleSelectSavedAddress(first); }} style={styles.addAddressButton}><Text style={styles.addAddressButtonText}>Choose a saved address</Text></Pressable> : null}
                </>}

                {/* Delivery timing display */}
                <View style={styles.deliveryTimingCard}>
                  <Clock size={16} color="#2A6436" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.deliveryTimingTitle}>
                      {calculatedDistance !== null ? deliveryEstimate.label : 'Enter a valid PIN to see expected delivery'}
                    </Text>
                    <Text style={styles.deliveryTimingSub}>
                      {calculatedDistance !== null
                        ? 'Estimated for your delivery address.'
                        : 'Add your delivery PIN to see the expected delivery window.'}
                    </Text>
                  </View>
                </View>
              </View>

            </>
          )}

          {/* STEP 2: Select payment method */}
          {step === 2 && (
            <>
              <View style={styles.card}>
                <View style={styles.cardHeader}><CreditCard size={17} color={colors.muted} /><Text style={styles.cardTitle}>Choose how you want to pay</Text></View>
                <Text style={styles.cardSubtitle}>Select a payment method to see the amount due before opening your UPI app.</Text>
                <Pressable accessibilityRole="radio" accessibilityState={{ selected: paymentMode === 'cod' }} onPress={() => handlePaymentModeChange('cod')} style={[styles.paymentMethodCard, paymentMode === 'cod' && styles.paymentMethodCardSelected]}>
                  <View style={[styles.radioCircle, paymentMode === 'cod' && styles.radioCircleActive]}>{paymentMode === 'cod' ? <View style={styles.radioDot} /> : null}</View>
                  <View style={{ flex: 1 }}><Text style={styles.paymentMethodTitle}>Cash on Delivery</Text><Text style={styles.paymentMethodDesc}>Pay a 10% advance ({formatPrice(Math.round(total * 0.1))}) by UPI. Pay the remaining {formatPrice(total - Math.round(total * 0.1))} in cash on delivery.</Text></View>
                </Pressable>
                <Pressable accessibilityRole="radio" accessibilityState={{ selected: paymentMode === 'upi' }} onPress={() => handlePaymentModeChange('upi')} style={[styles.paymentMethodCard, paymentMode === 'upi' && styles.paymentMethodCardSelected]}>
                  <View style={[styles.radioCircle, paymentMode === 'upi' && styles.radioCircleActive]}>{paymentMode === 'upi' ? <View style={styles.radioDot} /> : null}</View>
                  <View style={{ flex: 1 }}><Text style={styles.paymentMethodTitle}>Pay in full by UPI</Text><Text style={styles.paymentMethodDesc}>Pay the full order amount of {formatPrice(total)} now.</Text></View>
                </Pressable>
              </View>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Payment summary</Text>
                <SummaryRow label="Total order value" amount={formatPrice(total)} />
                <SummaryRow label={paymentMode === 'cod' ? 'Advance due now · UPI' : 'Pay now · UPI'} amount={formatPrice(amountDueNow)} strong highlight />
                {paymentMode === 'cod' ? <SummaryRow label="Balance on delivery · Cash" amount={formatPrice(balanceDueOnDelivery)} /> : null}
              </View>
            </>
          )}

          {/* STEP 3: UPI Deeplink Payment & Transaction UTR Verification */}
          {step === 3 && (
            <>
              {/* UPI Deeplink Action Card */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <CreditCard size={17} color={colors.muted} />
                  <Text style={styles.cardTitle}>Pay with UPI App</Text>
                </View>

                <Text style={styles.cardSubtitle}>Use the fixed button at the bottom to open your UPI app. Once you return, you can enter the transaction reference.</Text>

                {/* UPI Details card with Copy Button */}
                {upiPaymentInitiated ? <View style={styles.upiDetailsBox}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.upiDetailLabel}>OR PAY MANUALLY TO UPI ID:</Text>
                    <Text style={styles.upiIdText}>{UPI_ID}</Text>
                    <Text style={styles.upiBankText}>Bank: {UPI_BANK} · FootwearKart</Text>
                  </View>
                  <Pressable accessibilityRole="button" onPress={handleCopyUpi} style={styles.copyBtn}>
                    {copiedUpi ? <Check size={16} color="#1F7A4D" /> : <Copy size={16} color={colors.muted} />}
                    <Text style={[styles.copyBtnText, copiedUpi && { color: '#2A6436' }]}>
                      {copiedUpi ? 'Copied!' : 'Copy'}
                    </Text>
                  </Pressable>
                </View> : <View style={styles.paymentGateNote}><CreditCard size={17} color={Brand.colors.primary} /><Text style={styles.paymentGateText}>UTR entry unlocks after you tap “Pay via UPI” below.</Text></View>}
              </View>

              {/* UTR Number Input Card */}
              {upiPaymentInitiated ? <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <CheckCircle2 size={17} color={colors.ink} />
                  <Text style={styles.cardTitle}>Enter Transaction UTR Number</Text>
                </View>
                <Text style={styles.cardSubtitle}>
                  After paying in your UPI app, find the 12-digit UTR / Reference ID in payment details and paste it below to verify and place your order.
                </Text>

                <Text style={styles.fieldLabel}>UPI Transaction UTR / Ref No. *</Text>
                <TextInput
                  value={utrNumber}
                  onChangeText={setUtrNumber}
                  placeholder="e.g. 428192004812"
                  placeholderTextColor="#99958C"
                  keyboardType="numeric"
                  style={styles.utrInput}
                />

              </View> : null}

              {/* Call Support Helpline Button */}
              <Pressable accessibilityRole="button" onPress={handleCallSupport} style={styles.supportHelpBox}>
                <PhoneCall size={18} color={colors.ink} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.supportHelpTitle}>Payment question or assistance?</Text>
                  <Text style={styles.supportHelpSub}>Call FootwearKart Support: {SUPPORT_PHONE}</Text>
                </View>
                <View style={styles.callPill}>
                  <Text style={styles.callPillText}>CALL</Text>
                </View>
              </Pressable>
            </>
          )}

          {/* STEP 4: Order Placed Confirmation Screen */}
          {step === 4 && placedOrder && (
            <View style={styles.confirmationCard}>
              <View style={styles.confirmMark}>
                <Check size={36} color="#FFFFFF" strokeWidth={3} />
              </View>
              <Text style={styles.confirmTitle}>Order Placed Successfully!</Text>
              <Text style={styles.confirmOrderId}>ORDER ID #{placedOrder.id.slice(-8).toUpperCase()}</Text>

              <View style={styles.confirmDetailsBox}>
                <View style={styles.confirmRow}>
                  <Text style={styles.confirmRowLabel}>Total Amount:</Text>
                  <Text style={styles.confirmRowVal}>{formatPrice(placedOrder.total)}</Text>
                </View>
                <View style={styles.confirmRow}>
                  <Text style={styles.confirmRowLabel}>
                    {placedOrder.paymentMode === 'cod' ? 'Advance Paid (UPI):' : 'Amount Paid (UPI):'}
                  </Text>
                  <Text style={[styles.confirmRowVal, { color: '#2A6436' }]}>
                    {formatPrice(placedOrder.amountDueNow)}
                  </Text>
                </View>
                {placedOrder.paymentMode === 'cod' && (
                  <View style={styles.confirmRow}>
                    <Text style={styles.confirmRowLabel}>Balance on Delivery:</Text>
                    <Text style={styles.confirmRowVal}>{formatPrice(placedOrder.balanceDueOnDelivery)}</Text>
                  </View>
                )}
                <View style={styles.confirmRow}>
                  <Text style={styles.confirmRowLabel}>Transaction UTR:</Text>
                  <Text style={styles.confirmRowVal}>{placedOrder.utrNumber}</Text>
                </View>
                <View style={styles.confirmRow}>
                  <Text style={styles.confirmRowLabel}>Estimated Delivery:</Text>
                  <Text style={[styles.confirmRowVal, { color: '#101B5A' }]}>
                    {placedOrder.deliveryEstimateLabel || deliveryEstimate.label}
                  </Text>
                </View>
              </View>

              {/* Upload screenshot receipt if user wants */}
              <Pressable
                accessibilityRole="button"
                onPress={handleUploadReceipt}
                disabled={receiptBusy}
                style={styles.receiptButton}
              >
                {receiptBusy ? (
                  <ActivityIndicator color={colors.ink} />
                ) : (
                  <Upload size={16} color={colors.ink} />
                )}
                <Text style={styles.receiptButtonText}>
                  {placedOrder.paymentReceiptUrl ? 'Receipt Uploaded ✓' : 'Upload Payment Screenshot (Optional)'}
                </Text>
              </Pressable>

              {/* WhatsApp Share */}
              <Pressable accessibilityRole="button" onPress={handleShareWhatsApp} style={styles.whatsappButton}>
                <Text style={styles.whatsappButtonText}>Share Order on WhatsApp</Text>
              </Pressable>

              {/* Call Support Button */}
              <Pressable accessibilityRole="button" onPress={handleCallSupport} style={styles.supportButtonConfirm}>
                <PhoneCall size={16} color={colors.ink} />
                <Text style={styles.supportButtonConfirmText}>Call Support FootwearKart: {SUPPORT_PHONE}</Text>
              </Pressable>

              {/* View Account */}
              <Pressable
                accessibilityRole="button"
                onPress={() => router.navigate('/profile')}
                style={styles.profileLinkButton}
              >
                <Text style={styles.profileLinkButtonText}>View My Account & Orders</Text>
              </Pressable>
            </View>
          )}
        </ScrollView>
        {step < 4 && lines.length > 0 ? <View style={[styles.checkoutDock, { paddingBottom: Math.max(insets.bottom, 10) + 8 }]}>
          <View style={styles.checkoutDockInner}>
            <View style={styles.dockAmount}>
              <Text style={styles.dockCaption}>{step === 3 ? paymentMode === 'cod' ? 'ADVANCE DUE NOW' : 'PAY NOW' : step === 0 ? 'CART TOTAL' : 'ORDER TOTAL'}</Text>
              <Text style={styles.dockPrice}>{formatPrice(step === 3 ? amountDueNow : total)}</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: step === 0 ? !cartSynced || !meetsMinimumCartValue : step === 2 ? !cartSynced : step === 3 ? checkoutBusy || !cartSynced || (upiPaymentInitiated && !utrNumber.trim()) : false, busy: checkoutBusy }}
              onPress={() => step === 0 ? handleGoToDeliveryStep() : step === 1 ? handleGoToPaymentStep() : step === 2 ? handleContinueToPayment() : upiPaymentInitiated ? handleVerifyAndPlaceOrder() : handleOpenUpiApp()}
              disabled={step === 0 ? !cartSynced || !meetsMinimumCartValue : step === 2 ? !cartSynced : step === 3 ? checkoutBusy || !cartSynced || (upiPaymentInitiated && !utrNumber.trim()) : false}
              style={({ pressed }) => [styles.dockButton, (step === 0 && (!cartSynced || !meetsMinimumCartValue) || step === 2 && !cartSynced || step === 3 && (checkoutBusy || !cartSynced || (upiPaymentInitiated && !utrNumber.trim()))) && styles.disabled, pressed && styles.pressed]}
            >
              {checkoutBusy ? <ActivityIndicator color="#FFFFFF" /> : <><Text style={styles.dockButtonText}>{step === 0 ? 'Continue to delivery' : step === 1 ? 'Continue to payment method' : step === 2 ? 'Continue to payment' : upiPaymentInitiated ? 'Verify & place order' : `Pay ${formatPrice(amountDueNow)} via UPI`}</Text><ArrowRight size={17} color="#FFFFFF" /></>}
            </Pressable>
          </View>
          {step === 0 && !meetsMinimumCartValue ? <Text style={styles.dockHint}>Add {formatPrice(cartMinimumRemaining)} to meet the minimum order</Text> : step === 3 ? <Text style={styles.dockHint}>{!upiPaymentInitiated ? 'Tap Pay via UPI to start payment; then enter your UTR.' : paymentMode === 'cod' ? `Balance due on delivery ${formatPrice(balanceDueOnDelivery)}` : 'Your full order amount is due via UPI'}</Text> : null}
        </View> : null}
      </KeyboardAvoidingView>
    </View>
  );
}

function addressesForProfile(profile: RetailerProfile | null): SavedDeliveryAddress[] {
  if (!profile) return [];
  const addresses = Array.isArray(profile.addresses)
    ? profile.addresses.filter((item) => item && typeof item.address === 'string' && item.address.trim()).map((item, index) => ({
      ...item,
      id: typeof item.id === 'string' && item.id ? item.id : `saved-address-${index + 1}`,
      label: item.label || `Address ${index + 1}`,
    }))
    : [];
  if (addresses.length) return addresses;
  if (typeof profile.address === 'string' && profile.address.trim()) {
    return [{
      id: 'legacy-address-1',
      label: 'Address 1',
      name: profile.name || profile.businessName,
      phone: profile.phone,
      address: profile.address,
      landmark: profile.landmark,
      city: [profile.location, profile.postalCode].filter(Boolean).join(', '),
      postalCode: profile.postalCode,
      state: profile.state,
      latitude: profile.latitude,
      longitude: profile.longitude,
    }];
  }
  return [];
}

function SummaryRow({
  label,
  amount,
  strong = false,
  highlight = false,
}: {
  label: string;
  amount: string;
  strong?: boolean;
  highlight?: boolean;
}) {
  return (
    <View style={styles.summaryRow}>
      <Text style={[styles.summaryLabel, strong && styles.summaryStrong, highlight && styles.highlightText]}>
        {label}
      </Text>
      <Text style={[styles.summaryAmount, strong && styles.summaryStrong, highlight && styles.highlightText]}>
        {amount}
      </Text>
    </View>
  );
}

const colors = {
  ink: '#1D1D1F',
  muted: '#6E6E73',
  line: '#E5E5EA',
  cardBg: '#FFFFFF',
  canvas: '#F5F5F7',
  green: '#248A3D',
  gold: '#6E6E73',
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 16, paddingHorizontal: 20 },
  header: { minHeight: 62, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingBottom: 8 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.ink, fontSize: 24, fontWeight: '600', letterSpacing: -0.55 },
  supportButtonTop: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: '#FFFFFF' },
  progressBlock: { gap: 8, paddingTop: 3, paddingBottom: 2 },
  progressMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  progressLabel: { color: colors.muted, fontSize: 9, fontWeight: '600', letterSpacing: 1 },
  progressCount: { color: colors.muted, fontSize: 10, fontWeight: '500', fontVariant: ['tabular-nums'] },
  progressTrack: { height: 2, overflow: 'hidden', borderRadius: 1, backgroundColor: '#E1E1E5' },
  progressValue: { height: '100%', borderRadius: 1, backgroundColor: colors.ink },
  progressStage: { color: colors.ink, fontSize: 13, fontWeight: '500' },
  deliveryBadge: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 2, paddingVertical: 3, backgroundColor: 'transparent' },
  deliveryBadgeText: { color: colors.muted, fontSize: 12, fontWeight: '500' },
  lineList: { gap: 10 },
  lineCard: { padding: 14, borderRadius: 18, backgroundColor: '#FFFFFF' },
  lineTop: { flexDirection: 'row', gap: 12 },
  lineImageWrap: { width: 82, height: 82, borderRadius: 13, backgroundColor: '#F5F5F7', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  lineImage: { width: '100%', height: '100%' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  imageFallbackText: { color: '#99958C', fontSize: 24, fontWeight: '800' },
  lineInfo: { flex: 1, justifyContent: 'center' },
  lineBrand: { color: colors.muted, fontSize: 10, fontWeight: '500' },
  lineName: { color: colors.ink, fontSize: 14, fontWeight: '600', marginTop: 2 },
  lineVariant: { color: colors.muted, fontSize: 11, marginTop: 4 },
  unitPrice: { color: colors.ink, fontSize: 12, fontWeight: '600', marginTop: 3 },
  lineOffer: { color: '#21734B', fontSize: 10, fontWeight: '700', marginTop: 3 },
  lineDivider: { height: 1, backgroundColor: '#F0F0F2', marginVertical: 10 },
  lineBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 4, backgroundColor: '#F5F5F7' },
  stepperButton: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  stepperDisabled: { opacity: 0.35 },
  stepperGlyph: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  stepperValue: { color: colors.ink, fontSize: 11, fontWeight: '600', minWidth: 40, textAlign: 'center' },
  lineTotalGroup: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lineTotal: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  removeButton: { padding: 6 },
  card: { padding: 18, borderRadius: 18, backgroundColor: '#FFFFFF', gap: 13 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: colors.ink, fontSize: 16, fontWeight: '600', letterSpacing: -0.15 },
  cardSubtitle: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  couponInputRow: { flexDirection: 'row', gap: 10 },
  couponInput: { flex: 1, minHeight: 46, borderRadius: 12, paddingHorizontal: 14, fontSize: 13, color: colors.ink, backgroundColor: '#F5F5F7' },
  applyCouponBtn: { minWidth: 82, borderRadius: 12, backgroundColor: '#F5F5F7', alignItems: 'center', justifyContent: 'center' },
  applyCouponBtnText: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  couponErrorText: { color: '#B9281C', fontSize: 11, fontWeight: '600' },
  appliedCouponRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 13, borderRadius: 12, backgroundColor: '#F5F5F7' },
  appliedCouponInfo: { flex: 1 },
  appliedCouponCode: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  appliedCouponDesc: { color: colors.muted, fontSize: 11, marginTop: 2 },
  removeCouponBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  removeCouponText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  detectLocationBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, padding: 11, borderRadius: 12, backgroundColor: '#F5F5F7' },
  detectLocationText: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  fieldLabel: { color: colors.ink, fontSize: 11, fontWeight: '600', marginTop: 4 },
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: 14, fontSize: 14, color: colors.ink, backgroundColor: '#F5F5F7' },
  deliveryTimingCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 12, backgroundColor: '#F5F5F7', marginTop: 6 },
  deliveryTimingTitle: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  deliveryTimingSub: { color: colors.muted, fontSize: 12, marginTop: 3 },
  savedAddressCard: { gap: 8, padding: 14, borderRadius: 14, backgroundColor: '#F5F5F7', borderWidth: 1, borderColor: 'transparent' },
  savedAddressCardSelected: { borderColor: '#C7C7CC', backgroundColor: '#FFFFFF' },
  savedAddressTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  savedAddressLabelWrap: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  savedAddressLabel: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  savedAddressName: { color: colors.ink, fontSize: 12, fontWeight: '500' },
  savedAddressText: { color: colors.muted, fontSize: 12, lineHeight: 18 },
  deliverAddressButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, paddingHorizontal: 12, borderRadius: 11, backgroundColor: '#FFFFFF' },
  deliverAddressButtonSelected: { backgroundColor: '#1D1D1F' },
  deliverAddressButtonText: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  deliverAddressButtonTextSelected: { color: '#FFFFFF' },
  addAddressButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#F5F5F7' },
  addAddressButtonText: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  paymentMethodCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 13, padding: 15, borderRadius: 14, backgroundColor: '#F5F5F7', borderWidth: 1, borderColor: 'transparent' },
  paymentMethodCardSelected: { backgroundColor: '#FFFFFF', borderColor: '#C7C7CC' },
  radioCircle: { width: 19, height: 19, borderRadius: 10, borderWidth: 1.4, borderColor: '#A1A1A6', alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  radioCircleActive: { borderColor: colors.ink },
  radioDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.ink },
  paymentMethodTitle: { color: colors.ink, fontSize: 14, fontWeight: '600' },
  paymentMethodDesc: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  upiAmountCard: { padding: 22, borderRadius: 18, backgroundColor: '#1D1D1F', alignItems: 'center', justifyContent: 'center' },
  upiAmountLabel: { color: '#C7D8FF', fontSize: 11, fontWeight: '600', letterSpacing: 0.3 },
  upiAmountValue: { color: '#FFFFFF', fontSize: 36, fontWeight: '900', marginTop: 4 },
  upiAmountSub: { color: 'rgba(255,255,255,0.78)', fontSize: 12, marginTop: 4, textAlign: 'center' },
  payUpiButton: { minHeight: 52, borderRadius: 15, backgroundColor: '#1D1D1F', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  payUpiButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  helperText: { color: '#7E7A71', fontSize: 11, textAlign: 'center' },
  upiDetailsBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: 16, borderRadius: 20, backgroundColor: colors.canvas },
  paymentGateNote: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 14, backgroundColor: Brand.colors.tint },
  paymentGateText: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: '600', lineHeight: 18 },
  upiDetailLabel: { color: colors.muted, fontSize: 10, fontWeight: '600', letterSpacing: 0.2 },
  upiIdText: { color: colors.ink, fontSize: 14, fontWeight: '800', marginTop: 2 },
  upiBankText: { color: '#6E6B63', fontSize: 11, marginTop: 1 },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: '#FFFFFF' },
  copyBtnText: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  utrInput: { minHeight: 54, borderRadius: 16, paddingHorizontal: 16, fontSize: 15, fontWeight: '700', color: colors.ink, backgroundColor: colors.canvas },
  supportHelpBox: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 14, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line },
  supportHelpTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  supportHelpSub: { color: '#6E6B63', fontSize: 11, marginTop: 2 },
  callPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: Brand.colors.primary },
  callPillText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { color: '#6E6B63', fontSize: 13 },
  summaryAmount: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  summaryStrong: { fontSize: 16, fontWeight: '900', color: colors.ink },
  highlightText: { color: '#2A6436', fontWeight: '800' },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: 6 },
  primaryButton: { minHeight: 52, borderRadius: 15, backgroundColor: '#1D1D1F', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 5 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  minimumOrderNote: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, borderWidth: 1 },
  minimumOrderMet: { backgroundColor: '#F5F5F7', borderColor: '#E5E5EA' },
  minimumOrderNeeded: { backgroundColor: '#F5F5F7', borderColor: '#E5E5EA' },
  minimumOrderCopy: { flex: 1, gap: 3 },
  minimumOrderTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  minimumOrderCaption: { color: '#6E6B63', fontSize: 10 },
  rewardsSection: { gap: 12, padding: 14, borderRadius: 16, backgroundColor: '#FFFFFF' },
  rewardsHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rewardIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#F5F5F7' },
  rewardsHeadingCopy: { flex: 1, gap: 2 },
  rewardsTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  rewardsSubtitle: { color: colors.muted, fontSize: 10 },
  cartRewardRow: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
  rewardCopy: { flex: 1, gap: 3 },
  cartRewardTitle: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  cartRewardMeta: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  rewardStatus: { color: Brand.colors.primary, fontSize: 10, fontWeight: '800' },
  rewardStatusUnlocked: { color: '#21734B' },
  schemeBanner: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13, borderRadius: 14, backgroundColor: '#F5F5F7', borderWidth: 1, borderColor: '#E5E5EA' },
  schemeIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#FFFFFF' },
  schemeCopy: { flex: 1, gap: 4 },
  schemeEyebrow: { color: colors.muted, fontSize: 8, fontWeight: '600', letterSpacing: 0.8 },
  schemeTitle: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  schemeProgressTrack: { height: 3, marginTop: 3, overflow: 'hidden', borderRadius: 3, backgroundColor: '#D2D2D7' },
  schemeProgressFill: { height: '100%', borderRadius: 3, backgroundColor: colors.ink },
  schemeHint: { color: colors.muted, fontSize: 9, lineHeight: 13 },
  noOfferHint: { color: colors.muted, fontSize: 10 },
  checkoutDock: { paddingHorizontal: 16, paddingTop: 10, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: colors.line },
  checkoutDockInner: { width: '100%', maxWidth: 688, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 13 },
  dockAmount: { minWidth: 96, gap: 2 },
  dockCaption: { color: colors.muted, fontSize: 9, fontWeight: '800', letterSpacing: 0.5 },
  dockPrice: { color: colors.ink, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  dockButton: { minHeight: 50, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#1D1D1F' },
  dockButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  dockHint: { marginTop: 5, color: colors.muted, fontSize: 10, textAlign: 'center' },
  confirmationCard: { padding: 26, borderRadius: 28, backgroundColor: '#FFFFFF', alignItems: 'center', gap: 16 },
  confirmMark: { width: 68, height: 68, borderRadius: 34, backgroundColor: '#2A6436', alignItems: 'center', justifyContent: 'center' },
  confirmTitle: { color: colors.ink, fontSize: 24, fontWeight: '900', textAlign: 'center' },
  confirmOrderId: { color: colors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 1.4 },
  confirmDetailsBox: { width: '100%', padding: 18, borderRadius: 22, backgroundColor: colors.canvas, gap: 12 },
  confirmRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  confirmRowLabel: { color: '#6E6B63', fontSize: 13 },
  confirmRowVal: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  receiptButton: { width: '100%', minHeight: 52, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: Brand.colors.tint },
  receiptButtonText: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  whatsappButton: { width: '100%', minHeight: 52, borderRadius: 999, backgroundColor: '#128C7E', alignItems: 'center', justifyContent: 'center' },
  whatsappButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  supportButtonConfirm: { width: '100%', minHeight: 48, borderRadius: 999, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  supportButtonConfirmText: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  profileLinkButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center' },
  profileLinkButtonText: { color: colors.muted, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
  emptyCart: { padding: 36, alignItems: 'center', justifyContent: 'center', gap: 12 },
  emptyCartIconWrap: { width: 72, height: 72, borderRadius: 36, backgroundColor: Brand.colors.tint, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: colors.ink, fontSize: 20, fontWeight: '800' },
  emptyBody: { color: '#6E6B63', fontSize: 13, textAlign: 'center', lineHeight: 19 },
  errorBox: { padding: 12, borderRadius: 12, backgroundColor: '#FDEDE8', color: '#B9281C', fontSize: 12, fontWeight: '600', borderWidth: 1, borderColor: '#F5C9C0' },
  noticeBox: { padding: 12, borderRadius: 12, backgroundColor: '#EDF6EF', color: '#2A6436', fontSize: 12, fontWeight: '600', borderWidth: 1, borderColor: '#CCE8D1' },
  pressed: { opacity: 0.88, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.5 },
});
