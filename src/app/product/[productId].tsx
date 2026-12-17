import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, Check, ChevronRight, Minus, PhoneCall, Plus, ShoppingCart } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Brand } from '@/constants/theme';
import { useCart } from '@/components/cart-provider';
import { useCatalog } from '@/components/catalog-provider';
import { CatalogProductImage, ProductDetailSkeleton } from '@/components/catalog-skeleton';
import { ProductMediaGallery } from '@/components/product-media-gallery';
import { ROUTE_LOADING_DURATION_MS, RouteLoadingScreen } from '@/components/route-loading-screen';
import { LocalizedText as Text } from '@/components/localized-text';
import { isProductVisible, pairsPerProductSet, productImageSource, productIsSoldOut, productStock, sizeSetIsAvailable, sizeSetStock, type Product, type ProductSizeSet } from '@/lib/catalog';
import { SUPPORT_PHONE } from '@/lib/delivery';
import { recordUserInteraction } from '@/lib/user-activity';

export default function ProductScreen() {
  const insets = useSafeAreaInsets();
  const { productId: productIdParam } = useLocalSearchParams<{ productId: string }>();
  const productId = typeof productIdParam === 'string' ? productIdParam : '';
  const { products, curatedProducts, config, loading, error, retry, loadProduct } = useCatalog();
  const { add } = useCart();
  const [transitionReadyProductId, setTransitionReadyProductId] = useState('');
  const [cartConfirmation, setCartConfirmation] = useState<{ productId: string; pairs: number } | null>(null);
  const catalogProduct = useMemo(() => [...curatedProducts, ...products].find((item) => item.id === productId) ?? null, [curatedProducts, productId, products]);
  const [directResult, setDirectResult] = useState<{ productId: string; retryKey: number; product: Product | null; error: string | null }>({ productId: '', retryKey: 0, product: null, error: null });
  const [directRetryKey, setDirectRetryKey] = useState(0);
  const [supportError, setSupportError] = useState('');
  const directProduct = directResult.productId === productId ? directResult.product : null;
  const directError = directResult.productId === productId && directResult.retryKey === directRetryKey ? directResult.error : null;
  const directLoading = !catalogProduct && Boolean(productId) && (directResult.productId !== productId || directResult.retryKey !== directRetryKey);
  const productRecord = catalogProduct ?? directProduct;
  const product = productRecord && isProductVisible(productRecord) ? productRecord : null;
  const [selection, setSelection] = useState({ productId, selectedSetIndex: 0, setCount: 1 });
  const selectedSetIndex = selection.productId === productId ? selection.selectedSetIndex : 0;
  const setCount = selection.productId === productId ? selection.setCount : 1;

  useEffect(() => {
    if (!productId) return;
    const timer = setTimeout(() => setTransitionReadyProductId(productId), ROUTE_LOADING_DURATION_MS);
    return () => clearTimeout(timer);
  }, [productId]);

  useEffect(() => {
    if (!cartConfirmation) return;
    const timer = setTimeout(() => setCartConfirmation(null), 2_000);
    return () => clearTimeout(timer);
  }, [cartConfirmation]);

  useEffect(() => {
    if (productId) recordUserInteraction({ action: 'product.view', targetType: 'product', targetId: productId, route: '/product/[productId]' });
  }, [productId]);

  useEffect(() => {
    let active = true;
    if (!productId || catalogProduct) return () => { active = false; };
    void loadProduct(productId)
      .then((record) => { if (active) setDirectResult({ productId, retryKey: directRetryKey, product: record, error: null }); })
      .catch(() => { if (active) setDirectResult({ productId, retryKey: directRetryKey, product: null, error: 'We could not load this style. Check your connection and try again.' }); });
    return () => { active = false; };
  }, [catalogProduct, directRetryKey, loadProduct, productId]);

  const sizeOptions = useMemo<ProductSizeSet[]>(() => product
    ? product.sizeSets.length
      ? product.sizeSets.filter((set) => set.active !== false)
      : product.sizes.length ? [{ label: 'Available set', sizes: product.sizes, stockByWarehouse: product.stockByWarehouse }] : []
    : [], [product]);
  const selectedSet = sizeOptions[selectedSetIndex];
  const pairsPerSet = product ? pairsPerProductSet(product, selectedSet) : 1;
  const minimumPairs = product ? (selectedSet?.moq ?? product.moq) : 1;
  const minimumSets = Math.max(1, Math.ceil(minimumPairs / pairsPerSet));
  const chosenSets = Math.max(minimumSets, setCount);
  const unitPrice = selectedSet?.price ?? product?.price ?? product?.netRate ?? 0;
  const availableSets = product?.inventoryTracked ? (selectedSet ? sizeSetStock(selectedSet) : productStock(product)) : Number.POSITIVE_INFINITY;
  const selectedSetAvailable = Boolean(product && sizeSetIsAvailable(product, selectedSet) && chosenSets <= availableSets);
  const related = useMemo(() => product ? products
    .filter((candidate) => candidate.id !== product.id)
    .map((candidate) => ({ candidate, score: (candidate.category === product.category ? 4 : 0) + (candidate.brand === product.brand ? 3 : 0) + (candidate.type && candidate.type === product.type ? 2 : 0) + (candidate.fastMoving ? 1 : 0) }))
    .sort((a, b) => b.score - a.score || b.candidate.unitsSold - a.candidate.unitsSold)
    .slice(0, 6)
    .map(({ candidate }) => candidate) : [], [product, products]);

  const callSupport = async () => {
    setSupportError('');
    try {
      await Linking.openURL(`tel:${SUPPORT_PHONE}`);
    } catch {
      setSupportError(`Calling isn't available here. Contact FootwearKart support at ${SUPPORT_PHONE}.`);
    }
  };

  const addSelectedToCart = () => {
    if (!product || !add(product, selectedSet, chosenSets)) return;
    setCartConfirmation({ productId, pairs: chosenSets * pairsPerSet });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  if (transitionReadyProductId !== productId) return <RouteLoadingScreen label="Loading product details" />;

  if (!product) {
    return <View style={[styles.screen, styles.centered, { backgroundColor: config?.appearance?.colors?.background || Brand.colors.canvas, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}> 
      <StatusBar style="dark" />
      {loading || directLoading ? <ProductDetailSkeleton /> : error || directError ? <><Text style={styles.stateTitle}>Style details could not load</Text><Text style={styles.stateCopy}>{directError || error}</Text><Pressable onPress={() => directError ? setDirectRetryKey((key) => key + 1) : retry()} style={styles.retryButton}><Text style={styles.retryLabel}>Try again</Text></Pressable></> : <><Text style={styles.stateTitle}>This style is unavailable</Text><Text style={styles.stateCopy}>It may have been removed from the live catalog.</Text></>}
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={({ pressed }) => [styles.stateBack, pressed && styles.pressed]}><Text style={styles.backLabel}>Go back</Text></Pressable>
    </View>;
  }

  return <View style={[styles.screen, { backgroundColor: config?.appearance?.colors?.background || Brand.colors.canvas }]}>
    <StatusBar style="dark" />
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 12) + 92 }}>
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to category" onPress={() => router.back()} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}><ArrowLeft size={20} color="#101B5A" /><Text style={styles.backLabel}>Back</Text></Pressable>
        <Text style={styles.topBarLabel}>Product details</Text>
        <Pressable accessibilityRole="button" onPress={callSupport} style={styles.supportCallIcon} accessibilityLabel="Call Support">
          <PhoneCall size={16} color="#101B5A" />
        </Pressable>
      </View>
      {supportError ? <Text style={styles.supportError}>{supportError}</Text> : null}
      <View style={styles.heroImageWrap}>
        <ProductMediaGallery product={product} height={280} />
        {productIsSoldOut(product) ? <View style={[styles.demandPill, styles.soldOutPill]}><Text style={styles.demandPillText}>CURRENTLY SOLD OUT</Text></View> : product.fastMoving ? <View style={styles.demandPill}><Text style={styles.demandPillText}>FAST MOVING · {product.unitsSold.toLocaleString('en-IN')} SOLD</Text></View> : null}
      </View>
      <View style={styles.content}>
        <Text style={styles.eyebrow}>{[product.brand, product.category].filter(Boolean).join(' · ').toUpperCase()}</Text>
        <Text style={styles.title}>{product.name}</Text>
        {product.articleNumber ? <Text style={styles.article}>ARTICLE {product.articleNumber}</Text> : null}
        <View style={styles.factsRow}>
          <View style={styles.fact}><Text style={styles.factLabel}>BRAND</Text><Text numberOfLines={1} style={styles.factValue}>{product.brand || 'FootwearKart'}</Text></View>
          <View style={styles.fact}><Text style={styles.factLabel}>CATEGORY</Text><Text numberOfLines={1} style={styles.factValue}>{product.category || 'Footwear'}</Text></View>
          {product.material || product.type ? <View style={styles.fact}><Text style={styles.factLabel}>{product.material ? 'MATERIAL' : 'STYLE'}</Text><Text numberOfLines={1} style={styles.factValue}>{product.material || product.type}</Text></View> : null}
        </View>
        <View style={styles.pricePanel}>
          <View><Text style={styles.priceLabel}>WHOLESALE RATE / PAIR</Text><Text style={styles.wholesalePrice}>₹{Math.round(unitPrice).toLocaleString('en-IN')}</Text></View>
          {product.mrp ? <View style={styles.mrpBlock}><Text style={styles.priceLabel}>M.R.P.</Text><Text style={styles.mrpPrice}>₹{Math.round(product.mrp).toLocaleString('en-IN')}</Text>{product.mrp > unitPrice ? <Text style={styles.marginNote}>₹{Math.round(product.mrp - unitPrice).toLocaleString('en-IN')} price gap</Text> : null}</View> : null}
        </View>


        {sizeOptions.length > 0 ? <View style={styles.section}>
          <View style={styles.sectionHeadingRow}><View><Text style={styles.sectionTitle}>Select size run</Text><Text style={styles.body}>Choose the size range for your order</Text></View><Text style={styles.sizeGuide}>SIZE DETAILS</Text></View>
          <View style={styles.sizeList}>{sizeOptions.map((sizeSet, index) => <Pressable key={sizeSet.label} accessibilityRole="radio" accessibilityState={{ selected: selectedSetIndex === index }} onPress={() => setSelection({ productId, selectedSetIndex: index, setCount: Math.max(1, Math.ceil((sizeSet.moq ?? product.moq) / pairsPerProductSet(product, sizeSet))) })} style={[styles.sizeOption, index === selectedSetIndex && styles.sizeOptionSelected]}>
            <View style={styles.sizeOptionHeading}><View><Text style={styles.sizeOptionName}>{sizeSet.label}</Text><Text style={styles.sizeDescription}>{pairsPerProductSet(product, sizeSet)} pairs per run</Text></View><View style={[styles.radio, index === selectedSetIndex && styles.radioSelected]}>{index === selectedSetIndex ? <View style={styles.radioDot} /> : null}</View></View>
            <Text style={styles.sizeListText}>{sizeSet.sizes.join('   ·   ')}</Text>
            {product.inventoryTracked && sizeSetStock(sizeSet) === 0 ? <Text style={[styles.sizeDescription, styles.stockUnavailable]}>Currently unavailable</Text> : null}
            {sizeSet.description ? <Text style={styles.sizeDescription}>{sizeSet.description}</Text> : null}
          </Pressable>)}</View>
        </View> : <View style={styles.noSizes}><Text style={styles.sectionTitle}>Sizing</Text><Text style={styles.body}>Contact us to confirm available sizes for this style.</Text></View>}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Order details</Text>
          <Text style={styles.body}>Minimum order · {minimumPairs} pairs. Each quantity step adds one set ({pairsPerSet} pairs).</Text>
          {product.prebookAvailable ? <Text style={styles.prebook}>Prebook available · {product.prebookDelivery || 'Delivery details on confirmation'}</Text> : null}
        </View>

        {config?.offers.filter((offer) => offer.kind !== 'cart_reward' && offer.productId === product.id).map((offer) => <View key={offer.id} style={styles.offerCard}>
          <Text style={styles.offerLabel}>{offer.kind === 'quantity_discount' ? 'VOLUME OFFER' : 'PRODUCT REWARD'}</Text>
          <Text style={styles.offerTitle}>{offer.title}</Text>
          {offer.description ? <Text style={styles.body}>{offer.description}</Text> : null}
          {offer.kind === 'quantity_discount' && offer.minimumPairs ? <Text style={styles.offerMeta}>Buy {offer.minimumPairs}+ pairs{offer.discountPercent ? ` · extra ${offer.discountPercent}% off` : ''}</Text> : null}
          {offer.image && productImageSource(offer.image) ? <Image source={productImageSource(offer.image)} contentFit="contain" cachePolicy="memory-disk" style={styles.offerImage} /> : null}
        </View>)}

        <View style={styles.quantityPanel}>
          <View><Text style={styles.sectionTitle}>Quantity</Text><Text style={styles.body}>{chosenSets} {chosenSets === 1 ? 'set' : 'sets'} · {chosenSets * pairsPerSet} pairs selected</Text></View>
          <View style={styles.stepper}>
            <Pressable accessibilityRole="button" accessibilityLabel="Remove one set" disabled={chosenSets <= minimumSets} onPress={() => setSelection((current) => ({ ...current, productId, setCount: Math.max(minimumSets, chosenSets - 1) }))} style={[styles.stepButton, chosenSets <= minimumSets && styles.disabled]}><Minus size={17} color="#101B5A" /></Pressable>
            <Text style={styles.stepValue}>{chosenSets} {chosenSets === 1 ? 'set' : 'sets'}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Add one set" disabled={chosenSets >= availableSets} onPress={() => setSelection((current) => ({ ...current, productId, setCount: Math.max(minimumSets, chosenSets) + 1 }))} style={[styles.stepButton, chosenSets >= availableSets && styles.disabled]}><Plus size={17} color="#101B5A" /></Pressable>
          </View>
        </View>

        {/* Support Hotline banner */}
        <Pressable accessibilityRole="button" onPress={callSupport} style={styles.supportBanner}>
          <View style={styles.supportLeft}>
            <PhoneCall size={18} color="#101B5A" />
            <View>
              <Text style={styles.supportTitle}>Need Help? Call FootwearKart Support</Text>
              <Text style={styles.supportNumber}>{SUPPORT_PHONE} · 9 AM–8 PM</Text>
            </View>
          </View>
          <View style={styles.callBadge}><Text style={styles.callBadgeText}>CALL</Text></View>
        </Pressable>

        {product.description ? <View style={styles.section}><Text style={styles.sectionTitle}>About this style</Text><Text style={styles.body}>{product.description}</Text></View> : null}
        {related.length ? <View style={styles.relatedSection}><Text style={styles.sectionTitle}>You may also like</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.relatedRail}>{related.map((candidate) => {
          const source = productImageSource(candidate.images[0] || candidate.image);
          return <Pressable key={candidate.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/product/[productId]', params: { productId: candidate.id } })} style={styles.relatedCard}>
            <View style={styles.relatedImageWrap}>{source ? <CatalogProductImage source={source} style={styles.relatedImage} /> : <View style={styles.imageFallback}><Text style={styles.fallbackLetter}>{candidate.brand?.slice(0, 1) || 'F'}</Text></View>}</View>
            <Text numberOfLines={1} style={styles.relatedBrand}>{candidate.brand || candidate.category}</Text>
            <Text numberOfLines={2} style={styles.relatedName}>{candidate.name}</Text>
            <Text style={styles.relatedPrice}>₹{Math.round(candidate.price || candidate.netRate || 0).toLocaleString('en-IN')} / pair</Text>
            <Text style={styles.body}>1 set = 6 pairs</Text>
          </Pressable>;
        })}</ScrollView></View> : null}
      </View>
    </ScrollView>
    <View style={[styles.bottomAction, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <View style={styles.actionPrice}><Text style={styles.actionPairCount}>{chosenSets * pairsPerSet} pairs</Text><Text style={styles.actionTotal}>₹{Math.round(chosenSets * pairsPerSet * unitPrice).toLocaleString('en-IN')}</Text></View>
      {cartConfirmation?.productId === productId ? <View style={styles.addConfirmation} accessibilityLabel={`${cartConfirmation.pairs} pairs added to your cart`}>
        <View style={styles.confirmationCopy}><Check size={17} color={Brand.colors.success} strokeWidth={2.5} /><Text style={styles.confirmationLabel}>{cartConfirmation.pairs} pairs added</Text></View>
        <Pressable accessibilityRole="button" onPress={() => router.push('/cart')} style={styles.viewCartAction}><Text style={styles.viewCartLabel}>View cart</Text><ChevronRight size={15} color={Brand.colors.primary} /></Pressable>
      </View> : null}
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: unitPrice <= 0 || !selectedSetAvailable }} disabled={unitPrice <= 0 || !selectedSetAvailable} onPress={addSelectedToCart} style={[styles.addButton, cartConfirmation?.productId === productId && styles.addButtonSuccess, (unitPrice <= 0 || !selectedSetAvailable) && styles.disabled]}>
        {cartConfirmation?.productId === productId ? <Check size={18} color="#FFFFFF" strokeWidth={2.7} /> : <ShoppingCart size={17} color="#101B5A" />}
        <Text style={[styles.addButtonLabel, cartConfirmation?.productId === productId && styles.addButtonLabelSuccess]}>{unitPrice <= 0 ? 'Price unavailable' : !selectedSetAvailable ? 'Sold out' : cartConfirmation?.productId === productId ? 'Added to Cart' : 'Add to Cart'}</Text>
      </Pressable>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.colors.canvas },
  centered: { alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 26 },
  stateTitle: { color: '#101B5A', fontSize: 20, fontWeight: '800', textAlign: 'center' },
  stateCopy: { color: '#69738A', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  stateBack: { marginTop: 8, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 14, backgroundColor: '#F0F5FF' },
  pressed: { opacity: 0.72 },
  retryButton: { paddingHorizontal: 17, paddingVertical: 11, borderRadius: 13, backgroundColor: '#101B5A' },
  retryLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  topBar: { minHeight: 58, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, backgroundColor: 'transparent' },
  backButton: { minWidth: 70, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 },
  backLabel: { color: '#101B5A', fontSize: 12, fontWeight: '700' },
  topBarLabel: { color: '#69738A', fontSize: 9, fontWeight: '900', letterSpacing: 1.4 },
  supportCallIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: Brand.colors.surface, alignItems: 'center', justifyContent: 'center' },
  heroImageWrap: { height: 280, marginHorizontal: 16, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: Brand.radius.hero, backgroundColor: '#FFFFFF' },
  heroImage: { width: '100%', height: '100%' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  fallbackLetter: { color: Brand.colors.secondary, fontSize: 34, fontWeight: '700' },
  demandPill: { position: 'absolute', left: 16, bottom: 16, paddingHorizontal: 13, paddingVertical: 9, borderRadius: Brand.radius.pill, backgroundColor: Brand.colors.primary },
  demandPillText: { color: '#FFFFFF', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  soldOutPill: { backgroundColor: '#A32A35' },
  stockUnavailable: { color: '#A32A35', fontWeight: '700' },
  content: { gap: 15, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 18 },
  eyebrow: { color: '#69738A', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { marginTop: -11, color: Brand.colors.ink, fontSize: 29, lineHeight: 35, fontWeight: '700', letterSpacing: -0.65 },
  article: { color: Brand.colors.secondary, fontSize: 11, fontWeight: '600', letterSpacing: 0.4 },
  factsRow: { flexDirection: 'row', gap: 8 },
  fact: { flex: 1, minWidth: 0, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 15, backgroundColor: '#FFFFFF' },
  factLabel: { color: Brand.colors.secondary, fontSize: 8, fontWeight: '800', letterSpacing: 0.7 },
  factValue: { marginTop: 3, color: '#101B5A', fontSize: 11, fontWeight: '800' },
  pricePanel: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 19, borderRadius: 24, backgroundColor: '#FFFFFF' },
  priceLabel: { color: Brand.colors.secondary, fontSize: 10, fontWeight: '600', letterSpacing: 0.3 },
  wholesalePrice: { marginTop: 4, color: '#101B5A', fontSize: 24, fontWeight: '900' },
  mrpBlock: { alignItems: 'flex-end' },
  mrpPrice: { marginTop: 4, color: '#88847C', fontSize: 18, fontWeight: '700', textDecorationLine: 'line-through' },
  marginNote: { marginTop: 2, color: Brand.colors.success, fontSize: 11, fontWeight: '700' },
  sectionHeadingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  sizeGuide: { color: Brand.colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  noSizes: { padding: 15, borderRadius: 18, backgroundColor: '#FFFFFF', gap: 5 },
  section: { gap: 6 },
  sectionTitle: { color: '#101B5A', fontSize: 14, fontWeight: '800' },
  body: { color: '#69738A', fontSize: 12, lineHeight: 18 },
  prebook: { color: '#9B5B1E', fontSize: 11, fontWeight: '700' },
  offerCard: { padding: 17, borderRadius: 22, backgroundColor: Brand.colors.tint, gap: 6 },
  offerLabel: { color: Brand.colors.primary, fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },
  offerTitle: { color: '#101B5A', fontSize: 13, fontWeight: '800' },
  offerMeta: { color: Brand.colors.secondary, fontSize: 11, fontWeight: '600' },
  offerImage: { width: 50, height: 50, marginTop: 4 },
  sizeList: { gap: 10, marginTop: 8 },
  sizeOption: { padding: 14, borderRadius: 18, borderWidth: 1, borderColor: Brand.colors.line, backgroundColor: '#FFFFFF', gap: 7 },
  sizeOptionSelected: { borderColor: Brand.colors.primary, backgroundColor: '#F7F8FF' },
  sizeOptionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sizeOptionName: { color: '#101B5A', fontSize: 13, fontWeight: '800' },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: Brand.colors.line, alignItems: 'center', justifyContent: 'center' },
  radioSelected: { borderColor: Brand.colors.primary },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: Brand.colors.primary },
  sizeListText: { color: '#69738A', fontSize: 12, fontWeight: '600' },
  sizeDescription: { color: Brand.colors.secondary, fontSize: 11 },
  quantityPanel: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: 16, borderRadius: 22, backgroundColor: '#FFFFFF' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: Brand.radius.pill, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: Brand.colors.tint },
  stepButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  stepValue: { color: '#101B5A', fontSize: 13, fontWeight: '800', minWidth: 50, textAlign: 'center' },
  disabled: { opacity: 0.4 },
  supportBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 16, borderRadius: 22, backgroundColor: '#FFFFFF' },
  supportError: { marginHorizontal: 20, marginBottom: 10, color: '#8D4538', fontSize: 12, lineHeight: 17 },
  supportLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  supportTitle: { color: '#101B5A', fontSize: 12, fontWeight: '800' },
  supportNumber: { marginTop: 2, color: '#69738A', fontSize: 11, fontWeight: '600' },
  callBadge: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: Brand.radius.pill, backgroundColor: Brand.colors.primary },
  callBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  relatedSection: { marginTop: 8, gap: 10 },
  relatedRail: { gap: 12 },
  relatedCard: { width: 154, padding: 12, borderRadius: 22, backgroundColor: '#FFFFFF' },
  relatedImageWrap: { height: 100, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderRadius: 16, marginBottom: 8 },
  relatedImage: { width: '100%', height: '100%' },
  relatedBrand: { color: Brand.colors.secondary, fontSize: 10, fontWeight: '600' },
  relatedName: { color: '#101B5A', fontSize: 11, fontWeight: '700', minHeight: 28 },
  relatedPrice: { marginTop: 4, color: '#101B5A', fontSize: 12, fontWeight: '800' },
  bottomAction: { position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 16, paddingTop: 10, gap: 8 },
  addConfirmation: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 13, borderRadius: 14, backgroundColor: '#EFF8F2' },
  confirmationCopy: { minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  confirmationLabel: { color: '#246344', fontSize: 12, fontWeight: '800' },
  viewCartAction: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 1, paddingLeft: 8 },
  viewCartLabel: { color: Brand.colors.primary, fontSize: 11, fontWeight: '800' },
  actionPrice: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 3 },
  actionPairCount: { color: Brand.colors.secondary, fontSize: 11, fontWeight: '700' },
  actionTotal: { color: '#101B5A', fontSize: 16, fontWeight: '900' },
  addButton: { width: '100%', minHeight: 49, flexDirection: 'row', gap: 7, borderRadius: Brand.radius.pill, backgroundColor: '#F5C542', alignItems: 'center', justifyContent: 'center' },
  addButtonSuccess: { backgroundColor: Brand.colors.success },
  addButtonLabel: { color: '#101B5A', fontSize: 13, fontWeight: '800' },
  addButtonLabelSuccess: { color: '#FFFFFF' },
});
