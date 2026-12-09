import { useEffect, useMemo, useRef, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import {
  ActivityIndicator,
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

type RetailerProfile = { name?: string; businessName?: string; location?: string; state?: string; postalCode?: string; address?: string; phone?: string; landmark?: string; latitude?: number | null; longitude?: number | null };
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

  // Multi-step state: 0 = Cart Items & Coupon, 1 = Delivery & Payment Method, 2 = UPI Pay & UTR Verification, 3 = Confirmation
  const [step, setStep] = useState<0 | 1 | 2 | 3>(0);

  // User auth & profile
  const [user, setUser] = useState<User | null>(auth?.currentUser ?? null);
  const previousAuthUserId = useRef<string | null>(auth?.currentUser?.uid ?? null);
  const { storeLocation, updateLocation } = useStoreLocation(user?.uid);
  const [profile, setProfile] = useState<RetailerProfile | null>(null);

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
        setProfile(null);
        setDeliveryName('');
        setDeliveryPhone('');
        setDeliveryAddress('');
        setDeliveryLandmark('');
        setDeliveryCity('');
        setCoordinates(null);
        setAppliedCoupon(null);
        setStep(0);
        setPlacedOrder(null);
      }
      setUser(retailer);
      if (retailer?.phoneNumber) {
        setDeliveryPhone((cur) => cur || retailer.phoneNumber?.replace('+91', '') || '');
      }
    });
  }, []);

  // Profile listener
  useEffect(() => {
    if (!user || !db) return;
    return onSnapshot(doc(db, 'users', user.uid), (snapshot) => {
      if (snapshot.exists()) {
        const nextProfile = snapshot.data() as RetailerProfile;
        setProfile(nextProfile);
        setDeliveryName((cur) => cur || nextProfile.name || nextProfile.businessName || '');
        setDeliveryPhone((cur) => cur || nextProfile.phone?.replace('+91', '') || user.phoneNumber?.replace('+91', '') || '');
        setDeliveryAddress((cur) => cur || nextProfile.address || '');
        setDeliveryCity([nextProfile.location, nextProfile.state, nextProfile.postalCode].filter(Boolean).join(', ') || nextProfile.location || '');
        setDeliveryLandmark((cur) => cur || nextProfile.landmark || '');
        if (typeof nextProfile.latitude === 'number' && typeof nextProfile.longitude === 'number') {
          setCoordinates({ latitude: nextProfile.latitude, longitude: nextProfile.longitude });
        }
      }
    });
  }, [user]);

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
  const distanceLimitKm = config?.distanceLimitKm ?? 10;
  const deliveryFee = config?.deliveryFee ?? 85;
  const shippingCharge = deliveryDistanceKm > distanceLimitKm && subtotal < freeDeliveryThreshold ? deliveryFee : 0;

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

  const handleOpenUpiApp = async () => {
    setError('');
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    try {
      // Don't preflight with canOpenURL: Android package visibility can report
      // false for installed UPI apps unless each app scheme is declared.
      await Linking.openURL(upiDeeplinkUrl);
    } catch {
      setError(`UPI app couldn't open. Pay ${formatPrice(amountDueNow)} to ${UPI_ID} (${UPI_BANK}) manually, then enter the UTR below.`);
    }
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

  const handleGoToPaymentStep = () => {
    setError('');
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
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setStep(2);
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
        subtotal,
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
      setStep(3);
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
        <ScrollView
          contentContainerStyle={[styles.content, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 90 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header & Step Wizard Bar */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              {step > 0 && step < 3 ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setStep((cur) => (cur - 1) as 0 | 1 | 2)}
                  style={styles.backButton}
                >
                  <ArrowLeft size={18} color="#101B5A" />
                </Pressable>
              ) : null}
              <View>
                <Text style={styles.eyebrow}>WHOLESALE ORDER</Text>
                <Text style={styles.title}>
                  {step === 0 && 'Shopping Cart'}
                  {step === 1 && 'Delivery & Payment'}
                  {step === 2 && 'Pay via UPI'}
                  {step === 3 && 'Order Confirmed!'}
                </Text>
              </View>
            </View>

            {/* Quick Call Support Icon */}
            <Pressable accessibilityRole="button" onPress={handleCallSupport} style={styles.supportButtonTop}>
              <PhoneCall size={16} color="#101B5A" />
              <Text style={styles.supportButtonText}>Support</Text>
            </Pressable>
          </View>

          {/* Amazon-style Step Breadcrumb */}
          {lines.length > 0 || step === 3 ? (
            <View style={styles.wizardBar}>
              <View style={[styles.wizardStep, step >= 0 && styles.wizardStepActive]}>
                <View style={[styles.wizardDot, step >= 0 && styles.wizardDotActive]}>
                  {step > 0 ? <Check size={11} color="#FFFFFF" strokeWidth={3} /> : <Text style={styles.wizardDotNum}>1</Text>}
                </View>
                <Text style={[styles.wizardLabel, step >= 0 && styles.wizardLabelActive]}>Items</Text>
              </View>
              <View style={[styles.wizardLine, step >= 1 && styles.wizardLineActive]} />
              <View style={[styles.wizardStep, step >= 1 && styles.wizardStepActive]}>
                <View style={[styles.wizardDot, step >= 1 && styles.wizardDotActive]}>
                  {step > 1 ? <Check size={11} color="#FFFFFF" strokeWidth={3} /> : <Text style={styles.wizardDotNum}>2</Text>}
                </View>
                <Text style={[styles.wizardLabel, step >= 1 && styles.wizardLabelActive]}>Delivery</Text>
              </View>
              <View style={[styles.wizardLine, step >= 2 && styles.wizardLineActive]} />
              <View style={[styles.wizardStep, step >= 2 && styles.wizardStepActive]}>
                <View style={[styles.wizardDot, step >= 2 && styles.wizardDotActive]}>
                  {step > 2 ? <Check size={11} color="#FFFFFF" strokeWidth={3} /> : <Text style={styles.wizardDotNum}>3</Text>}
                </View>
                <Text style={[styles.wizardLabel, step >= 2 && styles.wizardLabelActive]}>UPI Pay</Text>
              </View>
            </View>
          ) : null}

          {/* Error and Notice banners */}
          {cartSyncError && step < 3 ? <Text style={styles.errorBox}>{cartSyncError}</Text> : !cartSynced && step < 3 ? <Text style={styles.noticeBox}>Syncing your saved cart to your account.</Text> : null}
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
                      const baseRate = line.product.price || line.product.netRate || 0;
                      const discountPercent = quantityDiscountPercent(config?.offers ?? [], line.product.id, pairs);
                      const lineTotal = pairs * baseRate * (1 - discountPercent / 100);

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

                  {/* Coupon Code Card */}
                  <View style={styles.card}>
                    <View style={styles.cardHeader}>
                      <Tag size={16} color="#101B5A" />
                      <Text style={styles.cardTitle}>Have a Coupon Code?</Text>
                    </View>

                    {activeCoupon ? (
                      <View style={styles.appliedCouponRow}>
                        <View style={styles.appliedCouponInfo}>
                          <Text style={styles.appliedCouponCode}>🎉 {activeCoupon.code} APPLIED</Text>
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
                    <SummaryRow label={`Subtotal (${pairCount} pairs)`} amount={formatPrice(subtotal)} />
                    {activeCoupon ? (
                      <SummaryRow label={`Coupon Discount (${activeCoupon.code})`} amount={`-${formatPrice(activeCoupon.discountAmount)}`} highlight />
                    ) : null}
                    <SummaryRow
                      label="Delivery Charges"
                      amount={shippingCharge > 0 ? formatPrice(shippingCharge) : 'FREE'}
                    />
                    <View style={styles.divider} />
                    <SummaryRow label="Total Order Value" amount={formatPrice(total)} strong />

                    <Pressable
                      accessibilityRole="button"
                      onPress={handleGoToDeliveryStep}
                      disabled={!cartSynced}
                      style={({ pressed }) => [styles.primaryButton, { backgroundColor: config?.appearance?.colors?.primary || '#063DBA' }, !cartSynced && styles.disabled, pressed && styles.pressed]}
                    >
                      <Text style={styles.primaryButtonText}>Continue to Delivery & Payment</Text>
                      <ArrowRight size={18} color="#FFFFFF" />
                    </Pressable>
                  </View>

                  {/* Support Contact helper */}
                  <Pressable accessibilityRole="button" onPress={handleCallSupport} style={styles.supportHelpBox}>
                    <PhoneCall size={18} color="#101B5A" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.supportHelpTitle}>Need help with wholesale order?</Text>
                      <Text style={styles.supportHelpSub}>Call Support FootwearKart: {SUPPORT_PHONE}</Text>
                    </View>
                  </Pressable>
                </>
              ) : (
                <View style={styles.emptyCart}>
                  <View style={styles.emptyCartIconWrap}>
                    <ShoppingBag size={32} color="#101B5A" />
                  </View>
                  <Text style={styles.emptyTitle}>Your Wholesale Cart is Empty</Text>
                  <Text style={styles.emptyBody}>
                    Browse through top footwear brands from Siwan at wholesale rates and add styles to your cart.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.navigate('/explore')}
                    style={[styles.primaryButton, { backgroundColor: config?.appearance?.colors?.primary || '#063DBA' }]}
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
                  <MapPin size={17} color="#101B5A" />
                  <Text style={styles.cardTitle}>Delivery Address</Text>
                </View>

                {/* Auto detect location */}
                <Pressable
                  accessibilityRole="button"
                  onPress={handleDetectLocation}
                  disabled={locationBusy}
                  style={styles.detectLocationBtn}
                >
                  {locationBusy ? (
                    <ActivityIndicator size="small" color="#101B5A" />
                  ) : (
                    <MapPin size={16} color="#101B5A" />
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

              {/* Payment Method Selection Card */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <CreditCard size={17} color="#101B5A" />
                  <Text style={styles.cardTitle}>Select Payment Method</Text>
                </View>

                {/* Cash on Delivery option */}
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: paymentMode === 'cod' }}
                  onPress={() => setPaymentMode('cod')}
                  style={[styles.paymentMethodCard, paymentMode === 'cod' && styles.paymentMethodCardSelected]}
                >
                  <View style={[styles.radioCircle, paymentMode === 'cod' && styles.radioCircleActive]}>
                    {paymentMode === 'cod' ? <View style={styles.radioDot} /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.paymentMethodTitle}>Cash on Delivery (10% Advance via UPI)</Text>
                    <Text style={styles.paymentMethodDesc}>
                      Pay 10% advance ({formatPrice(Math.round(total * 0.1))}) via UPI deeplink now to confirm order. Pay remaining 90% ({formatPrice(total - Math.round(total * 0.1))}) in cash when order arrives!
                    </Text>
                  </View>
                </Pressable>

                {/* Full UPI Payment option */}
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ selected: paymentMode === 'upi' }}
                  onPress={() => setPaymentMode('upi')}
                  style={[styles.paymentMethodCard, paymentMode === 'upi' && styles.paymentMethodCardSelected]}
                >
                  <View style={[styles.radioCircle, paymentMode === 'upi' && styles.radioCircleActive]}>
                    {paymentMode === 'upi' ? <View style={styles.radioDot} /> : null}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.paymentMethodTitle}>UPI Full Payment (100% Online)</Text>
                    <Text style={styles.paymentMethodDesc}>
                      Pay full amount ({formatPrice(total)}) via UPI deeplink now for direct express dispatch from Siwan.
                    </Text>
                  </View>
                </Pressable>
              </View>

              {/* Amount Due Breakdown */}
              <View style={styles.card}>
                <SummaryRow label="Total Order Value" amount={formatPrice(total)} />
                <SummaryRow
                  label={paymentMode === 'cod' ? 'Advance Due Now (10% via UPI)' : 'Amount Due Now via UPI'}
                  amount={formatPrice(amountDueNow)}
                  strong
                  highlight
                />
                {paymentMode === 'cod' ? (
                  <SummaryRow label="Balance on Delivery (Cash)" amount={formatPrice(balanceDueOnDelivery)} />
                ) : null}

                <Pressable
                  accessibilityRole="button"
                  onPress={handleGoToPaymentStep}
                  style={({ pressed }) => [styles.primaryButton, { backgroundColor: config?.appearance?.colors?.primary || '#063DBA' }, pressed && styles.pressed]}
                >
                  <Text style={styles.primaryButtonText}>Proceed to UPI Payment</Text>
                  <ArrowRight size={18} color="#FFFFFF" />
                </Pressable>
              </View>
            </>
          )}

          {/* STEP 2: UPI Deeplink Payment & Transaction UTR Verification */}
          {step === 2 && (
            <>
              {/* Payment Amount Card */}
              <View style={styles.upiAmountCard}>
                <Text style={styles.upiAmountLabel}>
                  {paymentMode === 'cod' ? '10% ADVANCE PAYMENT DUE NOW' : 'TOTAL PAYMENT DUE NOW'}
                </Text>
                <Text style={styles.upiAmountValue}>{formatPrice(amountDueNow)}</Text>
                {paymentMode === 'cod' ? (
                  <Text style={styles.upiAmountSub}>
                    Remaining {formatPrice(balanceDueOnDelivery)} to be paid in cash on delivery.
                  </Text>
                ) : null}
              </View>

              {/* UPI Deeplink Action Card */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <CreditCard size={17} color="#101B5A" />
                  <Text style={styles.cardTitle}>Pay with UPI App</Text>
                </View>

                {/* Big Active UPI Deeplink Button */}
                <Pressable
                  accessibilityRole="button"
                  onPress={handleOpenUpiApp}
                  style={({ pressed }) => [styles.payUpiButton, pressed && styles.pressed]}
                >
                  <CreditCard size={20} color="#FFFFFF" />
                  <Text style={styles.payUpiButtonText}>Pay {formatPrice(amountDueNow)} via UPI App</Text>
                </Pressable>
                <Text style={styles.helperText}>
                  Opens Google Pay, PhonePe, Paytm, BHIM, or any installed UPI application.
                </Text>

                {/* UPI Details card with Copy Button */}
                <View style={styles.upiDetailsBox}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.upiDetailLabel}>OR PAY MANUALLY TO UPI ID:</Text>
                    <Text style={styles.upiIdText}>{UPI_ID}</Text>
                    <Text style={styles.upiBankText}>Bank: {UPI_BANK} · FootwearKart</Text>
                  </View>
                  <Pressable accessibilityRole="button" onPress={handleCopyUpi} style={styles.copyBtn}>
                    {copiedUpi ? <Check size={16} color="#1F7A4D" /> : <Copy size={16} color="#101B5A" />}
                    <Text style={[styles.copyBtnText, copiedUpi && { color: '#2A6436' }]}>
                      {copiedUpi ? 'Copied!' : 'Copy'}
                    </Text>
                  </Pressable>
                </View>
              </View>

              {/* UTR Number Input Card */}
              <View style={styles.card}>
                <View style={styles.cardHeader}>
                  <CheckCircle2 size={17} color="#101B5A" />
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

                <Pressable
                  accessibilityRole="button"
                  onPress={handleVerifyAndPlaceOrder}
                  disabled={checkoutBusy || !cartSynced || !utrNumber.trim()}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    { backgroundColor: config?.appearance?.colors?.primary || '#063DBA' },
                    (!utrNumber.trim() || checkoutBusy || !cartSynced) && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  {checkoutBusy ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Text style={styles.primaryButtonText}>Verify & Place Order</Text>
                      <ArrowRight size={18} color="#FFFFFF" />
                    </>
                  )}
                </Pressable>
              </View>

              {/* Call Support Helpline Button */}
              <Pressable accessibilityRole="button" onPress={handleCallSupport} style={styles.supportHelpBox}>
                <PhoneCall size={18} color="#101B5A" />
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

          {/* STEP 3: Order Placed Confirmation Screen */}
          {step === 3 && placedOrder && (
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
                  <ActivityIndicator color="#101B5A" />
                ) : (
                  <Upload size={16} color="#101B5A" />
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
                <PhoneCall size={16} color="#101B5A" />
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
      </KeyboardAvoidingView>
    </View>
  );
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
  ink: Brand.colors.ink,
  muted: Brand.colors.secondary,
  line: Brand.colors.line,
  cardBg: Brand.colors.surface,
  canvas: Brand.colors.canvas,
  green: Brand.colors.success,
  gold: Brand.colors.warning,
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  loadingScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 18, paddingHorizontal: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: { width: 42, height: 42, borderRadius: 21, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  eyebrow: { color: colors.muted, fontSize: 11, fontWeight: '600', letterSpacing: 0.2 },
  title: { marginTop: 3, color: colors.ink, fontSize: 29, fontWeight: '700', letterSpacing: -0.7 },
  supportButtonTop: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 15, paddingVertical: 10, borderRadius: 999, backgroundColor: '#FFFFFF' },
  supportButtonText: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  wizardBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2, marginVertical: 6 },
  wizardStep: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  wizardStepActive: {},
  wizardDot: { width: 27, height: 27, borderRadius: 14, backgroundColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  wizardDotActive: { backgroundColor: Brand.colors.primary },
  wizardDotNum: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  wizardLabel: { color: colors.muted, fontSize: 12, fontWeight: '500' },
  wizardLabelActive: { color: Brand.colors.primary, fontWeight: '700' },
  wizardLine: { flex: 1, height: 2, backgroundColor: colors.line, marginHorizontal: 8 },
  wizardLineActive: { backgroundColor: Brand.colors.primary },
  deliveryBadge: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 15, borderRadius: 22, backgroundColor: Brand.colors.tint },
  deliveryBadgeText: { color: Brand.colors.ink, fontSize: 13, fontWeight: '600' },
  lineList: { gap: 12 },
  lineCard: { padding: 16, borderRadius: 24, backgroundColor: '#FFFFFF' },
  lineTop: { flexDirection: 'row', gap: 12 },
  lineImageWrap: { width: 82, height: 82, borderRadius: 18, backgroundColor: '#FFFFFF', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  lineImage: { width: '100%', height: '100%' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  imageFallbackText: { color: '#99958C', fontSize: 24, fontWeight: '800' },
  lineInfo: { flex: 1, justifyContent: 'center' },
  lineBrand: { color: colors.muted, fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  lineName: { color: colors.ink, fontSize: 14, fontWeight: '700', marginTop: 2 },
  lineVariant: { color: colors.muted, fontSize: 12, marginTop: 4 },
  unitPrice: { color: colors.ink, fontSize: 12, fontWeight: '800', marginTop: 3 },
  lineDivider: { height: 1, backgroundColor: colors.line, marginVertical: 12 },
  lineBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 5, backgroundColor: Brand.colors.tint },
  stepperButton: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  stepperDisabled: { opacity: 0.35 },
  stepperGlyph: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  stepperValue: { color: colors.ink, fontSize: 12, fontWeight: '800', minWidth: 44, textAlign: 'center' },
  lineTotalGroup: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lineTotal: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  removeButton: { padding: 6 },
  card: { padding: 19, borderRadius: 24, backgroundColor: '#FFFFFF', gap: 14 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  cardSubtitle: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  couponInputRow: { flexDirection: 'row', gap: 10 },
  couponInput: { flex: 1, minHeight: 50, borderRadius: 16, paddingHorizontal: 16, fontSize: 14, color: colors.ink, backgroundColor: colors.canvas },
  applyCouponBtn: { minWidth: 88, borderRadius: 999, backgroundColor: Brand.colors.primary, alignItems: 'center', justifyContent: 'center' },
  applyCouponBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  couponErrorText: { color: '#B9281C', fontSize: 11, fontWeight: '600' },
  appliedCouponRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 15, borderRadius: 18, backgroundColor: '#EAF5EF' },
  appliedCouponInfo: { flex: 1 },
  appliedCouponCode: { color: '#2A6436', fontSize: 12, fontWeight: '800' },
  appliedCouponDesc: { color: '#4E6B53', fontSize: 11, marginTop: 2 },
  removeCouponBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  removeCouponText: { color: '#A03226', fontSize: 12, fontWeight: '800' },
  detectLocationBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 50, padding: 13, borderRadius: 999, backgroundColor: Brand.colors.tint },
  detectLocationText: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  fieldLabel: { color: colors.ink, fontSize: 12, fontWeight: '600', marginTop: 4 },
  input: { minHeight: 54, borderRadius: 16, paddingHorizontal: 16, fontSize: 14, color: colors.ink, backgroundColor: '#FFFFFF' },
  deliveryTimingCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, borderRadius: 20, backgroundColor: Brand.colors.tint, marginTop: 8 },
  deliveryTimingTitle: { color: Brand.colors.primary, fontSize: 14, fontWeight: '700' },
  deliveryTimingSub: { color: colors.muted, fontSize: 12, marginTop: 3 },
  paymentMethodCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 13, padding: 17, borderRadius: 20, backgroundColor: colors.canvas },
  paymentMethodCardSelected: { backgroundColor: Brand.colors.tint },
  radioCircle: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  radioCircleActive: { borderColor: Brand.colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Brand.colors.primary },
  paymentMethodTitle: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  paymentMethodDesc: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 4 },
  upiAmountCard: { padding: 24, borderRadius: 26, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  upiAmountLabel: { color: '#C7D8FF', fontSize: 11, fontWeight: '600', letterSpacing: 0.3 },
  upiAmountValue: { color: '#FFFFFF', fontSize: 36, fontWeight: '900', marginTop: 4 },
  upiAmountSub: { color: 'rgba(255,255,255,0.78)', fontSize: 12, marginTop: 4, textAlign: 'center' },
  payUpiButton: { minHeight: 56, borderRadius: 999, backgroundColor: Brand.colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  payUpiButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  helperText: { color: '#7E7A71', fontSize: 11, textAlign: 'center' },
  upiDetailsBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: 16, borderRadius: 20, backgroundColor: colors.canvas },
  upiDetailLabel: { color: colors.muted, fontSize: 10, fontWeight: '600', letterSpacing: 0.2 },
  upiIdText: { color: colors.ink, fontSize: 14, fontWeight: '800', marginTop: 2 },
  upiBankText: { color: '#6E6B63', fontSize: 11, marginTop: 1 },
  copyBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: '#FFFFFF' },
  copyBtnText: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  utrInput: { minHeight: 54, borderRadius: 16, paddingHorizontal: 16, fontSize: 15, fontWeight: '700', color: colors.ink, backgroundColor: colors.canvas },
  supportHelpBox: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 16, borderRadius: 22, backgroundColor: '#FFFFFF' },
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
  primaryButton: { minHeight: 56, borderRadius: 999, backgroundColor: Brand.colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 5 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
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
