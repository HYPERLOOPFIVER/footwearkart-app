import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog } from '@/components/catalog-provider';
import { CatalogProductImage, ProductGridSkeleton } from '@/components/catalog-skeleton';
import { LocalizedText as Text } from '@/components/localized-text';
import { Brand } from '@/constants/theme';
import { isProductVisible, productImageSource, productIsSoldOut, productStockSummary, type Product } from '@/lib/catalog';
import { productDemandSignal } from '@/lib/product-ranking';
import { recordUserInteraction } from '@/lib/user-activity';

export default function TrendingViralScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { products, curatedProducts, curatedLoading, config, loading, error, retry } = useCatalog();
  const curatedById = useMemo(() => {
    const map = new Map<string, Product>();
    [...curatedProducts, ...products].forEach((product) => map.set(product.id, product));
    return map;
  }, [curatedProducts, products]);
  const productIds = useMemo(() => config?.trendingProductIds ?? [], [config?.trendingProductIds]);
  const trendingProducts = useMemo(() => productIds.flatMap((id) => {
    const product = curatedById.get(id);
    return product && isProductVisible(product) ? [product] : [];
  }), [curatedById, productIds]);
  const waitingForCuratedProducts = productIds.length > 0 && curatedLoading && trendingProducts.length === 0;
  const cardWidth = Math.max(140, (Math.min(width, 780) - 48) / 2);

  useEffect(() => {
    recordUserInteraction({ action: 'screen.open', targetType: 'screen', targetId: 'trending-viral', route: '/trending-viral' });
  }, []);

  const header = <View style={styles.header}>
    <View style={styles.topline}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor={Brand.colors.ink} size={18} />
      </Pressable>
      <Text style={styles.eyebrow}>FOOTWEARKART CURATION</Text>
      <View style={styles.backSpacer} />
    </View>
    <Text style={styles.title}>Trending viral products</Text>
    <Text style={styles.subtitle}>Fast-moving footwear selected for your store and the customers asking for it.</Text>
    <View style={styles.curatedNote}>
      <SymbolView name={{ ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' }} tintColor={Brand.colors.primary} size={18} />
      <Text style={styles.curatedLabel}>Curated by the FootwearKart team</Text>
      <Text style={styles.count}>{trendingProducts.length}</Text>
    </View>
    <View style={styles.resultsRow}>
      <Text style={styles.resultsTitle}>Trending now</Text>
      <Text style={styles.resultsCount}>{trendingProducts.length} styles</Text>
    </View>
  </View>;

  const empty = waitingForCuratedProducts || (loading && !products.length) ? <ProductGridSkeleton rows={2} />
    : error && !products.length ? <View style={styles.empty}><Text style={styles.emptyTitle}>Trending products could not load</Text><Text style={styles.emptyBody}>{error}</Text><Pressable accessibilityRole="button" onPress={retry} style={styles.retryButton}><Text style={styles.retryText}>Try again</Text></Pressable></View>
      : <View style={styles.empty}><Text style={styles.emptyTitle}>Trending picks are being prepared</Text><Text style={styles.emptyBody}>Our team is selecting high-demand footwear for retailers. Check back soon.</Text></View>;

  return <View style={styles.screen}>
    <StatusBar style="dark" />
    <FlatList
      data={trendingProducts}
      keyExtractor={(item) => item.id}
      numColumns={2}
      columnWrapperStyle={styles.productRow}
      contentContainerStyle={[styles.listContent, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 100 }]}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      showsVerticalScrollIndicator={false}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      renderItem={({ item, index }) => <TrendingProductCard product={item} rank={index + 1} width={cardWidth} />}
    />
  </View>;
}

function TrendingProductCard({ product, rank, width }: { product: Product; rank: number; width: number }) {
  const image = productImageSource(product.images[0] || product.image);
  const price = product.price || product.netRate || 0;
  return <Pressable accessibilityRole="button" accessibilityLabel={`View trending ${product.brand} ${product.name}`} onPress={() => {
    recordUserInteraction({ action: 'product.open', targetType: 'product', targetId: product.id, route: '/product/[productId]' });
    router.push({ pathname: '/product/[productId]', params: { productId: product.id } });
  }} style={({ pressed }) => [styles.productCard, { width }, pressed && styles.pressed]}>
    <View style={styles.productImageWrap}>
      {image ? <CatalogProductImage source={image} style={StyleSheet.absoluteFill} /> : <View style={styles.imageFallback}><SymbolView name={{ ios: 'shoe', android: 'checkroom', web: 'checkroom' }} tintColor={Brand.colors.secondary} size={34} /></View>}
      <View style={styles.rankBadge}><Text style={styles.rankText}>#{rank}</Text></View>
      {productIsSoldOut(product) ? <View style={styles.stockBadge}><Text style={styles.soldText}>Sold out</Text></View> : product.inventoryTracked ? <View style={styles.stockBadge}><Text style={styles.stockText}>{productStockSummary(product)}</Text></View> : null}
    </View>
    <View style={styles.productCopy}>
      <Text numberOfLines={1} style={styles.brand}>{product.brand || product.category}</Text>
      <Text numberOfLines={2} style={styles.productName}>{product.name}</Text>
      <Text style={styles.signal}>{productDemandSignal(product)}</Text>
      <Text style={styles.price}>₹{Math.round(price).toLocaleString('en-IN')} <Text style={styles.priceUnit}>/ pair</Text></Text>
      <Text style={styles.moq}>MOQ {product.moq || 6} pairs</Text>
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.colors.canvas },
  listContent: { alignSelf: 'center', width: '100%', maxWidth: 780, paddingHorizontal: 18, gap: 14 },
  header: { gap: 12, paddingBottom: 5 },
  topline: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: '#F1F6FF' },
  backSpacer: { width: 38 },
  eyebrow: { color: Brand.colors.primary, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  title: { color: Brand.colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.65 },
  subtitle: { marginTop: -4, color: Brand.colors.secondary, fontSize: 13, lineHeight: 19 },
  curatedNote: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 13, borderRadius: 14, backgroundColor: '#F1F6FF', borderWidth: 1, borderColor: '#E1EBFA' },
  curatedLabel: { flex: 1, color: Brand.colors.ink, fontSize: 12, fontWeight: '600' },
  count: { color: Brand.colors.primary, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  resultsRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingTop: 2 },
  resultsTitle: { color: Brand.colors.ink, fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  resultsCount: { color: Brand.colors.secondary, fontSize: 11 },
  productRow: { gap: 14, alignItems: 'stretch' },
  productCard: { overflow: 'hidden', marginBottom: 4, borderRadius: 16, backgroundColor: Brand.colors.surface, borderWidth: 1, borderColor: '#E7EDF7' },
  pressed: { opacity: 0.78 },
  productImageWrap: { aspectRatio: 0.96, overflow: 'hidden', borderRadius: 14, backgroundColor: '#F7FAFF' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  rankBadge: { position: 'absolute', top: 9, left: 9, minWidth: 27, minHeight: 27, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7, borderRadius: 14, backgroundColor: '#1769D2' },
  rankText: { color: '#FFFFFF', fontSize: 9, fontWeight: '700' },
  stockBadge: { position: 'absolute', right: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.96)', borderWidth: 1, borderColor: '#E1EBFA' },
  stockText: { color: Brand.colors.primary, fontSize: 8, fontWeight: '600' },
  soldText: { color: Brand.colors.danger, fontSize: 8, fontWeight: '800' },
  productCopy: { gap: 5, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 13 },
  brand: { color: Brand.colors.secondary, fontSize: 9, fontWeight: '600', letterSpacing: 0.2 },
  productName: { minHeight: 36, color: Brand.colors.ink, fontSize: 12, lineHeight: 17, fontWeight: '600' },
  signal: { color: Brand.colors.primary, fontSize: 9, fontWeight: '600' },
  price: { marginTop: 2, color: Brand.colors.ink, fontSize: 15, fontWeight: '700' },
  priceUnit: { color: Brand.colors.secondary, fontSize: 10, fontWeight: '500' },
  moq: { color: Brand.colors.secondary, fontSize: 9 },
  empty: { alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingVertical: 44 },
  emptyTitle: { color: Brand.colors.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyBody: { color: Brand.colors.secondary, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  retryButton: { marginTop: 5, paddingHorizontal: 17, paddingVertical: 10, borderRadius: 14, backgroundColor: Brand.colors.primary },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
});
