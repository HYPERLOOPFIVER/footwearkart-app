import { useEffect, useMemo, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { router } from 'expo-router';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, ArrowUpRight, Box, Check, Clock3, MapPin, PackageCheck, Phone, Truck } from 'lucide-react-native';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { LocalizedText as Text } from '@/components/localized-text';
import { Brand } from '@/constants/theme';
import { auth, db } from '@/lib/firebase';
import { SUPPORT_PHONE } from '@/lib/delivery';

type OrderStage = 'placed' | 'confirmed' | 'packed' | 'ready_to_ship' | 'waiting_for_delivery_partner' | 'in_transit' | 'shipped' | 'delivered' | 'cancelled';
type OrderUpdate = { status?: string; at?: { toDate?: () => Date } | string | number; description?: string };
type RetailerOrder = {
  id: string;
  status?: string;
  total?: number;
  items?: { name?: string; brand?: string; sets?: number; quantity?: number }[];
  createdAt?: { toDate?: () => Date } | string | number;
  updatedAt?: { toDate?: () => Date } | string | number;
  adminNotes?: string;
  carrier?: string;
  trackingNumber?: string;
  trackingUrl?: string;
  vehicleNumber?: string;
  driverName?: string;
  driverPhone?: string;
  paymentStatus?: string;
  deliveryEstimate?: string;
  deliveryAddress?: { address?: string; city?: string; landmark?: string };
  statusHistory?: OrderUpdate[];
};

const STAGES: { id: OrderStage; label: string; detail: string }[] = [
  { id: 'placed', label: 'Order placed', detail: 'We have received your order.' },
  { id: 'confirmed', label: 'Order confirmed', detail: 'The retailer order is confirmed.' },
  { id: 'packed', label: 'Packed', detail: 'Your footwear is being prepared.' },
  { id: 'ready_to_ship', label: 'Ready to ship', detail: 'Your parcel is ready for dispatch.' },
  { id: 'waiting_for_delivery_partner', label: 'Waiting for delivery partner', detail: 'A delivery partner is being arranged.' },
  { id: 'in_transit', label: 'In transit', detail: 'Your order is on its way.' },
  { id: 'delivered', label: 'Delivered', detail: 'Your order has been delivered.' },
];

const stageAliases: Record<string, OrderStage> = { shipped: 'in_transit', out_for_delivery: 'in_transit' };
const displayStage = (status?: string): OrderStage => {
  const key = String(status || 'placed').toLowerCase();
  if (key === 'cancelled') return 'cancelled';
  return stageAliases[key] || (STAGES.some((stage) => stage.id === key) ? key as OrderStage : 'placed');
};
const money = (value: number) => `₹${Math.round(value || 0).toLocaleString('en-IN')}`;
const dateText = (value: RetailerOrder['createdAt'] | OrderUpdate['at']) => {
  if (!value) return '';
  const date = typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function'
    ? value.toDate()
    : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

export default function MyOrdersScreen() {
  const insets = useSafeAreaInsets();
  const [user, setUser] = useState<User | null>(auth?.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser : null);
  const [orders, setOrders] = useState<RetailerOrder[]>([]);
  const [loading, setLoading] = useState(Boolean(auth));
  const [loadError, setLoadError] = useState('');
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (nextUser) => {
      const retailer = nextUser && !nextUser.isAnonymous ? nextUser : null;
      setUser(retailer);
      setOrders([]);
      setLoading(Boolean(retailer));
      setLoadError('');
    });
  }, []);

  useEffect(() => {
    if (!user || !db) {
      return;
    }
    const orderQuery = query(collection(db, 'orders'), where('userId', '==', user.uid), limit(50));
    return onSnapshot(orderQuery, (snapshot) => {
      const nextOrders = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as RetailerOrder);
      nextOrders.sort((a, b) => orderMillis(b.createdAt) - orderMillis(a.createdAt));
      setOrders(nextOrders);
      setLoading(false);
    }, () => {
      setLoadError('Orders could not be loaded. Check your connection and try again.');
      setLoading(false);
    });
  }, [refreshToken, user]);

  const orderedOrders = useMemo(() => orders, [orders]);
  const handleCallSupport = () => void Linking.openURL(`tel:${SUPPORT_PHONE}`).catch(() => undefined);

  return <View style={styles.screen}>
    <StatusBar style="dark" />
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.backButton}><ArrowLeft size={19} color={Brand.colors.ink} /></Pressable>
      <View style={styles.headerCopy}><Text style={styles.eyebrow}>RETAILER ACCOUNT</Text><Text style={styles.title}>My Orders</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Call FootwearKart support" onPress={handleCallSupport} style={styles.supportButton}><Phone size={17} color={Brand.colors.primary} /></Pressable>
    </View>
    <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 22) + 86 }]} showsVerticalScrollIndicator={false}>
      <View style={styles.intro}><Text style={styles.introTitle}>Order tracking</Text><Text style={styles.introBody}>Live updates from FootwearKart as your order moves through packing and delivery.</Text></View>
      {!user ? <View style={styles.emptyCard}><PackageCheck size={30} color={Brand.colors.primary} /><Text style={styles.emptyTitle}>Sign in to view your orders</Text><Text style={styles.emptyBody}>Orders placed from your retailer account will appear here.</Text><Pressable accessibilityRole="button" onPress={() => router.navigate('/profile')} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Sign in to your account</Text></Pressable></View>
        : loading ? <View style={styles.loading}><ActivityIndicator size="small" color={Brand.colors.primary} /><Text style={styles.muted}>Loading your orders…</Text></View>
          : loadError ? <View style={styles.emptyCard}><Text style={styles.emptyBody}>{loadError}</Text><Pressable accessibilityRole="button" onPress={() => { setLoading(true); setLoadError(''); setRefreshToken((value) => value + 1); }} style={styles.secondaryButton}><Text style={styles.secondaryButtonText}>Try again</Text></Pressable></View>
          : orderedOrders.length === 0 ? <View style={styles.emptyCard}><PackageCheck size={30} color={Brand.colors.primary} /><Text style={styles.emptyTitle}>No orders yet</Text><Text style={styles.emptyBody}>Your orders and delivery updates will show up here.</Text><Pressable accessibilityRole="button" onPress={() => router.navigate('/explore')} style={styles.primaryButton}><Text style={styles.primaryButtonText}>Browse footwear</Text></Pressable></View>
              : orderedOrders.map((order) => <OrderCard key={order.id} order={order} />)}
    </ScrollView>
  </View>;
}

function OrderCard({ order }: { order: RetailerOrder }) {
  const current = displayStage(order.status);
  const cancelled = current === 'cancelled';
  const stageIndex = STAGES.findIndex((stage) => stage.id === current);
  const historyByStage = new Map((order.statusHistory || []).map((item) => [displayStage(item.status), item]));
  const itemSummary = (order.items || []).slice(0, 2).map((item) => item.name || item.brand || 'Footwear').join(' · ');
  const remaining = Math.max(0, (order.items?.length || 0) - 2);
  return <View style={styles.orderCard}>
    <View style={styles.orderHeader}>
      <View style={styles.orderHeaderCopy}><Text style={styles.orderNumber}>ORDER #{order.id.slice(-8).toUpperCase()}</Text><Text style={styles.orderDate}>Placed {dateText(order.createdAt)}</Text></View>
      <Text style={[styles.statusPill, cancelled && styles.statusPillCancelled]}>{cancelled ? 'Cancelled' : STAGES.find((stage) => stage.id === current)?.label || 'Order placed'}</Text>
    </View>
    <View style={styles.orderSummary}><View style={styles.orderIcon}><Box size={19} color={Brand.colors.primary} /></View><View style={styles.orderSummaryCopy}><Text numberOfLines={2} style={styles.orderItems}>{itemSummary || 'Footwear order'}{remaining ? ` + ${remaining} more` : ''}</Text><Text style={styles.orderTotal}>{money(order.total || 0)}</Text></View></View>
    {cancelled ? <View style={styles.cancelledNote}><Text style={styles.noteTitle}>This order was cancelled</Text><Text style={styles.noteBody}>{order.adminNotes || 'Contact support if you need help with this order.'}</Text></View> : <View style={styles.timeline}>
      {STAGES.map((stage, index) => {
        const done = index <= stageIndex;
        const update = historyByStage.get(stage.id);
        const isLastVisible = index === stageIndex;
        return <View key={stage.id} style={styles.timelineRow}>
          <View style={styles.timelineRail}><View style={[styles.timelineDot, done && styles.timelineDotDone]}>{done ? <Check size={11} color="#FFFFFF" strokeWidth={3} /> : null}</View>{index < STAGES.length - 1 ? <View style={[styles.timelineLine, done && index < stageIndex && styles.timelineLineDone]} /> : null}</View>
          <View style={styles.timelineCopy}><Text style={[styles.timelineTitle, done && styles.timelineTitleDone]}>{stage.label}</Text>{isLastVisible ? <Text style={styles.timelineDetail}>{order.adminNotes || stage.detail}</Text> : null}{update?.at ? <Text style={styles.timelineDate}>{dateText(update.at)}</Text> : null}</View>
        </View>;
      })}
    </View>}
    {order.deliveryAddress?.address ? <View style={styles.addressRow}><MapPin size={15} color={Brand.colors.secondary} /><Text numberOfLines={2} style={styles.addressText}>{[order.deliveryAddress.address, order.deliveryAddress.city].filter(Boolean).join(', ')}</Text></View> : null}
    {order.deliveryEstimate ? <View style={styles.estimate}><Clock3 size={14} color="#37734D" /><Text style={styles.estimateText}>Expected delivery · {order.deliveryEstimate}</Text></View> : null}
    {order.carrier || order.trackingNumber || order.vehicleNumber || order.driverName ? <View style={styles.trackingBox}><Truck size={16} color={Brand.colors.primary} /><View style={styles.trackingCopy}><Text style={styles.trackingTitle}>{order.carrier || 'Delivery tracking'}</Text><Text style={styles.trackingNumber}>{order.trackingNumber ? `Tracking / LR · ${order.trackingNumber}` : 'Tracking details will be updated here.'}</Text>{order.vehicleNumber ? <Text style={styles.trackingNumber}>Vehicle · {order.vehicleNumber}</Text> : null}{order.driverName ? <Text style={styles.trackingNumber}>Driver · {order.driverName}{order.driverPhone ? ` · ${order.driverPhone}` : ''}</Text> : null}{order.paymentStatus ? <Text style={styles.trackingNumber}>Payment · {order.paymentStatus.replaceAll('_', ' ')}</Text> : null}</View>{order.trackingUrl ? <Pressable accessibilityRole="link" accessibilityLabel="Open delivery tracking" onPress={() => void Linking.openURL(order.trackingUrl!).catch(() => undefined)} style={styles.trackLink}><ArrowUpRight size={17} color={Brand.colors.primary} /></Pressable> : null}</View> : null}
  </View>;
}

function orderMillis(value: RetailerOrder['createdAt']) {
  if (!value) return 0;
  const date = typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function' ? value.toDate() : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.colors.canvas },
  header: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingBottom: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: Brand.colors.line },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: Brand.colors.canvas },
  headerCopy: { flex: 1 },
  eyebrow: { color: Brand.colors.secondary, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  title: { marginTop: 2, color: Brand.colors.ink, fontSize: 21, fontWeight: '800', letterSpacing: -0.4 },
  supportButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: Brand.colors.tint },
  content: { width: '100%', maxWidth: 720, alignSelf: 'center', gap: 14, padding: 16 },
  intro: { gap: 4, paddingVertical: 3 },
  introTitle: { color: Brand.colors.ink, fontSize: 17, fontWeight: '800' },
  introBody: { color: Brand.colors.secondary, fontSize: 12, lineHeight: 18 },
  orderCard: { gap: 14, padding: 16, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: Brand.colors.line },
  orderHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  orderHeaderCopy: { flex: 1, gap: 3 },
  orderNumber: { color: Brand.colors.ink, fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  orderDate: { color: Brand.colors.secondary, fontSize: 10 },
  statusPill: { maxWidth: '48%', paddingHorizontal: 10, paddingVertical: 6, overflow: 'hidden', borderRadius: 99, backgroundColor: '#EAF5EF', color: '#24643F', fontSize: 10, fontWeight: '800', textAlign: 'center' },
  statusPillCancelled: { backgroundColor: '#FCECEA', color: '#A4322B' },
  orderSummary: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingBottom: 13, borderBottomWidth: 1, borderBottomColor: Brand.colors.line },
  orderIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: Brand.colors.tint },
  orderSummaryCopy: { flex: 1, gap: 4 },
  orderItems: { color: Brand.colors.ink, fontSize: 12, fontWeight: '700' },
  orderTotal: { color: Brand.colors.secondary, fontSize: 11, fontWeight: '700' },
  timeline: { gap: 0 },
  timelineRow: { minHeight: 40, flexDirection: 'row', gap: 11 },
  timelineRail: { width: 18, alignItems: 'center' },
  timelineDot: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#D9DEE7', borderRadius: 9, backgroundColor: '#FFFFFF' },
  timelineDotDone: { borderColor: Brand.colors.primary, backgroundColor: Brand.colors.primary },
  timelineLine: { width: 2, flex: 1, minHeight: 21, backgroundColor: '#E2E6ED' },
  timelineLineDone: { backgroundColor: Brand.colors.primary },
  timelineCopy: { flex: 1, paddingBottom: 11, gap: 3 },
  timelineTitle: { color: '#929AAA', fontSize: 11, fontWeight: '600' },
  timelineTitleDone: { color: Brand.colors.ink, fontWeight: '800' },
  timelineDetail: { color: Brand.colors.secondary, fontSize: 11, lineHeight: 16 },
  timelineDate: { color: '#8992A1', fontSize: 9 },
  cancelledNote: { padding: 13, borderRadius: 13, backgroundColor: '#FDF1EF', gap: 4 },
  noteTitle: { color: '#A4322B', fontSize: 12, fontWeight: '800' },
  noteBody: { color: Brand.colors.secondary, fontSize: 11, lineHeight: 16 },
  addressRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  addressText: { flex: 1, color: Brand.colors.secondary, fontSize: 10, lineHeight: 15 },
  estimate: { flexDirection: 'row', alignItems: 'center', gap: 7, padding: 10, borderRadius: 11, backgroundColor: '#F0F8F3' },
  estimateText: { color: '#326445', fontSize: 10, fontWeight: '700' },
  trackingBox: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderWidth: 1, borderColor: Brand.colors.line, borderRadius: 13 },
  trackingCopy: { flex: 1, gap: 3 },
  trackingTitle: { color: Brand.colors.ink, fontSize: 11, fontWeight: '800' },
  trackingNumber: { color: Brand.colors.secondary, fontSize: 10 },
  trackLink: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: Brand.colors.tint },
  loading: { minHeight: 160, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  muted: { color: Brand.colors.secondary, fontSize: 12 },
  emptyCard: { alignItems: 'center', gap: 10, padding: 26, borderRadius: 18, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: Brand.colors.line },
  emptyTitle: { color: Brand.colors.ink, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  emptyBody: { color: Brand.colors.secondary, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  primaryButton: { minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, borderRadius: 13, backgroundColor: Brand.colors.primary },
  primaryButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  secondaryButton: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: Brand.colors.tint },
  secondaryButtonText: { color: Brand.colors.primary, fontSize: 11, fontWeight: '800' },
});
