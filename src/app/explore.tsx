import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Brand } from '@/constants/theme';
import { useCatalog } from '@/components/catalog-provider';
import { CatalogProductImage, ProductGridSkeleton } from '@/components/catalog-skeleton';
import { ProductMediaGallery } from '@/components/product-media-gallery';
import { LocalizedText as Text } from '@/components/localized-text';
import { useCart } from '@/components/cart-provider';
import { useSavedProducts } from '@/components/saved-products-context';
import { isProductVisible, pairsPerProductSet, productAudience, productImageSource, productIsSoldOut, productMatchesCategory, productStock, productStockSummary, sizeSetIsAvailable, sizeSetStock, type Product, type ProductAudience, type ProductSizeSet } from '@/lib/catalog';
import { catalogSearchScore } from '@/lib/catalog-search';
import { recordUserInteraction } from '@/lib/user-activity';

type SortMode = 'popular' | 'price-low' | 'price-high';

export default function ExploreScreen() {
  const insets = useSafeAreaInsets();
  const { products, curatedProducts, config, categories, loading, loadingMore, hasMore, error, retry, loadMore, searchProducts } = useCatalog();
  const { user, savedProductIds, savedProducts, loading: savedLoading, ready: savedReady, toggleSaved } = useSavedProducts();
  const params = useLocalSearchParams<{ category?: string; saved?: string; productId?: string; search?: string }>();
  const initialCategory = typeof params.category === 'string' ? params.category : 'All';
  const routeSearch = typeof params.search === 'string' ? params.search : '';
  const [searchDraft, setSearchDraft] = useState({ routeSearch, value: routeSearch });
  const search = searchDraft.routeSearch === routeSearch ? searchDraft.value : routeSearch;
  const setSearch = (value: string) => setSearchDraft({ routeSearch, value });
  const [category, setCategory] = useState(initialCategory);
  const [brand, setBrand] = useState('All');
  const [audience, setAudience] = useState<'All' | Exclude<ProductAudience, 'unisex'>>('All');
  const [sort, setSort] = useState<SortMode>('popular');
  const [filterSheet, setFilterSheet] = useState<'brand' | 'sort' | null>(null);
  const savedOnly = params.saved === 'true';
  const deferredSearch = useDeferredValue(search);
  const searchIsPending = deferredSearch !== search;
  const [manualSelectedProduct, setManualSelectedProduct] = useState<Product | null>(null);
  const [saveError, setSaveError] = useState('');
  const [indexedSearch, setIndexedSearch] = useState<{ term: string; products: Product[]; loading: boolean; hasMore: boolean; error: string | null }>({ term: '', products: [], loading: false, hasMore: false, error: null });
  const searchPageBusy = useRef(new Set<string>());
  const fetchSearchPage = useCallback(async (term: string, reset = false) => {
    if (searchPageBusy.current.has(term)) return;
    searchPageBusy.current.add(term);
    setIndexedSearch((current) => {
      if (!reset && current.term !== term) return current;
      return reset
        ? { term, products: [], loading: true, hasMore: false, error: null }
        : { ...current, loading: true, error: null };
    });
    try {
      const page = await searchProducts(term, reset);
      setIndexedSearch((current) => {
        if (current.term !== term) return current;
        if (page.error) return { ...current, loading: false, hasMore: false, error: page.error };
        const unique = new Map(reset ? [] : current.products.map((product) => [product.id, product] as const));
        page.products.forEach((product) => unique.set(product.id, product));
        return { term, products: [...unique.values()], hasMore: page.hasMore, loading: false, error: null };
      });
    } finally {
      searchPageBusy.current.delete(term);
    }
  }, [searchProducts]);

  useEffect(() => {
    if (search === routeSearch) return;
    const timer = setTimeout(() => router.setParams({ search: search || undefined }), 300);
    return () => clearTimeout(timer);
  }, [routeSearch, search]);

  useEffect(() => {
    if (!search.trim()) return;
    const timer = setTimeout(() => recordUserInteraction({ action: 'search.submit', targetType: 'catalog', route: '/explore' }), 800);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const term = search.trim();
    if (term.length < 2 || savedOnly) return;
    const timer = setTimeout(() => { void fetchSearchPage(term, true); }, 220);
    return () => clearTimeout(timer);
  }, [fetchSearchPage, savedOnly, search]);

  const linkedProduct = typeof params.productId === 'string'
    ? [...savedProducts, ...products].find((item) => item.id === params.productId) || null
    : null;
  const selectedProduct = linkedProduct || manualSelectedProduct;

  const brands = useMemo(() => {
    const available = [...new Set(products.map((product) => product.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    return config?.brands.length ? config.brands : available;
  }, [config, products]);

  const catalogProducts = useMemo(() => {
    const unique = new Map<string, Product>();
    [...curatedProducts, ...products].forEach((product) => unique.set(product.id, product));
    return [...unique.values()];
  }, [curatedProducts, products]);

  const searchableProducts = useMemo(() => {
    const unique = new Map<string, Product>();
    const localCandidates = deferredSearch.trim() ? catalogProducts.slice(0, 200) : catalogProducts;
    [...localCandidates, ...(indexedSearch.term === deferredSearch.trim() ? indexedSearch.products : [])].forEach((product) => unique.set(product.id, product));
    return [...unique.values()];
  }, [catalogProducts, deferredSearch, indexedSearch]);

  const visibleProducts = useMemo(() => {
    if (searchIsPending) return [];
    const term = deferredSearch.trim();
    const source = savedOnly ? savedProducts : searchableProducts;
    return source
      .map((product) => ({ product, relevance: term ? catalogSearchScore(product, term) : 0 }))
      .filter(({ product, relevance }) => {
        const visibilityMatch = isProductVisible(product);
        const categoryMatch = productMatchesCategory(product, category);
        const brandMatch = brand === 'All' || product.brand.toLowerCase() === brand.toLowerCase();
        const audienceMatch = audience === 'All' || productAudience(product) === audience || productAudience(product) === 'unisex';
        const searchMatch = !term || relevance > 0;
        return visibilityMatch && categoryMatch && brandMatch && audienceMatch && searchMatch;
      })
      .sort((left, right) => {
        if (term && sort === 'popular' && left.relevance !== right.relevance) return right.relevance - left.relevance;
        if (sort === 'price-low') return (left.product.price || left.product.netRate || 0) - (right.product.price || right.product.netRate || 0);
        if (sort === 'price-high') return (right.product.price || right.product.netRate || 0) - (left.product.price || left.product.netRate || 0);
        return Number(right.product.fastMoving) - Number(left.product.fastMoving) || right.product.unitsSold - left.product.unitsSold || (left.product.demandRank ?? Number.MAX_SAFE_INTEGER) - (right.product.demandRank ?? Number.MAX_SAFE_INTEGER);
      })
      .map(({ product }) => product);
  }, [audience, brand, category, deferredSearch, savedOnly, savedProducts, searchableProducts, searchIsPending, sort]);

  const toggleProductSaved = (product: Product) => {
    setSaveError('');
    if (!user) {
      router.navigate('/profile');
      return;
    }
    void toggleSaved(product.id).catch(() => setSaveError('Could not update your saved styles. Check your connection and try again.'));
  };

  const header = (
    <View style={styles.listHeader}>
      <View style={styles.heading}>
        <View>
          <Text style={styles.eyebrow}>{search.trim() ? 'FOOTWEAR SEARCH' : 'WHOLESALE CATALOG'}</Text>
          <Text style={styles.title}>{search.trim() ? 'Search results' : category === 'All' ? 'Discover' : category}</Text>
          <Text numberOfLines={2} style={styles.subheading}>{search.trim() ? `Showing matches for “${search.trim()}”` : category === 'All' ? 'Find the right styles for your store.' : 'A focused collection for your store.'}</Text>
        </View>
        <View style={styles.countMark}>
          <Text style={styles.countMarkValue}>{visibleProducts.length.toLocaleString('en-IN')}</Text>
          <Text style={styles.countMarkLabel}>styles</Text>
        </View>
      </View>

      <View style={styles.searchBox}>
        <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} tintColor="#6C6B67" size={18} />
        <TextInput
          accessibilityLabel="Search footwear catalog"
          autoCapitalize="none"
          clearButtonMode="while-editing"
          onChangeText={setSearch}
          placeholder="Search styles, brands or article no."
          placeholderTextColor="#69738A"
          returnKeyType="search"
          style={styles.searchInput}
          value={search}
        />
      </View>

      {!savedOnly ? <View style={styles.filterSection}>
        <Text style={styles.filterLabel}>Shop for</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRail}>
          {(['All', 'kids', 'men', 'women'] as const).map((item) => <FilterChip key={item} label={item === 'All' ? 'Everyone' : item === 'kids' ? 'Kids' : item === 'men' ? 'Men' : 'Women'} selected={audience === item} onPress={() => setAudience(item)} />)}
        </ScrollView>
      </View> : null}

      {!search.trim() && category !== 'All' ? (
        <View style={styles.categoryHero}><Image source={categoryHeroImage(category)} contentFit="cover" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} /></View>
      ) : null}

      {!search.trim() && categories.length && category === 'All' ? (
        <View style={styles.filterSection}>
          <Text style={styles.filterLabel}>Shop by category</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRail}>
            {['All', ...categories].map((item) => (
              <FilterChip key={item} label={item} selected={category === item} onPress={() => { recordUserInteraction({ action: 'category.open', targetType: 'category', targetId: item, route: '/category/[category]' }); router.push({ pathname: '/category/[category]', params: { category: item } }); }} />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.resultsRow}>
        <View>
          <Text style={styles.resultsTitle}>{search.trim() ? 'Search results' : savedOnly ? 'Saved styles' : category === 'All' ? 'All footwear' : category}</Text>
          <Text style={styles.resultsCount}>{visibleProducts.length.toLocaleString('en-IN')} styles</Text>
        </View>
      </View>
      <View style={styles.filterActionRow}>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: savedOnly }} onPress={() => savedOnly ? router.replace('/explore') : router.navigate({ pathname: '/explore', params: { saved: 'true' } })} style={[styles.savedFilter, savedOnly && styles.savedFilterSelected]}>
          <SymbolView name={{ ios: savedOnly ? 'heart.fill' : 'heart', android: savedOnly ? 'favorite' : 'favorite_border', web: savedOnly ? 'favorite' : 'favorite_border' }} tintColor={savedOnly ? '#FFFFFF' : '#063DBA'} size={14} />
          <Text style={[styles.savedFilterText, savedOnly && styles.savedFilterTextSelected]}>{savedOnly ? 'Saved' : `Saved (${savedProductIds.length})`}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Filter by brand, currently ${brand}`} onPress={() => setFilterSheet('brand')} style={styles.controlButton}>
          <SymbolView name={{ ios: 'line.3.horizontal.decrease', android: 'filter_list', web: 'filter_list' }} tintColor={Brand.colors.ink} size={15} />
          <Text numberOfLines={1} style={styles.controlButtonText}>{brand === 'All' ? 'Brand' : brand}</Text>
          <SymbolView name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }} tintColor={Brand.colors.secondary} size={13} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Sort products, currently ${sort}`} onPress={() => setFilterSheet('sort')} style={styles.controlButton}>
          <SymbolView name={{ ios: 'arrow.up.arrow.down', android: 'sort', web: 'sort' }} tintColor={Brand.colors.ink} size={15} />
          <Text style={styles.controlButtonText}>{sort === 'popular' ? 'Popular' : sort === 'price-low' ? 'Price ↑' : 'Price ↓'}</Text>
        </Pressable>
      </View>

      {saveError ? <Text style={styles.inlineError}>{saveError}</Text> : null}
      {error && products.length ? (
        <Pressable onPress={retry} style={styles.inlineError}>
          <Text style={styles.inlineErrorText}>{error} · Tap to retry</Text>
        </Pressable>
      ) : null}
      {indexedSearch.term === search.trim() && indexedSearch.error && visibleProducts.length > 0 ? (
        <Pressable onPress={() => void fetchSearchPage(search.trim(), true)} style={styles.inlineError}>
          <Text style={styles.inlineErrorText}>{indexedSearch.error} · Tap to retry</Text>
        </Pressable>
      ) : null}
    </View>
  );

  const searchTerm = search.trim();
  const isFullCatalogSearch = searchTerm.length >= 2 && !savedOnly;
  const waitingForSearch = isFullCatalogSearch && (searchIsPending || indexedSearch.term !== searchTerm || indexedSearch.loading);
  const searchPageLoading = isFullCatalogSearch && waitingForSearch;

  useEffect(() => {
    if (!isFullCatalogSearch || searchIsPending || indexedSearch.term !== searchTerm || indexedSearch.loading || !indexedSearch.hasMore || visibleProducts.length > 0) return;
    void fetchSearchPage(searchTerm);
  }, [fetchSearchPage, indexedSearch, isFullCatalogSearch, searchIsPending, searchTerm, visibleProducts.length]);

  const empty = loading || waitingForSearch || (loadingMore && visibleProducts.length === 0) ? <ProductGridSkeleton /> : error ? (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>Catalog unavailable</Text>
      <Text style={styles.emptyBody}>{error}</Text>
      <Pressable onPress={retry} style={styles.retryButton}><Text style={styles.retryLabel}>Try again</Text></Pressable>
    </View>
  ) : isFullCatalogSearch && indexedSearch.term === searchTerm && indexedSearch.error ? (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>Search couldn’t finish</Text>
      <Text style={styles.emptyBody}>{indexedSearch.error}</Text>
      <Pressable onPress={() => void fetchSearchPage(searchTerm, true)} style={styles.retryButton}><Text style={styles.retryLabel}>Try again</Text></Pressable>
    </View>
  ) : products.length === 0 ? (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>The next collection is on its way.</Text>
      <Text style={styles.emptyBody}>New styles will appear here when the FootwearKart team adds them to the catalog.</Text>
    </View>
  ) : (
    <View style={styles.emptyState}>
      <Text style={styles.emptyTitle}>No styles match those filters.</Text>
      <Text style={styles.emptyBody}>Try another search or clear the selected brand and category.</Text>
      <Pressable onPress={() => { setSearch(''); setBrand('All'); setCategory('All'); }} style={styles.clearButton}><Text style={styles.clearButtonLabel}>Clear filters</Text></Pressable>
    </View>
  );

  return (
    <View style={[styles.screen, { backgroundColor: config?.appearance?.colors?.background || Brand.colors.canvas }]}>
      <StatusBar style="dark" />
      <FlatList
        key="catalog-grid"
        data={visibleProducts}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.productRow}
        contentContainerStyle={[styles.listContent, { paddingTop: insets.top + 18, paddingBottom: insets.bottom + 106 }]}
        ListHeaderComponent={header}
        ListEmptyComponent={savedOnly && (savedLoading || !savedReady) ? <ProductGridSkeleton /> : savedOnly && savedProductIds.length === 0 ? <View style={styles.emptyState}><Text style={styles.emptyTitle}>Save styles for your next order.</Text><Text style={styles.emptyBody}>Tap the heart on any footwear style to keep it here.</Text></View> : empty}
        refreshControl={<RefreshControl refreshing={loading && products.length > 0} onRefresh={retry} tintColor="#292824" />}
        onEndReached={() => {
          if (isFullCatalogSearch) {
            if (!searchIsPending && indexedSearch.term === searchTerm && indexedSearch.hasMore && !indexedSearch.loading) void fetchSearchPage(searchTerm);
          } else if (hasMore && !loadingMore) void loadMore();
        }}
        onEndReachedThreshold={1.2}
        ListFooterComponent={(searchPageLoading || (!isFullCatalogSearch && loadingMore)) && visibleProducts.length > 0 ? <ProductGridSkeleton rows={1} /> : null}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={7}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => <ProductCard product={item} isSaved={savedProductIds.includes(item.id)} onPress={() => { recordUserInteraction({ action: 'product.open', targetType: 'product', targetId: item.id, route: '/product/[productId]' }); router.push({ pathname: '/product/[productId]', params: { productId: item.id } }); }} onToggleSaved={() => toggleProductSaved(item)} />}
      />
      <ProductDetail key={selectedProduct?.id ?? 'no-product'} product={selectedProduct} isSaved={selectedProduct ? savedProductIds.includes(selectedProduct.id) : false} onToggleSaved={selectedProduct ? () => toggleProductSaved(selectedProduct) : () => {}} onOpenProduct={(nextProduct) => setManualSelectedProduct(nextProduct)} onClose={() => {
        setManualSelectedProduct(null);
        if (params.productId) router.replace('/explore');
      }} />
      <Modal visible={filterSheet !== null} transparent animationType="slide" onRequestClose={() => setFilterSheet(null)}>
        <View style={styles.filterScrim}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close filters" onPress={() => setFilterSheet(null)} style={StyleSheet.absoluteFill} />
          <View style={[styles.filterSheet, { paddingBottom: Math.max(insets.bottom, 18) }]}>
            <View style={styles.filterSheetHandle} />
            <View style={styles.filterSheetHeader}>
              <View><Text style={styles.filterSheetEyebrow}>REFINE YOUR VIEW</Text><Text style={styles.filterSheetTitle}>{filterSheet === 'brand' ? 'Choose a brand' : 'Sort footwear'}</Text></View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close filters" onPress={() => setFilterSheet(null)} style={styles.filterSheetClose}><SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} tintColor={Brand.colors.ink} size={16} /></Pressable>
            </View>
            {filterSheet === 'brand' ? <ScrollView style={styles.filterOptions} showsVerticalScrollIndicator={false}>
              {['All', ...brands].map((item) => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: brand === item }} onPress={() => { setBrand(item); recordUserInteraction({ action: 'brand.filter', targetType: 'brand', targetId: item, route: '/explore' }); setFilterSheet(null); }} style={styles.filterOption}>
                <Text style={[styles.filterOptionText, brand === item && styles.filterOptionTextSelected]}>{item === 'All' ? 'All brands' : item}</Text>
                {brand === item ? <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} tintColor={Brand.colors.primary} size={18} /> : null}
              </Pressable>)}
            </ScrollView> : <View style={styles.sortOptions}>
              {([{ value: 'popular', title: 'Popular', hint: 'Fast-moving styles first' }, { value: 'price-low', title: 'Price: low to high', hint: 'Lowest wholesale rate first' }, { value: 'price-high', title: 'Price: high to low', hint: 'Highest wholesale rate first' }] as const).map((option) => <Pressable key={option.value} accessibilityRole="button" accessibilityState={{ selected: sort === option.value }} onPress={() => { setSort(option.value); setFilterSheet(null); }} style={styles.filterOption}>
                <View><Text style={[styles.filterOptionText, sort === option.value && styles.filterOptionTextSelected]}>{option.title}</Text><Text style={styles.filterOptionHint}>{option.hint}</Text></View>
                {sort === option.value ? <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} tintColor={Brand.colors.primary} size={18} /> : null}
              </Pressable>)}
            </View>}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function FilterChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress} style={[styles.filterChip, selected && styles.filterChipSelected]}>
      <Text style={[styles.filterChipText, selected && styles.filterChipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function ProductCard({ product, isSaved, onPress, onToggleSaved }: { product: Product; isSaved: boolean; onPress: () => void; onToggleSaved: () => void }) {
  const imageSource = productImageSource(product.image);
  return (
    <View style={styles.productCard}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${product.brand} ${product.name}, wholesale ${formatPrice(product.price)} per pair`} onPress={onPress} style={({ pressed }) => [pressed && styles.productPressed]}>
        <View style={styles.productImageWrap}>
          {imageSource ? <CatalogProductImage source={imageSource} style={styles.productImage} /> : <View style={styles.imageFallback}><SymbolView name={{ ios: 'shoe', android: 'checkroom', web: 'checkroom' }} tintColor="#69738A" size={34} /></View>}
          {productAudience(product) && productAudience(product) !== 'unisex' ? <View style={styles.audienceBadge}><Text style={styles.audienceBadgeText}>{productAudience(product) === 'kids' ? 'KIDS FOOTWEAR' : productAudience(product) === 'women' ? 'WOMEN’S FOOTWEAR' : 'MEN’S FOOTWEAR'}</Text></View> : null}
          {product.fastMoving ? <View style={[styles.productBadge, productAudience(product) && productAudience(product) !== 'unisex' && styles.demandBadgeBelowAudience]}><Text style={styles.productBadgeText}>FAST MOVING</Text></View> : null}
          {productIsSoldOut(product) ? <View style={[styles.productBadge, styles.soldOutBadge]}><Text style={styles.soldOutBadgeText}>SOLD OUT</Text></View> : product.inventoryTracked ? <View style={[styles.productBadge, styles.stockBadge]}><Text style={styles.stockBadgeText}>{productStockSummary(product)} available</Text></View> : null}
        </View>
        <View style={styles.productInfo}>
          <Text numberOfLines={1} style={styles.productBrand}>{product.brand || product.category}</Text>
          <Text numberOfLines={2} style={styles.productName}>{product.name}</Text>
          <Text style={styles.wholesaleLabel}>WHOLESALE / PAIR</Text>
          <View style={styles.priceLine}>
            <Text style={styles.productPrice}>{formatPrice(product.price || product.netRate || 0)}</Text>
            {product.mrp ? <Text style={styles.productMrp}>{formatPrice(product.mrp)}</Text> : null}
          </View>
          <Text style={styles.productUnit}>MOQ {product.moq || 6} pairs · {pairsPerProductSet(product)} pairs / set</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={isSaved ? 'Remove from saved styles' : 'Save style'} accessibilityState={{ selected: isSaved }} onPress={onToggleSaved} style={styles.saveButton}>
        <SymbolView name={{ ios: isSaved ? 'heart.fill' : 'heart', android: isSaved ? 'favorite' : 'favorite_border', web: isSaved ? 'favorite' : 'favorite_border' }} tintColor={isSaved ? '#8E2721' : '#17234E'} size={17} />
      </Pressable>
    </View>
  );
}

function ProductDetail({ product, isSaved, onClose, onToggleSaved, onOpenProduct }: { product: Product | null; isSaved: boolean; onClose: () => void; onToggleSaved: () => void; onOpenProduct: (product: Product) => void }) {
  const insets = useSafeAreaInsets();
  const { add } = useCart();
  const { products, config } = useCatalog();
  const [selectedSetIndex, setSelectedSetIndex] = useState(0);
  const [setCount, setSetCount] = useState(1);
  const sizeOptions = useMemo<ProductSizeSet[]>(() => product
    ? product.sizeSets.length
      ? product.sizeSets.filter((set) => set.active !== false)
      : product.sizes.length ? [{ label: 'Available set', sizes: product.sizes, stockByWarehouse: product.stockByWarehouse }] : []
    : [], [product]);
  const selectedSet = sizeOptions[selectedSetIndex];
  const pairsPerSet = product ? pairsPerProductSet(product, selectedSet) : 1;
  const minimumPairs = product ? (selectedSet?.moq ?? product.moq) : 1;
  const minimumSets = product ? Math.max(1, Math.ceil(minimumPairs / pairsPerSet)) : 1;
  const chosenSets = Math.max(minimumSets, setCount);
  const unitPrice = selectedSet?.price ?? product?.price ?? product?.netRate ?? 0;
  const availableSets = product?.inventoryTracked ? (selectedSet ? sizeSetStock(selectedSet) : productStock(product)) : Number.POSITIVE_INFINITY;
  const selectedSetAvailable = Boolean(product && sizeSetIsAvailable(product, selectedSet) && chosenSets <= availableSets);
  const related = useMemo(() => product ? products.filter((candidate) => candidate.id !== product.id)
    .map((candidate) => ({ candidate, score: (candidate.category === product.category ? 4 : 0) + (candidate.brand === product.brand ? 3 : 0) + (candidate.type && candidate.type === product.type ? 2 : 0) + (candidate.fastMoving ? 1 : 0) }))
    .sort((a, b) => b.score - a.score).slice(0, 8).map(({ candidate }) => candidate) : [], [product, products]);

  return (
    <Modal animationType="slide" onRequestClose={onClose} transparent visible={Boolean(product)}>
      <View style={styles.modalScrim}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close product details" onPress={onClose} style={StyleSheet.absoluteFill} />
        {product ? (
          <View style={[styles.detailSheet, { paddingBottom: Math.max(insets.bottom, 18) }]}>
            <View style={styles.sheetHandle} />
            <View style={styles.detailActions}>
              <Pressable accessibilityRole="button" accessibilityLabel={isSaved ? 'Remove from saved styles' : 'Save style'} onPress={onToggleSaved} style={styles.detailSaveButton}>
                <SymbolView name={{ ios: isSaved ? 'heart.fill' : 'heart', android: isSaved ? 'favorite' : 'favorite_border', web: isSaved ? 'favorite' : 'favorite_border' }} tintColor={isSaved ? '#8E2721' : '#101B5A'} size={17} />
                <Text style={styles.detailSaveText}>{isSaved ? 'Saved' : 'Save style'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Close product details" onPress={onClose} style={styles.closeButton}>
                <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} tintColor="#101B5A" size={17} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.detailImageWrap}><ProductMediaGallery product={product} height={250} /></View>
              <Text style={styles.detailBrand}>{product.brand} · {product.category}</Text>
              <Text style={styles.detailName}>{product.name}</Text>
              {product.articleNumber ? <Text style={styles.articleNumber}>ARTICLE {product.articleNumber}</Text> : null}
              <View style={styles.detailPriceLine}>
                <View><Text style={styles.detailPriceLabel}>WHOLESALE RATE / PAIR</Text><Text style={styles.detailPrice}>{formatPrice(product.price || product.netRate || 0)}</Text></View>
                {product.mrp ? <View style={styles.detailMrpWrap}><Text style={styles.detailPriceLabel}>M.R.P.</Text><Text style={styles.detailMrp}>{formatPrice(product.mrp)}</Text></View> : null}
              </View>
              <View style={styles.specBlock}>
                <Text style={styles.specTitle}>Order details</Text>
                <Text style={styles.specBody}>Minimum order · {minimumPairs} pairs. Each +1 adds one set ({pairsPerSet} pairs).</Text>
                {product.prebookAvailable ? <Text style={styles.prebook}>Prebook available · {product.prebookDelivery || 'Delivery details on confirmation'}</Text> : null}
              </View>
              {config?.offers.filter((offer) => offer.kind !== 'cart_reward' && offer.productId === product.id).map((offer) => <View key={offer.id} style={styles.offerCard}><Text style={styles.offerLabel}>{offer.kind === 'quantity_discount' ? 'VOLUME OFFER' : 'PRODUCT REWARD'}</Text><Text style={styles.offerTitle}>{offer.title}</Text>{offer.description ? <Text style={styles.specBody}>{offer.description}</Text> : null}{offer.kind === 'quantity_discount' && offer.minimumPairs ? <Text style={styles.offerMeta}>Buy {offer.minimumPairs}+ pairs{offer.discountPercent ? ` · extra ${offer.discountPercent}% off` : ''}</Text> : null}{offer.image && productImageSource(offer.image) ? <Image source={productImageSource(offer.image)} contentFit="contain" cachePolicy="memory-disk" style={styles.offerImage} /> : null}</View>)}
              {sizeOptions.length ? (
                <View style={styles.specBlock}>
                  <Text style={styles.specTitle}>Choose a set</Text>
                  <View style={styles.sizeOptionList}>
                    {sizeOptions.map((set, index) => <Pressable key={set.id || `${set.label}-${index}`} accessibilityRole="radio" accessibilityState={{ selected: selectedSetIndex === index }} onPress={() => { setSelectedSetIndex(index); setSetCount(Math.max(1, Math.ceil((set.moq ?? product.moq) / pairsPerProductSet(product, set)))); }} style={[styles.sizeOption, selectedSetIndex === index && styles.sizeOptionSelected]}>
                      <View style={styles.sizeOptionHeader}><Text style={[styles.sizeSetName, selectedSetIndex === index && styles.sizeSetNameSelected]}>{set.label}</Text><Text style={[styles.sizeOptionMark, selectedSetIndex === index && styles.sizeOptionMarkSelected]}>{selectedSetIndex === index ? '✓' : ''}</Text></View>
                      <Text style={styles.sizeSetSizes}>{set.sizes.join('  ·  ')}</Text>
                      <Text style={styles.sizeSetDescription}>Sizes included in one set · {pairsPerProductSet(product, set)} pairs</Text>
                      {product.inventoryTracked ? <Text style={styles.sizeSetDescription}>{sizeSetStock(set)} sets available</Text> : null}
                      {set.description ? <Text style={styles.sizeSetDescription}>{set.description}</Text> : null}
                    </Pressable>)}
                  </View>
                </View>
              ) : null}
              <View style={styles.specBlock}>
                <View style={styles.quantityHeading}><View><Text style={styles.specTitle}>Order quantity</Text><Text style={styles.specBody}>Minimum {minimumPairs} pairs · {chosenSets * pairsPerSet} pairs selected</Text></View>
                  <View style={styles.stepper}><Pressable accessibilityRole="button" accessibilityLabel="Remove one set" disabled={chosenSets <= minimumSets} onPress={() => setSetCount((count) => Math.max(minimumSets, count - 1))} style={[styles.stepperButton, chosenSets <= minimumSets && styles.stepperDisabled]}><Text style={styles.stepperGlyph}>−</Text></Pressable><Text style={styles.stepperValue}>{chosenSets} {chosenSets === 1 ? 'set' : 'sets'}</Text><Pressable accessibilityRole="button" accessibilityLabel="Add one set" disabled={chosenSets >= availableSets} onPress={() => setSetCount((count) => Math.max(minimumSets, count) + 1)} style={[styles.stepperButton, chosenSets >= availableSets && styles.stepperDisabled]}><Text style={styles.stepperGlyph}>+</Text></Pressable></View>
                </View>
              </View>
              {product.description ? <View style={styles.specBlock}><Text style={styles.specTitle}>About this style</Text><Text style={styles.specBody}>{product.description}</Text></View> : null}
              {related.length ? <View style={styles.relatedSection}><Text style={styles.specTitle}>You may also like</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.relatedRail}>{related.map((candidate) => { const source = productImageSource(candidate.images[0] || candidate.image); return <Pressable key={candidate.id} accessibilityRole="button" onPress={() => onOpenProduct(candidate)} style={styles.relatedCard}>{source ? <CatalogProductImage source={source} style={styles.relatedImage} /> : <View style={styles.relatedImage} />}<Text numberOfLines={1} style={styles.relatedBrand}>{candidate.brand || candidate.category}</Text><Text numberOfLines={2} style={styles.relatedName}>{candidate.name}</Text><Text style={styles.relatedPrice}>{formatPrice(candidate.price || candidate.netRate || 0)} / pair</Text><Text style={styles.specBody}>1 set = 6 pairs</Text></Pressable>; })}</ScrollView></View> : null}
            </ScrollView>
            <Pressable accessibilityRole="button" disabled={unitPrice <= 0 || !selectedSetAvailable} onPress={() => { if (product && add(product, selectedSet, chosenSets)) onClose(); }} style={({ pressed }) => [styles.doneButton, (unitPrice <= 0 || !selectedSetAvailable) && styles.buttonDisabled, pressed && styles.productPressed]}><Text style={styles.doneButtonLabel}>{unitPrice <= 0 ? 'Price unavailable' : !selectedSetAvailable ? 'Sold out' : `Add ${chosenSets * pairsPerSet} pairs · ${formatPrice(chosenSets * pairsPerSet * unitPrice)}`}</Text></Pressable>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function formatPrice(value: number) {
  return `₹${Math.round(value).toLocaleString('en-IN')}`;
}

function categoryHeroImage(category: string) {
  const value = category.toLowerCase();
  if (value.includes('hawai')) return require('@/assets/images/category-hawai.jpg');
  if (value.includes('sneaker')) return require('@/assets/images/category-sneakers.jpg');
  if (value.includes('run') || value.includes('sport')) return require('@/assets/images/category-running-shoes.jpg');
  if (value.includes('sandal')) return require('@/assets/images/category-sandals.jpg');
  if (value.includes('slipper') || value.includes('slide')) return require('@/assets/images/category-slides.jpg');
  if (value.includes('clog') || value.includes('eva')) return require('@/assets/images/category-clogs.jpg');
  return require('@/assets/images/category-formal-shoes.jpg');
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Brand.colors.canvas },
  listContent: { alignSelf: 'center', width: '100%', maxWidth: 820, paddingHorizontal: 18, gap: 13 },
  listHeader: { gap: 16, marginBottom: 5 },
  heading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 },
  eyebrow: { color: Brand.colors.primary, fontSize: 9, fontWeight: '800', letterSpacing: 1.25 },
  title: { marginTop: 4, color: Brand.colors.ink, fontSize: 31, lineHeight: 37, fontWeight: '800', letterSpacing: -0.9 },
  subheading: { marginTop: 3, color: Brand.colors.secondary, fontSize: 12, lineHeight: 17 },
  countMark: { minWidth: 56, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 9, paddingVertical: 7, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: Brand.colors.line },
  countMarkValue: { color: Brand.colors.ink, fontSize: 13, lineHeight: 16, fontWeight: '800' },
  countMarkLabel: { color: Brand.colors.secondary, fontSize: 9, fontWeight: '600' },
  searchBox: { height: 50, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 15, borderRadius: 15, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: Brand.colors.line },
  searchInput: { flex: 1, paddingVertical: 0, color: Brand.colors.ink, fontSize: 13 },
  categoryHero: { height: 150, overflow: 'hidden', borderRadius: 20, backgroundColor: Brand.colors.tint },
  filterSection: { gap: 8 },
  filterLabel: { color: Brand.colors.ink, fontSize: 12, fontWeight: '700' },
  chipRail: { gap: 7, paddingRight: 18 },
  filterChip: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 999, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: Brand.colors.line },
  filterChipSelected: { backgroundColor: Brand.colors.primary },
  filterChipText: { color: Brand.colors.ink, fontSize: 12, fontWeight: '600' },
  filterChipTextSelected: { color: '#FFFFFF' },
  resultsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 2 },
  resultsTitle: { color: Brand.colors.ink, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  resultsCount: { marginTop: 2, color: Brand.colors.secondary, fontSize: 10, fontWeight: '500' },
  filterActionRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  savedFilter: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: Brand.colors.line },
  savedFilterSelected: { backgroundColor: Brand.colors.primary },
  savedFilterText: { color: Brand.colors.ink, fontSize: 10, fontWeight: '700' },
  savedFilterTextSelected: { color: '#FFFFFF' },
  controlButton: { minHeight: 36, flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 8, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: Brand.colors.line },
  controlButtonText: { flexShrink: 1, color: Brand.colors.ink, fontSize: 10, fontWeight: '700' },
  inlineError: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: '#F5EEE5' },
  inlineErrorText: { color: '#694F2E', fontSize: 11 },
  filterScrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(13,22,43,0.34)' },
  filterSheet: { maxHeight: '78%', paddingHorizontal: 22, paddingTop: 10, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: '#FFFFFF' },
  filterSheetHandle: { width: 38, height: 4, alignSelf: 'center', marginBottom: 16, borderRadius: 4, backgroundColor: '#D7DCE6' },
  filterSheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: Brand.colors.line },
  filterSheetEyebrow: { color: Brand.colors.secondary, fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  filterSheetTitle: { marginTop: 4, color: Brand.colors.ink, fontSize: 21, fontWeight: '800', letterSpacing: -0.4 },
  filterSheetClose: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: Brand.colors.canvas },
  filterOptions: { maxHeight: '68%', marginTop: 8 },
  sortOptions: { gap: 2, paddingTop: 8 },
  filterOption: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: '#F0F2F6' },
  filterOptionText: { color: Brand.colors.ink, fontSize: 13, fontWeight: '600' },
  filterOptionTextSelected: { color: Brand.colors.primary, fontWeight: '800' },
  filterOptionHint: { marginTop: 3, color: Brand.colors.secondary, fontSize: 10 },
  productRow: { gap: 14, alignItems: 'stretch' },
  productCard: { position: 'relative', flex: 1, minWidth: 0, overflow: 'hidden', marginBottom: 6, borderRadius: 19, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E9EDF4' },
  productPressed: { opacity: 0.8 },
  saveButton: { position: 'absolute', top: 9, right: 9, width: 33, height: 33, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.97)', elevation: 2 },
  productImageWrap: { aspectRatio: 0.98, overflow: 'hidden', borderRadius: 18, backgroundColor: '#FFFFFF' },
  productImage: { width: '100%', height: '100%' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  productBadge: { position: 'absolute', top: 9, left: 9, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.96)' },
  audienceBadge: { position: 'absolute', top: 9, left: 9, maxWidth: '78%', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(20,29,55,0.82)' },
  audienceBadgeText: { color: '#FFFFFF', fontSize: 8, fontWeight: '900', letterSpacing: 0.35 },
  demandBadgeBelowAudience: { top: 36 },
  soldOutBadge: { top: 38, backgroundColor: '#A32A35' },
  soldOutBadgeText: { color: '#FFFFFF', fontSize: 8, fontWeight: '800' },
  stockBadge: { top: 9, right: 9, left: undefined, backgroundColor: '#E8F7EF' },
  stockBadgeText: { color: '#178454', fontSize: 8, fontWeight: '800' },
  productBadgeText: { color: '#17234E', fontSize: 8, fontWeight: '800', letterSpacing: 0.4 },
  productInfo: { gap: 5, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 13 },
  productBrand: { color: Brand.colors.secondary, fontSize: 9, fontWeight: '700', letterSpacing: 0.55, textTransform: 'uppercase' },
  productName: { minHeight: 36, color: Brand.colors.ink, fontSize: 12, fontWeight: '700', lineHeight: 17 },
  wholesaleLabel: { marginTop: 1, color: '#69738A', fontSize: 8, fontWeight: '800', letterSpacing: 0.8 },
  priceLine: { flexDirection: 'row', alignItems: 'baseline', gap: 7 },
  productPrice: { color: Brand.colors.ink, fontSize: 16, fontWeight: '900' },
  productMrp: { color: '#89867E', fontSize: 10, textDecorationLine: 'line-through' },
  productUnit: { color: '#69738A', fontSize: 9, lineHeight: 13 },
  emptyState: { alignItems: 'center', gap: 8, paddingHorizontal: 24, paddingVertical: 44 },
  emptyTitle: { color: '#101B5A', fontSize: 17, fontWeight: '700', textAlign: 'center' },
  emptyBody: { maxWidth: 300, color: '#69738A', fontSize: 12, lineHeight: 18, textAlign: 'center' },
  retryButton: { marginTop: 6, paddingHorizontal: 17, paddingVertical: 10, borderRadius: 15, backgroundColor: '#101B5A' },
  retryLabel: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  clearButton: { padding: 8 },
  clearButtonLabel: { color: '#625F58', fontSize: 12, fontWeight: '700' },
  modalScrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(15,15,13,0.36)' },
  detailSheet: { maxHeight: '92%', paddingHorizontal: 22, paddingTop: 10, borderTopLeftRadius: 32, borderTopRightRadius: 32, backgroundColor: '#FFFFFF' },
  sheetHandle: { width: 38, height: 4, alignSelf: 'center', marginBottom: 8, borderRadius: 4, backgroundColor: '#C8D4EA' },
  detailActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 3 },
  detailSaveButton: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, borderRadius: 18, backgroundColor: '#F0F5FF' },
  detailSaveText: { color: '#101B5A', fontSize: 11, fontWeight: '700' },
  closeButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-end', marginBottom: 3, borderRadius: 18, backgroundColor: '#F0F5FF' },
  detailImageWrap: { height: 205, overflow: 'hidden', borderRadius: 26, backgroundColor: '#FFFFFF' },
  detailImage: { width: '100%', height: '100%' },
  detailImageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  relatedSection: { gap: 10, paddingTop: 16, paddingBottom: 8 },
  relatedRail: { gap: 10, paddingRight: 6 },
  relatedCard: { width: 150, padding: 12, borderRadius: 22, backgroundColor: Brand.colors.canvas },
  relatedImage: { width: '100%', height: 110, borderRadius: 17, backgroundColor: '#FFFFFF' },
  relatedBrand: { marginTop: 7, color: '#827D73', fontSize: 9, fontWeight: '700' },
  relatedName: { minHeight: 30, marginTop: 3, color: '#24221E', fontSize: 10, fontWeight: '700' },
  relatedPrice: { marginTop: 5, color: '#4D493F', fontSize: 9, fontWeight: '700' },
  offerCard: { gap: 7, marginTop: 12, padding: 16, borderRadius: 20, backgroundColor: Brand.colors.tint },
  offerLabel: { color: '#9A6A1F', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  offerTitle: { color: '#28251F', fontSize: 14, fontWeight: '800' },
  offerMeta: { color: '#62553D', fontSize: 11, fontWeight: '700' },
  offerImage: { width: 96, height: 84, borderRadius: 16, backgroundColor: '#FFFFFF' },
  detailBrand: { marginTop: 18, color: '#69738A', fontSize: 10, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase' },
  detailName: { marginTop: 5, color: '#101B5A', fontSize: 25, fontWeight: '700', letterSpacing: -0.5 },
  articleNumber: { marginTop: 6, color: '#69738A', fontSize: 9, fontWeight: '700', letterSpacing: 1 },
  detailPriceLine: { flexDirection: 'row', alignItems: 'center', gap: 22, marginTop: 20, paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#E6ECF8' },
  detailPriceLabel: { color: '#69738A', fontSize: 9, fontWeight: '700', letterSpacing: 0.9 },
  detailPrice: { marginTop: 3, color: '#101B5A', fontSize: 24, fontWeight: '800' },
  detailMrpWrap: { paddingLeft: 18, borderLeftWidth: 1, borderColor: '#E6ECF8' },
  detailMrp: { marginTop: 5, color: '#69738A', fontSize: 15, textDecorationLine: 'line-through' },
  specBlock: { gap: 7, paddingVertical: 15, borderBottomWidth: 1, borderColor: '#E6ECF8' },
  specTitle: { color: '#201F1B', fontSize: 14, fontWeight: '700' },
  specBody: { color: '#68655E', fontSize: 12, lineHeight: 18 },
  prebook: { color: '#745C2F', fontSize: 11, fontWeight: '600' },
  sizeSetRow: { gap: 3, paddingVertical: 4 },
  sizeSetName: { color: '#2A2924', fontSize: 12, fontWeight: '600' },
  sizeOptionList: { gap: 8 },
  sizeOption: { gap: 8, padding: 14, borderWidth: 1, borderColor: Brand.colors.line, borderRadius: 18, backgroundColor: '#FFFFFF' },
  sizeOptionSelected: { borderColor: Brand.colors.primary, backgroundColor: Brand.colors.tint },
  sizeOptionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sizeSetNameSelected: { color: '#101B5A' },
  sizeOptionMark: { width: 19, height: 19, textAlign: 'center', textAlignVertical: 'center', borderWidth: 1, borderColor: '#C8D4EA', borderRadius: 10, color: '#FFFFFF', fontSize: 11, lineHeight: 17 },
  sizeOptionMarkSelected: { borderColor: '#063DBA', backgroundColor: '#063DBA', color: '#FFFFFF' },
  sizeSetSizes: { color: '#68655E', fontSize: 11 },
  sizeSetDescription: { color: '#86837B', fontSize: 10 },
  quantityHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  stepperButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: '#FFFFFF' },
  stepperDisabled: { opacity: 0.4 },
  stepperGlyph: { color: '#101B5A', fontSize: 18, lineHeight: 20 },
  stepperValue: { minWidth: 16, color: '#101B5A', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  buttonDisabled: { opacity: 0.48 },
  doneButton: { minHeight: 56, alignItems: 'center', justifyContent: 'center', marginTop: 12, paddingHorizontal: 12, borderRadius: 999, backgroundColor: Brand.colors.primary },
  doneButtonLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
