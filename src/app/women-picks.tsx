import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCatalog } from '@/components/catalog-provider';
import { CatalogProductImage, ProductGridSkeleton } from '@/components/catalog-skeleton';
import { LocalizedText as Text } from '@/components/localized-text';
import { Brand } from '@/constants/theme';
import { isProductVisible, productImageSource, productIsSoldOut, productStockSummary, type Product } from '@/lib/catalog';
import { recordUserInteraction } from '@/lib/user-activity';

const WOMEN_TERMS = /women|woman|womens|ladies|lady|female|girls?|bell(?:y|ies)|ballerina|heels?|flats|women's/i;

function isWomensFootwear(product: Product) {
  return WOMEN_TERMS.test([product.name, product.category, product.subcategory, product.type, product.material, ...product.tags].filter(Boolean).join(' '));
}

function categoryOf(product: Product) {
  return product.category?.trim() || product.subcategory?.trim() || 'Other';
}

export default function WomenPicksScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { products, curatedProducts, curatedLoading, config, loading, error, retry } = useCatalog();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const catalog = useMemo(() => {
    const unique = new Map<string, Product>();
    [...curatedProducts, ...products].filter(isProductVisible).forEach((product) => unique.set(product.id, product));
    return [...unique.values()];
  }, [curatedProducts, products]);
  const productById = useMemo(() => new Map(catalog.map((product) => [product.id, product])), [catalog]);
  const selectedPicks = useMemo(() => (config?.womenPickProductIds ?? [])
    .flatMap((id) => {
      const product = productById.get(id);
      return product && isProductVisible(product) ? [product] : [];
    }), [config?.womenPickProductIds, productById]);
  const womenProducts = useMemo(() => catalog.filter(isWomensFootwear), [catalog]);
  const categories = useMemo(() => ['All', ...new Set(womenProducts.map(categoryOf).filter((value) => value !== 'Other'))], [womenProducts]);
  const filteredProducts = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    return womenProducts.filter((product) => {
      const categoryMatch = category === 'All' || categoryOf(product) === category;
      const searchMatch = !search || [product.name, product.brand, product.articleNumber, product.category, product.subcategory, product.type, ...product.tags]
        .filter(Boolean).join(' ').toLocaleLowerCase().includes(search);
      return categoryMatch && searchMatch;
    });
  }, [category, query, womenProducts]);
  const cardWidth = Math.max(142, (Math.min(width, 780) - 54) / 2);
  const waitingForPicks = Boolean((config?.womenPickProductIds.length ?? 0) > 0 && curatedLoading && !selectedPicks.length);

  useEffect(() => {
    recordUserInteraction({ action: 'screen.open', targetType: 'screen', targetId: 'women-picks', route: '/women-picks' });
  }, []);

  const header = <View style={styles.header}>
    <View style={styles.topline}>
      <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}>
        <SymbolView name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} tintColor={Brand.colors.ink} size={18} />
      </Pressable>
      <Text style={styles.eyebrow}>FOOTWEARKART EDIT</Text>
      <View style={styles.backSpacer} />
    </View>
    <Text style={styles.title}>Women Picks</Text>
    <Text style={styles.subtitle}>Women’s footwear chosen for your store, plus the full women’s collection.</Text>

    <View style={styles.sectionHeading}>
      <View><Text style={styles.sectionEyebrow}>SELECTED BY FOOTWEARKART</Text><Text style={styles.sectionTitle}>Top picks for women</Text></View>
      <Text style={styles.sectionCount}>{selectedPicks.length} styles</Text>
    </View>
    {selectedPicks.length ? <FlatList
      horizontal
      data={selectedPicks}
      keyExtractor={(item) => `women-pick-${item.id}`}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.pickRail}
      renderItem={({ item }) => <WomenProductCard product={item} width={Math.min(cardWidth, 190)} featured />}
    /> : waitingForPicks ? <ProductGridSkeleton rows={1} /> : <View style={styles.note}><Text style={styles.noteText}>Women’s picks will appear here once selected by the FootwearKart team.</Text></View>}

    <View style={styles.allHeading}>
      <Text style={styles.sectionEyebrow}>BROWSE THE COLLECTION</Text>
      <Text style={styles.sectionTitle}>All women’s footwear</Text>
      <Text style={styles.allCount}>{filteredProducts.length} styles</Text>
    </View>
    <View style={styles.searchBox}>
      <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} tintColor={Brand.colors.secondary} size={18} />
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search women’s footwear"
        placeholderTextColor={Brand.colors.secondary}
        returnKeyType="search"
        accessibilityLabel="Search women’s footwear"
        style={styles.searchInput}
      />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQuery('')} hitSlop={8}><Text style={styles.clearSearch}>×</Text></Pressable> : null}
    </View>
    <FlatList
      horizontal
      data={categories}
      keyExtractor={(item) => item}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.categoryRail}
      renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: category === item }} onPress={() => setCategory(item)} style={[styles.categoryChip, category === item && styles.categoryChipSelected]}><Text style={[styles.categoryText, category === item && styles.categoryTextSelected]}>{item}</Text></Pressable>}
    />
  </View>;

  const empty = waitingForPicks || (loading && !catalog.length) ? <ProductGridSkeleton rows={2} />
    : error && !catalog.length ? <View style={styles.empty}><Text style={styles.emptyTitle}>Women’s footwear could not load</Text><Text style={styles.emptyBody}>{error}</Text><Pressable accessibilityRole="button" onPress={retry} style={styles.retryButton}><Text style={styles.retryText}>Try again</Text></Pressable></View>
      : <View style={styles.empty}><Text style={styles.emptyTitle}>{query || category !== 'All' ? 'No matching styles' : 'No women’s footwear found'}</Text><Text style={styles.emptyBody}>{query || category !== 'All' ? 'Try another search or category.' : 'Women’s styles will appear here when they are added to the catalog.'}</Text></View>;

  return <View style={styles.screen}>
    <StatusBar style="dark" />
    <FlatList
      data={filteredProducts}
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
      renderItem={({ item }) => <WomenProductCard product={item} width={cardWidth} />}
    />
  </View>;
}

function WomenProductCard({ product, width, featured = false }: { product: Product; width: number; featured?: boolean }) {
  const image = productImageSource(product.images[0] || product.image);
  const price = product.price || product.netRate || 0;
  return <Pressable accessibilityRole="button" accessibilityLabel={`View ${product.brand} ${product.name}`} onPress={() => {
    recordUserInteraction({ action: 'product.open', targetType: 'product', targetId: product.id, route: '/product/[productId]' });
    router.push({ pathname: '/product/[productId]', params: { productId: product.id } });
  }} style={({ pressed }) => [styles.productCard, { width }, pressed && styles.pressed]}>
    <View style={[styles.productImageWrap, featured && styles.featuredImageWrap]}>
      {image ? <CatalogProductImage source={image} style={StyleSheet.absoluteFill} /> : <View style={styles.imageFallback}><SymbolView name={{ ios: 'shoe', android: 'checkroom', web: 'checkroom' }} tintColor={Brand.colors.secondary} size={32} /></View>}
      {productIsSoldOut(product) ? <View style={styles.stockBadge}><Text style={styles.soldText}>Sold out</Text></View> : product.inventoryTracked ? <View style={styles.stockBadge}><Text style={styles.stockText}>{productStockSummary(product)}</Text></View> : null}
    </View>
    <View style={styles.productCopy}>
      <Text numberOfLines={1} style={styles.brand}>{product.brand || product.category}</Text>
      <Text numberOfLines={2} style={styles.productName}>{product.name}</Text>
      <Text style={styles.price}>₹{Math.round(price).toLocaleString('en-IN')} <Text style={styles.priceUnit}>/ pair</Text></Text>
      <Text style={styles.moq}>MOQ {product.moq || 6} pairs</Text>
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.colors.canvas },
  listContent: { alignSelf: 'center', width: '100%', maxWidth: 780, paddingHorizontal: 18, gap: 13 },
  header: { gap: 12, paddingBottom: 5 },
  topline: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 20, backgroundColor: '#F1F6FF' },
  backSpacer: { width: 38 },
  pressed: { opacity: 0.78 },
  eyebrow: { color: Brand.colors.primary, fontSize: 10, fontWeight: '700', letterSpacing: 0.8 },
  title: { color: Brand.colors.ink, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.65 },
  subtitle: { marginTop: -4, color: Brand.colors.secondary, fontSize: 13, lineHeight: 19 },
  sectionHeading: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingTop: 8 },
  sectionEyebrow: { color: Brand.colors.secondary, fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  sectionTitle: { color: Brand.colors.ink, fontSize: 17, fontWeight: '700', letterSpacing: -0.2, marginTop: 3 },
  sectionCount: { color: Brand.colors.secondary, fontSize: 11, paddingBottom: 2 },
  pickRail: { gap: 12, paddingRight: 8 },
  note: { padding: 14, borderRadius: 14, backgroundColor: '#F1F6FF', borderWidth: 1, borderColor: '#E1EBFA' },
  noteText: { color: Brand.colors.secondary, fontSize: 12, lineHeight: 18 },
  allHeading: { position: 'relative', paddingTop: 10, paddingBottom: 1 },
  allCount: { position: 'absolute', right: 0, bottom: 4, color: Brand.colors.secondary, fontSize: 11 },
  searchBox: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, borderRadius: 13, backgroundColor: '#F5F8FD', borderWidth: 1, borderColor: '#E5ECF7' },
  searchInput: { flex: 1, minHeight: 46, color: Brand.colors.ink, fontSize: 13, paddingVertical: 0 },
  clearSearch: { color: Brand.colors.secondary, fontSize: 22, lineHeight: 24, paddingHorizontal: 3 },
  categoryRail: { gap: 8, paddingRight: 8 },
  categoryChip: { minHeight: 34, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 14, borderRadius: 17, borderWidth: 1, borderColor: '#E2E9F4', backgroundColor: '#FFFFFF' },
  categoryChipSelected: { borderColor: Brand.colors.primary, backgroundColor: Brand.colors.primary },
  categoryText: { color: Brand.colors.secondary, fontSize: 11, fontWeight: '700' },
  categoryTextSelected: { color: '#FFFFFF' },
  productRow: { gap: 14, alignItems: 'stretch' },
  productCard: { overflow: 'hidden', marginBottom: 4, borderRadius: 16, backgroundColor: Brand.colors.surface, borderWidth: 1, borderColor: '#E7EDF7' },
  productImageWrap: { aspectRatio: 0.96, overflow: 'hidden', borderRadius: 14, backgroundColor: '#F7FAFF' },
  featuredImageWrap: { aspectRatio: 1.12 },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  stockBadge: { position: 'absolute', right: 8, bottom: 8, paddingHorizontal: 7, paddingVertical: 5, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.94)' },
  stockText: { color: Brand.colors.primary, fontSize: 8, fontWeight: '700' },
  soldText: { color: Brand.colors.danger, fontSize: 8, fontWeight: '800' },
  productCopy: { gap: 5, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 13 },
  brand: { color: Brand.colors.secondary, fontSize: 9, fontWeight: '600', letterSpacing: 0.2 },
  productName: { minHeight: 36, color: Brand.colors.ink, fontSize: 12, lineHeight: 17, fontWeight: '600' },
  price: { marginTop: 2, color: Brand.colors.ink, fontSize: 15, fontWeight: '700' },
  priceUnit: { color: Brand.colors.secondary, fontSize: 10, fontWeight: '500' },
  moq: { color: Brand.colors.secondary, fontSize: 9 },
  empty: { alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingVertical: 40 },
  emptyTitle: { color: Brand.colors.ink, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  emptyBody: { color: Brand.colors.secondary, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  retryButton: { marginTop: 5, paddingHorizontal: 17, paddingVertical: 10, borderRadius: 14, backgroundColor: Brand.colors.primary },
  retryText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
});
