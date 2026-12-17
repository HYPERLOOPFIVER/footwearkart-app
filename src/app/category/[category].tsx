import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, ChevronRight } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand } from '@/constants/theme';
import { useCatalog } from '@/components/catalog-provider';
import { CatalogProductImage, ProductGridSkeleton } from '@/components/catalog-skeleton';
import { ROUTE_LOADING_DURATION_MS, RouteLoadingScreen } from '@/components/route-loading-screen';
import { LocalizedText as Text } from '@/components/localized-text';
import { isProductVisible, productImageSource, productIsSoldOut, productMatchesCategory, productStockSummary, type Product } from '@/lib/catalog';
import { recordUserInteraction } from '@/lib/user-activity';

const categoryBanners = {
  sneakers: require('@/assets/images/category-banner-collection.png'),
  sandals: require('@/assets/images/category-banner-brands.png'),
  hawai: require('@/assets/images/category-banner-brands.png'),
  slides: require('@/assets/images/category-banner-brands.png'),
  default: require('@/assets/images/category-banner-retail.png'),
};
const EMPTY_PRODUCTS: Product[] = [];

export default function CategoryScreen() {
  const insets = useSafeAreaInsets();
  const { category: categoryParam } = useLocalSearchParams<{ category: string }>();
  const category = typeof categoryParam === 'string' ? decodeURIComponent(categoryParam) : 'Footwear';
  const [transitionReadyCategory, setTransitionReadyCategory] = useState('');
  const { products, config, loading, loadingMore, hasMore, error, retry, loadMore, loadCategoryPage } = useCatalog();
  const indexedCategory = (config?.productSearchIndexVersion ?? 0) >= 1;
  const [categoryPage, setCategoryPage] = useState<{ category: string; products: Product[]; loadingMore: boolean; hasMore: boolean; error: string | null }>({ category: '', products: [], loadingMore: false, hasMore: true, error: null });
  const categoryRequestBusy = useRef(false);
  const currentCategoryPage = categoryPage.category === category ? categoryPage : null;
  const indexedProducts = currentCategoryPage?.products ?? EMPTY_PRODUCTS;
  const filteredProducts = useMemo(() => (indexedCategory ? indexedProducts : products.filter((product) => isProductVisible(product) && productMatchesCategory(product, category)))
    .sort((a, b) => Number(b.fastMoving) - Number(a.fastMoving) || b.unitsSold - a.unitsSold || (a.demandRank ?? Number.MAX_SAFE_INTEGER) - (b.demandRank ?? Number.MAX_SAFE_INTEGER)), [category, indexedCategory, indexedProducts, products]);
  const loadNextIndexedPage = useCallback(() => {
    if (!indexedCategory || !currentCategoryPage || currentCategoryPage.loadingMore || !currentCategoryPage.hasMore || categoryRequestBusy.current) return;
    categoryRequestBusy.current = true;
    setCategoryPage((current) => current.category === category ? { ...current, loadingMore: true } : current);
    void loadCategoryPage(category).then((page) => {
      setCategoryPage((current) => {
        if (current.category !== category) return current;
        const merged = new Map(current.products.map((product) => [product.id, product]));
        page.products.forEach((product) => merged.set(product.id, product));
        return { ...current, products: [...merged.values()], hasMore: page.hasMore, error: page.error, loadingMore: false };
      });
    }).finally(() => { categoryRequestBusy.current = false; });
  }, [category, currentCategoryPage, indexedCategory, loadCategoryPage]);
  const retryCategoryLoad = useCallback(() => {
    if (!indexedCategory) {
      retry();
      return;
    }
    if (categoryRequestBusy.current) return;
    categoryRequestBusy.current = true;
    setCategoryPage({ category, products: [], loadingMore: true, hasMore: true, error: null });
    void loadCategoryPage(category, true).then((page) => {
      setCategoryPage({ category, products: page.products, loadingMore: false, hasMore: page.hasMore, error: page.error });
    }).finally(() => { categoryRequestBusy.current = false; });
  }, [category, indexedCategory, loadCategoryPage, retry]);
  useEffect(() => {
    if (!indexedCategory) return;
    let active = true;
    categoryRequestBusy.current = true;
    void loadCategoryPage(category, true).then((page) => {
      if (active) setCategoryPage({ category, products: page.products, loadingMore: false, hasMore: page.hasMore, error: page.error });
    }).finally(() => { categoryRequestBusy.current = false; });
    return () => { active = false; };
  }, [category, indexedCategory, loadCategoryPage]);
  useEffect(() => {
    if (indexedCategory) {
      if (currentCategoryPage && filteredProducts.length < 8 && currentCategoryPage.hasMore && !currentCategoryPage.loadingMore && !currentCategoryPage.error) loadNextIndexedPage();
      return;
    }
    if (loading || loadingMore || !hasMore || error || filteredProducts.length >= 8 || products.length >= 120) return;
    void loadMore();
  }, [currentCategoryPage, error, filteredProducts.length, hasMore, indexedCategory, loadMore, loadNextIndexedPage, loading, loadingMore, products.length]);
  const listLoading = indexedCategory ? !currentCategoryPage : loading;
  const listLoadingMore = indexedCategory ? Boolean(currentCategoryPage?.loadingMore) : loadingMore;
  const listHasMore = indexedCategory ? Boolean(currentCategoryPage?.hasMore) : hasMore;
  const listError = indexedCategory ? currentCategoryPage?.error ?? null : error;

  useEffect(() => {
    const timer = setTimeout(() => setTransitionReadyCategory(category), ROUTE_LOADING_DURATION_MS);
    return () => clearTimeout(timer);
  }, [category]);
  const hotSellingProducts = filteredProducts.slice(0, 4);
  const highMarginProducts = useMemo(() => filteredProducts
    .filter((product) => retailMarginPercent(product) > 0)
    .sort((a, b) => retailMarginPercent(b) - retailMarginPercent(a))
    .slice(0, 4), [filteredProducts]);
  const openProduct = (product: Product) => {
    recordUserInteraction({ action: 'product.open', targetType: 'product', targetId: product.id, route: '/product/[productId]' });
    router.push({ pathname: '/product/[productId]', params: { productId: product.id } });
  };
  const categoryKey = category.toLowerCase();
  const banner = categoryKey.includes('sneaker') ? categoryBanners.sneakers : null;

  useEffect(() => {
    recordUserInteraction({ action: 'category.open', targetType: 'category', targetId: category, route: '/category/[category]' });
  }, [category]);

  if (transitionReadyCategory !== category) return <RouteLoadingScreen label={`Loading ${category} collection`} />;

  return (
    <View style={[styles.screen, { backgroundColor: config?.appearance?.colors?.background || Brand.colors.canvas }]}>
      <StatusBar style="dark" />
      <FlatList
        data={filteredProducts}
        keyExtractor={(product) => product.id}
        numColumns={2}
        columnWrapperStyle={styles.productRow}
        contentContainerStyle={[styles.listContent, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 112 }]}
        ListHeaderComponent={<View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to Home" onPress={() => router.back()} style={({ pressed }) => [styles.backButton, pressed && styles.pressed]}><ArrowLeft size={19} color="#101B5A" /><Text style={styles.backLabel}>Home</Text></Pressable>
          <Text style={styles.eyebrow}>Collection</Text>
          <Text style={styles.title}>{category}</Text>
          {banner ? <Image source={banner} contentFit="cover" cachePolicy="memory-disk" style={styles.banner} /> : null}
          {hotSellingProducts.length > 0 ? <View style={styles.hotSection}>
            <View style={styles.hotHeading}><View><Text style={styles.hotEyebrow}>RETAILER BESTSELLERS</Text><Text style={styles.sectionTitle}>Hot selling</Text><Text style={styles.hotSubtitle}>The pairs retailers are ordering most</Text></View><Text style={styles.hotCount}>TOP {hotSellingProducts.length}</Text></View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hotProducts}>
              {hotSellingProducts.map((product, index) => <Pressable key={product.id} accessibilityRole="button" accessibilityLabel={`View hot-selling ${product.name}`} onPress={() => openProduct(product)} style={({ pressed }) => [styles.hotCard, pressed && styles.pressed]}>
                <View style={styles.hotImageWrap}>{productImageSource(product.images[0] || product.image) ? <CatalogProductImage source={productImageSource(product.images[0] || product.image)!} style={styles.hotImage} /> : <View style={styles.imageFallback}><Text style={styles.fallbackLetter}>{product.brand?.slice(0, 1) || 'F'}</Text></View>}<View style={styles.hotBadge}><Text style={styles.hotRank}>0{index + 1}</Text><Text style={styles.hotBadgeText}>{index === 0 ? 'MOST ORDERED' : 'TOP SELLER'}</Text></View></View>
                <Text style={styles.brand}>{product.brand || product.category}</Text>
                <Text numberOfLines={2} style={styles.hotProductName}>{product.name}</Text>
                <Text style={styles.price}>₹{Math.round(product.price || product.netRate || 0).toLocaleString('en-IN')} <Text style={styles.priceUnit}>/ pair</Text></Text>
                <Text style={styles.orderSignal}>1 set = 6 pairs</Text>
                <Text numberOfLines={1} style={styles.orderSignal}>{product.unitsSold > 0 ? `${product.unitsSold.toLocaleString('en-IN')} pairs sold` : 'Retailer favourite'}</Text>
              </Pressable>)}
            </ScrollView>
          </View> : null}
          {highMarginProducts.length > 0 ? <View style={styles.marginSection}>
            <View style={styles.sectionHeading}><View><Text style={styles.sectionTitle}>High margin products</Text><Text style={styles.hotSubtitle}>Retail margin potential as a share of M.R.P.</Text></View><Text style={styles.marginCount}>TOP {highMarginProducts.length}</Text></View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hotProducts}>
              {highMarginProducts.map((product) => {
                const wholesaleRate = product.price || product.netRate || 0;
                const marginPercent = retailMarginPercent(product);
                return <Pressable key={product.id} accessibilityRole="button" accessibilityLabel={`View high-margin ${product.name}`} onPress={() => openProduct(product)} style={({ pressed }) => [styles.marginCard, pressed && styles.pressed]}>
                  <View style={styles.hotImageWrap}>{productImageSource(product.images[0] || product.image) ? <CatalogProductImage source={productImageSource(product.images[0] || product.image)!} style={styles.hotImage} /> : <View style={styles.imageFallback}><Text style={styles.fallbackLetter}>{product.brand?.slice(0, 1) || 'F'}</Text></View>}<View style={styles.marginBadge}><Text style={styles.marginBadgeText}>EARN UP TO {Math.round(marginPercent)}% MARGIN</Text></View></View>
                  <Text style={styles.brand}>{product.brand || product.category}</Text>
                  <Text numberOfLines={2} style={styles.hotProductName}>{product.name}</Text>
                  <View style={styles.marginPriceRow}><Text style={styles.marginMrp}>M.R.P. ₹{Math.round(product.mrp ?? 0).toLocaleString('en-IN')}</Text><Text style={styles.marginWholesale}>₹{Math.round(wholesaleRate).toLocaleString('en-IN')}</Text></View>
                  <Text style={styles.marginCaption}>1 set = 6 pairs · wholesale / pair</Text>
                </Pressable>;
              })}
            </ScrollView>
          </View> : null}
          <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{category} styles</Text><Text style={styles.productCount}>{filteredProducts.length} styles</Text></View>
        </View>}
        ListEmptyComponent={listLoading || (listHasMore && !listError) ? <ProductGridSkeleton /> : <View style={styles.emptyState}>{listError ? <><Text style={styles.emptyTitle}>Styles could not finish loading</Text><Text style={styles.emptyBody}>{listError}</Text><Pressable accessibilityRole="button" onPress={retryCategoryLoad} style={styles.retryButton}><Text style={styles.retryLabel}>Try again</Text></Pressable></> : <><Text style={styles.emptyTitle}>No {category.toLowerCase()} styles found</Text><Text style={styles.emptyBody}>This category will show products as soon as matching styles are available in the live catalog.</Text></>}</View>}
        ListFooterComponent={listLoadingMore ? <ProductGridSkeleton rows={1} /> : listError && filteredProducts.length > 0 ? <Pressable accessibilityRole="button" onPress={retryCategoryLoad} style={styles.retryFooter}><Text style={styles.retryLabel}>Products couldn’t load. Tap to retry.</Text></Pressable> : null}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        onEndReached={() => {
          if (indexedCategory) loadNextIndexedPage();
          else if (hasMore && !loadingMore && !loading) void loadMore();
        }}
        onEndReachedThreshold={1.2}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityLabel={`View ${item.name}`} onPress={() => openProduct(item)} style={({ pressed }) => [styles.productCard, pressed && styles.pressed]}>
          <View style={styles.productImageWrap}>{productImageSource(item.images[0] || item.image) ? <CatalogProductImage source={productImageSource(item.images[0] || item.image)!} style={styles.productImage} /> : <View style={styles.imageFallback}><Text style={styles.fallbackLetter}>{item.brand?.slice(0, 1) || 'F'}</Text></View>}{productIsSoldOut(item) ? <View style={styles.soldOut}><Text style={styles.soldOutText}>SOLD OUT</Text></View> : item.inventoryTracked ? <View style={styles.stockPill}><Text style={styles.stockText}>{productStockSummary(item)}</Text></View> : null}</View>
          <Text style={styles.brand}>{item.brand || item.category}</Text>
          <Text numberOfLines={2} style={styles.productName}>{item.name}</Text>
          <Text style={styles.price}>₹{Math.round(item.price || item.netRate || 0).toLocaleString('en-IN')} <Text style={styles.priceUnit}>/ pair</Text></Text>
          <Text style={styles.moq}>1 set = 6 pairs · MOQ {item.moq || 6} pairs</Text>
          <View style={styles.cardArrow}><ChevronRight size={15} color="#69738A" /></View>
        </Pressable>}
      />
    </View>
  );
}

function retailMarginPercent(product: Product) {
  const mrp = product.mrp ?? 0;
  const wholesaleRate = product.price || product.netRate || 0;
  return mrp > 0 && mrp > wholesaleRate ? ((mrp - wholesaleRate) / mrp) * 100 : 0;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.colors.canvas },
  pressed: { opacity: 0.72 },
  listContent: { alignSelf: 'center', width: '100%', maxWidth: 820, paddingHorizontal: 18, gap: 15 },
  header: { gap: 12, marginBottom: 4 },
  backButton: { alignSelf: 'flex-start', minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, paddingRight: 12 },
  backLabel: { color: Brand.colors.ink, fontSize: 13, fontWeight: '600' },
  eyebrow: { color: Brand.colors.secondary, fontSize: 12, fontWeight: '600', letterSpacing: 0 },
  title: { color: Brand.colors.ink, fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.7 },
  banner: { width: '100%', height: 236, borderRadius: 28, backgroundColor: '#FFFFFF' },
  hotSection: { gap: 13, marginTop: 8 },
  hotHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hotEyebrow: { marginBottom: 3, color: '#69738A', fontSize: 8, fontWeight: '800', letterSpacing: 1.2 },
  hotSubtitle: { marginTop: 3, color: '#69738A', fontSize: 10, fontWeight: '500' },
  hotCount: { color: '#69738A', fontSize: 9, fontWeight: '800', letterSpacing: 0.8 },
  hotProducts: { gap: 13, paddingRight: 20 },
  hotCard: { width: 176, padding: 10, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E7EDF7' },
  hotImageWrap: { height: 132, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#F7FAFF' },
  hotImage: { width: '100%', height: '100%' },
  hotBadge: { position: 'absolute', top: 9, left: 9, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.96)' },
  hotRank: { color: '#101B5A', fontSize: 9, fontWeight: '900' },
  hotBadgeText: { color: '#555149', fontSize: 7, fontWeight: '800', letterSpacing: 0.4 },
  hotProductName: { minHeight: 36, marginTop: 4, color: Brand.colors.ink, fontSize: 12, lineHeight: 17, fontWeight: '600' },
  orderSignal: { marginTop: 4, color: '#69738A', fontSize: 9, fontWeight: '700' },
  marginSection: { gap: 10, marginTop: 14 },
  marginCount: { color: '#347656', fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  marginCard: { width: 188, padding: 10, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E7EDF7' },
  marginBadge: { position: 'absolute', right: 8, bottom: 8, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 999, backgroundColor: '#FFFFFF' },
  marginBadgeText: { color: '#347656', fontSize: 8, fontWeight: '900', letterSpacing: 0.3 },
  marginPriceRow: { flexDirection: 'row', alignItems: 'baseline', gap: 7, marginTop: 7 },
  marginWholesale: { color: '#255E41', fontSize: 13, fontWeight: '900' },
  marginMrp: { color: '#8A877F', fontSize: 9 },
  marginCaption: { marginTop: 2, color: '#6F766F', fontSize: 8, fontWeight: '600' },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 },
  sectionTitle: { color: Brand.colors.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.35 },
  productCount: { color: '#69738A', fontSize: 11, fontWeight: '600' },
  productRow: { gap: 14 },
  productCard: { width: '48.5%', minHeight: 270, padding: 10, overflow: 'hidden', borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E7EDF7' },
  productImageWrap: { height: 166, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 13, backgroundColor: '#F7FAFF' },
  soldOut: { position: 'absolute', left: 8, top: 8, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: '#A32A35' },
  soldOutText: { color: '#FFFFFF', fontSize: 8, fontWeight: '800', letterSpacing: 0.5 },
  stockPill: { position: 'absolute', left: 8, top: 8, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: '#E8F7EF' },
  stockText: { color: '#178454', fontSize: 8, fontWeight: '800' },
  productImage: { width: '100%', height: '100%' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  fallbackLetter: { color: '#9A958B', fontSize: 28, fontWeight: '800' },
  brand: { marginTop: 10, color: Brand.colors.secondary, fontSize: 10, fontWeight: '600' },
  productName: { minHeight: 37, marginTop: 4, color: Brand.colors.ink, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  price: { marginTop: 6, color: Brand.colors.ink, fontSize: 15, fontWeight: '800' },
  priceUnit: { color: Brand.colors.secondary, fontSize: 10, fontWeight: '500' },
  moq: { marginTop: 4, color: Brand.colors.secondary, fontSize: 10 },
  cardArrow: { position: 'absolute', right: 10, bottom: 12, width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 11, backgroundColor: '#F0F5FF' },
  emptyState: { minHeight: 190, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 26 },
  emptyTitle: { color: '#101B5A', fontSize: 16, fontWeight: '800', textAlign: 'center' },
  emptyBody: { color: '#69738A', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  loadingFooter: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  loadingLabel: { color: '#69738A', fontSize: 11, fontWeight: '600' },
  loadError: { paddingVertical: 12, color: '#8D4538', fontSize: 11, textAlign: 'center' },
  retryButton: { alignSelf: 'center', marginTop: 16, paddingHorizontal: 20, paddingVertical: 11, borderRadius: 22, backgroundColor: '#101B5A' },
  retryFooter: { alignItems: 'center', paddingVertical: 16 },
  retryLabel: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
