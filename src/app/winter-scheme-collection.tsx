import { router } from 'expo-router';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LocalizedText as Text } from '@/components/localized-text';
import { useCatalog } from '@/components/catalog-provider';
import { CatalogProductImage, ProductGridSkeleton } from '@/components/catalog-skeleton';
import { Brand } from '@/constants/theme';
import { isProductVisible, productImageSource, productMatchesCategory, type Product } from '@/lib/catalog';
import { recordUserInteraction } from '@/lib/user-activity';

const WINTER_FOOTWEAR = /boot|sneaker|trainer|running shoe|sports shoe|formal shoe|casual shoe|school shoe|closed shoe|loafer|clog/i;
const WINTER_PICKS = 'Winter picks';
const ALL_FOOTWEAR = 'All footwear';

export default function WinterSchemeCollectionScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { products, curatedProducts, categories, loading, loadingMore, hasMore, error, retry, loadMore } = useCatalog();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(WINTER_PICKS);
  const [sortBy, setSortBy] = useState<'latest' | 'popular' | 'price-low' | 'price-high'>('latest');
  const [showFilters, setShowFilters] = useState(false);
  const allProducts = useMemo(() => {
    const unique = new Map<string, Product>();
    [...curatedProducts, ...products].filter(isProductVisible).forEach((product) => unique.set(product.id, product));
    return [...unique.values()];
  }, [curatedProducts, products]);
  const winterProducts = useMemo(() => allProducts.filter((product) => WINTER_FOOTWEAR.test(`${product.name} ${product.category}`)), [allProducts]);
  const categoryItems = useMemo(() => {
    const categoryNames = [...new Set([...categories, ...allProducts.map((product) => product.category)].filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));
    const makeItem = (name: string, items: Product[]) => ({ name, image: items.find((product) => productMatchesCategory(product, name)) || items[0] });
    return [makeItem(WINTER_PICKS, winterProducts), makeItem(ALL_FOOTWEAR, allProducts), ...categoryNames.map((name) => makeItem(name, allProducts))];
  }, [allProducts, categories, winterProducts]);
  const visibleProducts = useMemo(() => {
    const source = selectedCategory === WINTER_PICKS ? winterProducts
      : selectedCategory === ALL_FOOTWEAR ? allProducts
        : allProducts.filter((product) => productMatchesCategory(product, selectedCategory));
    const term = search.trim().toLocaleLowerCase();
    return source.filter((product) => !term || `${product.brand} ${product.name} ${product.category} ${product.subcategory} ${product.articleNumber ?? ''}`.toLocaleLowerCase().includes(term))
      .sort((a, b) => sortBy === 'price-low' ? (a.price || a.netRate || 0) - (b.price || b.netRate || 0)
        : sortBy === 'price-high' ? (b.price || b.netRate || 0) - (a.price || a.netRate || 0)
          : sortBy === 'popular' ? Number(b.fastMoving) - Number(a.fastMoving) || (a.demandRank || Number.MAX_SAFE_INTEGER) - (b.demandRank || Number.MAX_SAFE_INTEGER)
            : (b.createdAt ?? 0) - (a.createdAt ?? 0));
  }, [allProducts, search, selectedCategory, sortBy, winterProducts]);
  const cardWidth = Math.max(140, (width - 54) / 2);

  useEffect(() => {
    recordUserInteraction({ action: 'screen.open', targetType: 'screen', targetId: 'winter-scheme-collection', route: '/winter-scheme-collection' });
  }, []);

  useEffect(() => {
    if (loading || loadingMore || !hasMore || error || winterProducts.length >= 8 || products.length >= 120) return;
    void loadMore();
  }, [error, hasMore, loadMore, loading, loadingMore, products.length, winterProducts.length]);

  const header = <View style={styles.header}>
    <View style={styles.topline}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back to scheme" onPress={() => router.back()} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor={Brand.colors.ink} size={17} />
      </Pressable>
      <Text style={styles.eyebrow}>WINTER SCHEME</Text>
      <View style={styles.backSpacer} />
    </View>
    <Text style={styles.title}>Winter footwear</Text>
    <Text style={styles.subtitle}>Find the right styles for your store.</Text>
    <View style={styles.searchRow}>
      <View style={styles.searchBox}>
        <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} tintColor={Brand.colors.secondary} size={17} />
        <TextInput accessibilityLabel="Search winter footwear" autoCapitalize="none" clearButtonMode="while-editing" onChangeText={setSearch} placeholder="Search styles, brands..." placeholderTextColor={Brand.colors.secondary} returnKeyType="search" style={styles.searchInput} value={search} />
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: showFilters }} onPress={() => setShowFilters((value) => !value)} style={({ pressed }) => [styles.filterButton, showFilters && styles.filterButtonSelected, pressed && styles.pressed]}>
        <SymbolView name={{ ios: 'slider.horizontal.3', android: 'tune', web: 'tune' }} tintColor={showFilters ? '#FFFFFF' : Brand.colors.ink} size={17} />
        <Text style={[styles.filterButtonText, showFilters && styles.filterButtonTextSelected]}>Filter</Text>
      </Pressable>
    </View>
    <View style={styles.categorySection}>
      <Text style={styles.categoryHeading}>Footwear categories</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRail}>
        {categoryItems.map((item) => <Pressable key={item.name} accessibilityRole="button" accessibilityState={{ selected: selectedCategory === item.name }} onPress={() => setSelectedCategory(item.name)} style={({ pressed }) => [styles.categoryItem, pressed && styles.pressed]}>
          <View style={[styles.categoryImageCircle, selectedCategory === item.name && styles.categoryImageCircleSelected]}>
            {item.image ? <Image source={productImageSource(item.image.images[0] || item.image.image)} contentFit="cover" cachePolicy="memory-disk" style={styles.categoryImage} /> : <SymbolView name={{ ios: 'shoe', android: 'checkroom', web: 'checkroom' }} tintColor={Brand.colors.secondary} size={24} />}
          </View>
          <Text numberOfLines={2} style={[styles.categoryLabel, selectedCategory === item.name && styles.categoryLabelSelected]}>{item.name}</Text>
        </Pressable>)}
      </ScrollView>
    </View>
    {showFilters ? <View style={styles.sortSection}>
      <Text style={styles.sortHeading}>Sort by</Text>
      <View style={styles.sortOptions}>
        {([['latest', 'Latest'], ['popular', 'Popular'], ['price-low', 'Price ↑'], ['price-high', 'Price ↓']] as const).map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: sortBy === value }} onPress={() => setSortBy(value)} style={[styles.sortOption, sortBy === value && styles.sortOptionSelected]}><Text style={[styles.sortOptionText, sortBy === value && styles.sortOptionTextSelected]}>{label}</Text></Pressable>)}
      </View>
    </View> : null}
    <Text style={styles.count}>{visibleProducts.length} styles</Text>
  </View>;

  const empty = loading ? <ProductGridSkeleton /> : error && !products.length
    ? <View style={styles.empty}><Text style={styles.emptyTitle}>Couldn’t load the collection</Text><Text style={styles.emptyBody}>{error}</Text><Pressable onPress={retry} style={styles.retryButton}><Text style={styles.retryText}>Try again</Text></Pressable></View>
    : <View style={styles.empty}><Text style={styles.emptyTitle}>{search ? 'No matching styles' : 'No footwear found'}</Text><Text style={styles.emptyBody}>{search ? 'Try another style, brand or article number.' : 'Try a different category to see more footwear.'}</Text></View>;

  return <View style={styles.screen}>
    <StatusBar style="dark" />
    <FlatList
      data={visibleProducts}
      keyExtractor={(item) => item.id}
      numColumns={2}
      columnWrapperStyle={styles.productRow}
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[styles.listContent, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 32 }]}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={loadingMore ? <ProductGridSkeleton rows={1} /> : null}
      showsVerticalScrollIndicator={false}
      initialNumToRender={8}
      maxToRenderPerBatch={8}
      windowSize={7}
      onEndReached={() => { if (hasMore && !loadingMore) void loadMore(); }}
      onEndReachedThreshold={1.2}
      renderItem={({ item }) => <WinterProductCard product={item} width={cardWidth} />}
    />
  </View>;
}

function WinterProductCard({ product, width }: { product: Product; width: number }) {
  const image = productImageSource(product.images[0] || product.image);
  return <Pressable accessibilityRole="button" accessibilityLabel={`View ${product.brand} ${product.name}`} onPress={() => {
    recordUserInteraction({ action: 'product.open', targetType: 'product', targetId: product.id, route: '/product/[productId]' });
    router.push({ pathname: '/product/[productId]', params: { productId: product.id } });
  }} style={({ pressed }) => [styles.productCard, { width }, pressed && styles.pressed]}>
    <View style={styles.productImage}>
      {image ? <CatalogProductImage source={image} style={StyleSheet.absoluteFill} /> : <View style={styles.imageFallback}><SymbolView name={{ ios: 'shoe', android: 'checkroom', web: 'checkroom' }} tintColor={Brand.colors.secondary} size={34} /></View>}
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
  topline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 8 },
  backButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: Brand.colors.surface },
  backSpacer: { width: 42, height: 42 },
  eyebrow: { color: Brand.colors.secondary, fontSize: 12, fontWeight: '600' },
  title: { color: Brand.colors.ink, fontSize: 33, lineHeight: 39, fontWeight: '700', letterSpacing: -1 },
  subtitle: { color: Brand.colors.secondary, fontSize: 14, lineHeight: 21 },
  count: { marginTop: 2, color: Brand.colors.primary, fontSize: 12, fontWeight: '600' },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 7 },
  searchBox: { minHeight: 48, flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: 15, backgroundColor: Brand.colors.surface },
  searchInput: { flex: 1, paddingVertical: 0, color: Brand.colors.ink, fontSize: 13 },
  filterButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 13, borderWidth: 1, borderColor: Brand.colors.line, borderRadius: 15, backgroundColor: Brand.colors.surface },
  filterButtonSelected: { backgroundColor: Brand.colors.primary, borderColor: Brand.colors.primary },
  filterButtonText: { color: Brand.colors.ink, fontSize: 12, fontWeight: '700' },
  filterButtonTextSelected: { color: '#FFFFFF' },
  categorySection: { gap: 10, marginTop: 7 },
  categoryHeading: { color: Brand.colors.ink, fontSize: 15, fontWeight: '700' },
  categoryRail: { gap: 13, paddingRight: 18 },
  categoryItem: { width: 68, alignItems: 'center', gap: 6 },
  categoryImageCircle: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 1, borderColor: Brand.colors.line, borderRadius: 29, backgroundColor: Brand.colors.surface },
  categoryImageCircleSelected: { borderWidth: 2, borderColor: Brand.colors.primary },
  categoryImage: { width: '100%', height: '100%' },
  categoryLabel: { width: '100%', minHeight: 27, color: Brand.colors.secondary, fontSize: 10, lineHeight: 13, fontWeight: '600', textAlign: 'center' },
  categoryLabelSelected: { color: Brand.colors.primary, fontWeight: '700' },
  sortSection: { gap: 9, marginTop: 8, padding: 13, borderRadius: 15, backgroundColor: Brand.colors.surface },
  sortHeading: { color: Brand.colors.secondary, fontSize: 11, fontWeight: '600' },
  sortOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  sortOption: { minHeight: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 17, backgroundColor: Brand.colors.canvas },
  sortOptionSelected: { backgroundColor: Brand.colors.primary },
  sortOptionText: { color: Brand.colors.ink, fontSize: 11, fontWeight: '600' },
  sortOptionTextSelected: { color: '#FFFFFF' },
  productRow: { gap: 14, alignItems: 'stretch' },
  productCard: { overflow: 'hidden', marginBottom: 4, borderRadius: Brand.radius.card, backgroundColor: Brand.colors.surface },
  productImage: { aspectRatio: 0.94, overflow: 'hidden', borderRadius: Brand.radius.card, backgroundColor: Brand.colors.surface },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  productCopy: { gap: 6, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 16 },
  brand: { color: Brand.colors.secondary, fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },
  productName: { minHeight: 38, color: Brand.colors.ink, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  price: { color: Brand.colors.ink, fontSize: 16, fontWeight: '800' },
  priceUnit: { color: Brand.colors.secondary, fontSize: 10, fontWeight: '500' },
  empty: { alignItems: 'center', gap: 8, paddingHorizontal: 22, paddingVertical: 44 },
  emptyTitle: { color: Brand.colors.ink, fontSize: 17, fontWeight: '700', textAlign: 'center' },
  emptyBody: { color: Brand.colors.secondary, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  retryButton: { marginTop: 5, paddingHorizontal: 17, paddingVertical: 10, borderRadius: 14, backgroundColor: Brand.colors.primary },
  retryText: { color: Brand.colors.surface, fontSize: 12, fontWeight: '700' },
  pressed: { opacity: 0.78 },
});
