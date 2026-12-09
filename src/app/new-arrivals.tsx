import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand } from '@/constants/theme';
import { useCatalog } from '@/components/catalog-provider';
import { CatalogProductImage, ProductGridSkeleton } from '@/components/catalog-skeleton';
import { LocalizedText as Text } from '@/components/localized-text';
import { isProductVisible, productImageSource, type Product } from '@/lib/catalog';
import { recordUserInteraction } from '@/lib/user-activity';

export default function NewArrivalsScreen() {
  const insets = useSafeAreaInsets();
  const { products, loading, loadingMore, hasMore, error, retry, loadMore } = useCatalog();
  const { width } = useWindowDimensions();
  const sortedProducts = useMemo(() => products.filter(isProductVisible).sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0)), [products]);
  const cardWidth = Math.max(140, (width - 48) / 2);

  useEffect(() => {
    if (loading || loadingMore || !hasMore || error || sortedProducts.length >= 8 || products.length >= 120) return;
    void loadMore();
  }, [error, hasMore, loadMore, loading, loadingMore, products.length, sortedProducts.length]);

  useEffect(() => {
    recordUserInteraction({ action: 'screen.open', targetType: 'screen', targetId: 'new-arrivals', route: '/new-arrivals' });
  }, []);

  const header = <View style={styles.header}>
    <View style={styles.topline}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={styles.backButton}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor="#182652" size={19} />
      </Pressable>
      <Text style={styles.eyebrow}>Latest collection</Text>
      <View style={styles.backButtonSpacer} />
    </View>
    <Text style={styles.title}>New Arrivals</Text>
    <Text style={styles.subtitle}>Fresh footwear styles for your store.</Text>
    {sortedProducts.length ? <Text style={styles.count}>{sortedProducts.length.toLocaleString('en-IN')} styles in the latest collection</Text> : null}
  </View>;

  const empty = loading ? <ProductGridSkeleton /> : error && !products.length ? <View style={styles.loadingState}>
    <Text style={styles.emptyTitle}>New arrivals could not load</Text><Text style={styles.emptyBody}>{error}</Text>
    <Pressable onPress={retry} style={styles.retryButton}><Text style={styles.retryLabel}>Try again</Text></Pressable>
  </View> : !sortedProducts.length ? <View style={styles.loadingState}><Text style={styles.emptyTitle}>New styles are on the way</Text><Text style={styles.emptyBody}>Recently added catalog styles will appear here.</Text></View> : null;

  return <View style={styles.screen}>
    <StatusBar style="dark" />
    <FlatList
      data={sortedProducts}
      keyExtractor={(product) => product.id}
      numColumns={2}
      columnWrapperStyle={styles.productRow}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[styles.listContent, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 105 }]}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      showsVerticalScrollIndicator={false}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      onEndReached={() => { if (hasMore && !loadingMore) void loadMore(); }}
      onEndReachedThreshold={1.2}
      ListFooterComponent={loadingMore ? <ProductGridSkeleton rows={1} /> : null}
      renderItem={({ item }) => <ArrivalCard product={item} width={cardWidth} />}
    />
  </View>;
}

function ArrivalCard({ product, width }: { product: Product; width: number }) {
  const image = productImageSource(product.images[0] || product.image);
  return <Pressable accessibilityRole="button" accessibilityLabel={`View ${product.brand} ${product.name}`} onPress={() => { recordUserInteraction({ action: 'product.open', targetType: 'product', targetId: product.id, route: '/product/[productId]' }); router.push({ pathname: '/product/[productId]', params: { productId: product.id } }); }} style={({ pressed }) => [styles.productCard, { width }, pressed && styles.pressed]}>
    <View style={styles.productImageWrap}>
      {image ? <CatalogProductImage source={image} style={StyleSheet.absoluteFill} /> : <View style={styles.imageFallback}><SymbolView name={{ ios: 'shoe', android: 'checkroom', web: 'checkroom' }} tintColor="#8390AA" size={34} /></View>}
      <View style={styles.newBadge}><Text style={styles.newBadgeText}>NEW</Text></View>
    </View>
    <View style={styles.productCopy}>
      <Text numberOfLines={1} style={styles.brand}>{product.brand || product.category}</Text>
      <Text numberOfLines={2} style={styles.productName}>{product.name}</Text>
      <Text style={styles.price}>₹{Math.round(product.price || product.netRate || 0).toLocaleString('en-IN')} <Text style={styles.priceUnit}>/ pair</Text></Text>
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.colors.canvas },
  listContent: { alignSelf: 'center', width: '100%', maxWidth: 780, paddingHorizontal: 20, gap: 16 },
  header: { gap: 9, paddingBottom: 8 },
  topline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: Brand.colors.surface },
  backButtonSpacer: { width: 38, height: 38 },
  eyebrow: { color: Brand.colors.secondary, fontSize: 12, fontWeight: '600', letterSpacing: 0 },
  title: { color: Brand.colors.ink, fontSize: 33, lineHeight: 39, fontWeight: '700', letterSpacing: -1 },
  subtitle: { color: Brand.colors.secondary, fontSize: 14, lineHeight: 21 },
  count: { marginTop: 2, color: Brand.colors.primary, fontSize: 12, fontWeight: '600' },
  productRow: { gap: 14, alignItems: 'stretch' },
  productCard: { overflow: 'hidden', marginBottom: 4, borderRadius: Brand.radius.card, backgroundColor: Brand.colors.surface },
  pressed: { opacity: 0.78 },
  productImageWrap: { aspectRatio: 0.94, overflow: 'hidden', borderRadius: Brand.radius.card, backgroundColor: Brand.colors.surface },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  newBadge: { position: 'absolute', top: 12, left: 12, paddingHorizontal: 11, paddingVertical: 7, borderRadius: Brand.radius.pill, backgroundColor: Brand.colors.tint },
  newBadgeText: { color: Brand.colors.primary, fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },
  productCopy: { gap: 6, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 16 },
  brand: { color: Brand.colors.secondary, fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },
  productName: { minHeight: 38, color: Brand.colors.ink, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  price: { color: Brand.colors.ink, fontSize: 16, fontWeight: '800' },
  priceUnit: { color: Brand.colors.secondary, fontSize: 10, fontWeight: '500' },
  loadingState: { alignItems: 'center', gap: 8, paddingHorizontal: 22, paddingVertical: 44 },
  emptyTitle: { color: Brand.colors.ink, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  emptyBody: { color: Brand.colors.secondary, fontSize: 13, lineHeight: 20, textAlign: 'center' },
  retryButton: { marginTop: 6, paddingHorizontal: 20, paddingVertical: 12, borderRadius: Brand.radius.pill, backgroundColor: Brand.colors.primary },
  retryLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
});
