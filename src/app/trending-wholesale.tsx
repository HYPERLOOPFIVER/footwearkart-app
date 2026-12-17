import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog } from '@/components/catalog-provider';
import { CatalogProductImage, ProductGridSkeleton } from '@/components/catalog-skeleton';
import { Brand } from '@/constants/theme';
import { LocalizedText as Text } from '@/components/localized-text';
import { isProductVisible, productImageSource, productIsSoldOut, productMatchesCategory, productStockSummary, type Product } from '@/lib/catalog';
import { productDemandSignal, rankTrendingProducts } from '@/lib/product-ranking';
import { recordUserInteraction } from '@/lib/user-activity';

export default function TrendingWholesaleScreen() {
  const insets = useSafeAreaInsets();
  const { products, categories, loading, error, retry, loadMore, loadingMore, hasMore } = useCatalog();
  const { width } = useWindowDimensions();
  const [category, setCategory] = useState('All');
  const rankedProducts = useMemo(() => rankTrendingProducts(products)
    .filter((product) => category === 'All' || productMatchesCategory(product, category)), [category, products]);
  useEffect(() => {
    if (loading || loadingMore || !hasMore || error || rankedProducts.length >= 8 || products.length >= 120) return;
    void loadMore();
  }, [error, hasMore, loadMore, loading, loadingMore, products.length, rankedProducts.length]);
  const cardWidth = Math.max(140, (Math.min(width, 780) - 48) / 2);
  const signalCount = useMemo(() => products.filter((product) => isProductVisible(product) && !productIsSoldOut(product) && (product.fastMoving || Boolean(product.demandRank) || product.unitsSold > 0)).length, [products]);

  useEffect(() => {
    recordUserInteraction({ action: 'screen.open', targetType: 'screen', targetId: 'trending-wholesale', route: '/trending-wholesale' });
  }, []);

  const header = <View style={styles.header}>
    <View style={styles.topline}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor={palette.ink} size={18} />
      </Pressable>
      <Text style={styles.eyebrow}>Trending in wholesale</Text>
      <View style={styles.backSpacer} />
    </View>
    <Text style={styles.title}>High-demand wholesale</Text>
    <Text style={styles.subtitle}>High-demand styles, ranked from the live catalogue.</Text>

    <View style={styles.methodCard}>
      <View style={styles.methodIcon}><SymbolView name={{ ios: 'chart.line.uptrend.xyaxis', android: 'trending_up', web: 'trending_up' }} tintColor={palette.forest} size={18} /></View>
      <View style={styles.methodCopy}>
        <Text style={styles.methodTitle}>How this list is ranked</Text>
        <Text style={styles.methodBody}>Ranked by catalogue demand rank, fast-moving status and recorded sales volume. Styles without demand data and sold-out styles are left out.</Text>
      </View>
      <Text style={styles.methodCount}>{signalCount}</Text>
    </View>

    {categories.length ? <View style={styles.categorySection}>
      <Text style={styles.filterLabel}>Shop by category</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRail}>
        {['All', ...categories].map((item) => {
          const selected = item === category;
          return <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { recordUserInteraction({ action: 'category.filter', targetType: 'category', targetId: item, route: '/trending-wholesale' }); setCategory(item); }} style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}>
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{item}</Text>
          </Pressable>;
        })}
      </ScrollView>
    </View> : null}
    <View style={styles.resultsRow}><Text style={styles.resultsTitle}>{category === 'All' ? 'In-demand styles' : category}</Text><Text style={styles.resultsCount}>{rankedProducts.length} styles</Text></View>
  </View>;

  const empty = loading ? <ProductGridSkeleton />
    : error && !products.length ? <View style={styles.empty}><Text style={styles.emptyTitle}>Trending styles could not load</Text><Text style={styles.emptyBody}>{error}</Text><Pressable accessibilityRole="button" onPress={retry} style={styles.retryButton}><Text style={styles.retryText}>Try again</Text></Pressable></View>
      : <View style={styles.empty}><Text style={styles.emptyTitle}>No in-stock high-demand styles</Text><Text style={styles.emptyBody}>New demand signals will appear here when the catalogue has available styles.</Text></View>;

  return <View style={styles.screen}>
    <StatusBar style="dark" />
    <FlatList
      data={rankedProducts}
      keyExtractor={(item) => item.id}
      numColumns={2}
      columnWrapperStyle={styles.productRow}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[styles.listContent, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 100 }]}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      showsVerticalScrollIndicator={false}
      onEndReached={() => { if (hasMore && !loadingMore) void loadMore(); }}
      onEndReachedThreshold={1.2}
      ListFooterComponent={loadingMore ? <ProductGridSkeleton rows={1} /> : error && rankedProducts.length ? <Text style={styles.inlineError}>{error}</Text> : null}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      renderItem={({ item, index }) => <TrendingCard product={item} rank={index + 1} width={cardWidth} />}
    />
  </View>;
}

function TrendingCard({ product, rank, width }: { product: Product; rank: number; width: number }) {
  const image = productImageSource(product.images[0] || product.image);
  const price = product.price || product.netRate || 0;
  return <Pressable accessibilityRole="button" accessibilityLabel={`View trending ${product.brand} ${product.name}`} onPress={() => { recordUserInteraction({ action: 'product.open', targetType: 'product', targetId: product.id, route: '/product/[productId]' }); router.push({ pathname: '/product/[productId]', params: { productId: product.id } }); }} style={({ pressed }) => [styles.productCard, { width }, pressed && styles.pressed]}>
    <View style={styles.productImageWrap}>
      {image ? <CatalogProductImage source={image} style={StyleSheet.absoluteFill} /> : <View style={styles.imageFallback}><SymbolView name={{ ios: 'shoe', android: 'checkroom', web: 'checkroom' }} tintColor={palette.muted} size={34} /></View>}
      <View style={styles.rankBadge}><Text style={styles.rankText}>#{rank}</Text></View>
      {product.inventoryTracked ? <View style={styles.stockBadge}><Text style={styles.stockText}>{productStockSummary(product)}</Text></View> : null}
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

const palette = { ink: Brand.colors.ink, forest: Brand.colors.primary, muted: Brand.colors.secondary, paper: Brand.colors.canvas, surface: Brand.colors.surface, line: Brand.colors.line, tint: Brand.colors.tint, gold: Brand.colors.warning };
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.paper },
  listContent: { alignSelf: 'center', width: '100%', maxWidth: 780, paddingHorizontal: 18, gap: 14 },
  header: { gap: 12, paddingBottom: 5 },
  topline: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: '#F1F6FF' },
  backSpacer: { width: 38 },
  eyebrow: { color: palette.forest, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  title: { color: palette.ink, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.65 },
  subtitle: { marginTop: -4, color: palette.muted, fontSize: 13, lineHeight: 19 },
  methodCard: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13, borderRadius: 14, backgroundColor: '#F1F6FF', borderWidth: 1, borderColor: '#E1EBFA' },
  methodIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#FFFFFF' },
  methodCopy: { flex: 1, gap: 3 },
  methodTitle: { color: palette.ink, fontSize: 12, fontWeight: '600' },
  methodBody: { color: palette.muted, fontSize: 10, lineHeight: 15 },
  methodCount: { color: palette.forest, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  categorySection: { gap: 8 },
  filterLabel: { color: palette.muted, fontSize: 12, fontWeight: '600', letterSpacing: 0 },
  chipRail: { gap: 7, paddingRight: 16 },
  chip: { minHeight: 35, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: '#E2E9F4' },
  chipSelected: { borderColor: palette.forest, backgroundColor: palette.forest },
  chipText: { color: palette.ink, fontSize: 11, fontWeight: '600' },
  chipTextSelected: { color: palette.surface },
  resultsRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingTop: 2 },
  resultsTitle: { color: palette.ink, fontSize: 17, fontWeight: '700', letterSpacing: -0.2 },
  resultsCount: { color: palette.muted, fontSize: 11 },
  productRow: { gap: 14, alignItems: 'stretch' },
  productCard: { overflow: 'hidden', marginBottom: 4, borderRadius: 16, backgroundColor: palette.surface, borderWidth: 1, borderColor: '#E7EDF7' },
  pressed: { opacity: 0.78 },
  productImageWrap: { aspectRatio: 0.96, overflow: 'hidden', borderRadius: 14, backgroundColor: '#F7FAFF' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  rankBadge: { position: 'absolute', top: 9, left: 9, minWidth: 27, minHeight: 27, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7, borderRadius: 14, backgroundColor: '#1769D2' },
  rankText: { color: palette.surface, fontSize: 9, fontWeight: '700' },
  stockBadge: { position: 'absolute', right: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.96)', borderWidth: 1, borderColor: '#E1EBFA' },
  stockText: { color: palette.forest, fontSize: 8, fontWeight: '600' },
  productCopy: { gap: 5, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 13 },
  brand: { color: palette.muted, fontSize: 9, fontWeight: '600', letterSpacing: 0.2 },
  productName: { minHeight: 36, color: palette.ink, fontSize: 12, lineHeight: 17, fontWeight: '600' },
  signal: { color: palette.forest, fontSize: 10, fontWeight: '600' },
  price: { marginTop: 2, color: palette.ink, fontSize: 15, fontWeight: '700' },
  priceUnit: { color: palette.muted, fontSize: 10, fontWeight: '500' },
  moq: { color: palette.muted, fontSize: 9 },
  empty: { alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingVertical: 44 },
  emptyTitle: { color: palette.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyBody: { color: palette.muted, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  loadingMore: { paddingVertical: 15, color: palette.muted, fontSize: 11, textAlign: 'center' },
  inlineError: { paddingVertical: 12, color: '#9D3429', fontSize: 11, textAlign: 'center' },
  retryButton: { marginTop: 5, paddingHorizontal: 17, paddingVertical: 10, borderRadius: 14, backgroundColor: palette.forest },
  retryText: { color: palette.surface, fontSize: 12, fontWeight: '700' },
});
