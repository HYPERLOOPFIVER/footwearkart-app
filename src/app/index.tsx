import { Image } from 'expo-image';
import { Satisfy_400Regular } from '@expo-google-fonts/satisfy/400Regular';
import { useFonts as useSatisfyFonts } from '@expo-google-fonts/satisfy/useFonts';
import { LinearGradient } from 'expo-linear-gradient';
import { SymbolView } from 'expo-symbols';
import { StatusBar } from 'expo-status-bar';
import { router, useIsFocused } from 'expo-router';
import { createContext, memo, useCallback, useContext, useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, interpolate, runOnJS, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { doc, onSnapshot } from 'firebase/firestore';
import { Colors } from '@/constants/theme';
import { useLaunchSplash } from '@/components/launch-splash-context';
import { LocalizedText as Text } from '@/components/localized-text';
import { useCatalog } from '@/components/catalog-provider';
import { CatalogProductImage, ProductRailSkeleton } from '@/components/catalog-skeleton';
import { useSavedProducts } from '@/components/saved-products-context';
import { db } from '@/lib/firebase';
import { isProductVisible, isWalkarooProduct, pairsPerProductSet, productImageSource, productIsSoldOut, productMatchesCategory, productStockSummary, type Product } from '@/lib/catalog';
import { searchCatalog } from '@/lib/catalog-search';
import { recordUserInteraction } from '@/lib/user-activity';

type FeedSection = { id: string; title: string; subtitle?: string; products: Product[]; loading?: boolean };
type HomeFeedSection = FeedSection & { eyebrow: string; onSeeAll: () => void; seeAllLabel?: string; loading?: boolean; layout?: 'rail' | 'grid' };
type LegalDocument = 'privacy' | 'terms';
type HomeSearchState = { value: string; onChangeText: (value: string) => void };
const HomeSearchStateContext = createContext<HomeSearchState | null>(null);

function HomeSearchStateProvider({ children }: { children: ReactNode }) {
  const [value, onChangeText] = useState('');
  const searchState = useMemo(() => ({ value, onChangeText }), [onChangeText, value]);
  return <HomeSearchStateContext.Provider value={searchState}>{children}</HomeSearchStateContext.Provider>;
}

function useHomeSearchState() {
  const state = useContext(HomeSearchStateContext);
  if (!state) throw new Error('HomeSearch must be used inside HomeSearchStateProvider');
  return state;
}

const WINTER_SNOW = [
  { left: '3%', delay: 0, duration: 9200, size: 2.5, drift: 13, opacity: 0.48, crystal: false },
  { left: '10%', delay: 1800, duration: 7200, size: 5, drift: 22, opacity: 0.72, crystal: false },
  { left: '17%', delay: 4300, duration: 10600, size: 15, drift: 18, opacity: 0.66, crystal: true },
  { left: '25%', delay: 900, duration: 8200, size: 3, drift: 16, opacity: 0.55, crystal: false },
  { left: '32%', delay: 3100, duration: 6900, size: 6, drift: 25, opacity: 0.82, crystal: false },
  { left: '40%', delay: 5600, duration: 9900, size: 12, drift: 14, opacity: 0.58, crystal: true },
  { left: '47%', delay: 1200, duration: 7600, size: 3.5, drift: 19, opacity: 0.62, crystal: false },
  { left: '54%', delay: 3700, duration: 11200, size: 2.5, drift: 11, opacity: 0.42, crystal: false },
  { left: '61%', delay: 700, duration: 7300, size: 5, drift: 23, opacity: 0.76, crystal: false },
  { left: '68%', delay: 4900, duration: 9700, size: 14, drift: 17, opacity: 0.64, crystal: true },
  { left: '75%', delay: 2300, duration: 6800, size: 3, drift: 17, opacity: 0.58, crystal: false },
  { left: '82%', delay: 6200, duration: 10500, size: 2.5, drift: 12, opacity: 0.44, crystal: false },
  { left: '89%', delay: 1400, duration: 7900, size: 5.5, drift: 24, opacity: 0.78, crystal: false },
  { left: '96%', delay: 5300, duration: 9000, size: 13, drift: 15, opacity: 0.6, crystal: true },
] as const;
const WINTER_CATEGORY_TILES: { id: string; label: string; image: number; category: string; search?: string; backgroundColor?: string }[] = [
  { id: 'premium-sneakers', label: 'Sneakers', image: require('@/assets/images/winter-campaign/premium-sneakers.png'), category: 'Sneakers' },
  { id: 'school-shoes', label: 'School Shoes', image: require('@/assets/images/winter-campaign/school-shoes.png'), category: 'School Shoes', backgroundColor: '#F7F7F7' },
  { id: 'mens-sandals', label: 'Men’s Sandals', image: require('@/assets/images/winter-campaign/mens-sandals.png'), category: 'Men’s Sandals' },
  { id: 'womens-winter-bellies', label: 'Women’s Bellies', image: require('@/assets/images/winter-campaign/womens-winter-bellies-v2.png'), category: 'Women’s Winter Bellies', backgroundColor: '#FEFEFE' },
  { id: 'sliders', label: 'Sliders', image: require('@/assets/images/winter-campaign/sliders.png'), category: 'Sliders', backgroundColor: '#F1F1F1' },
];
const LEGAL_DOCUMENTS: Record<LegalDocument, { title: string; intro: string; sections: { title: string; body: string }[] }> = {
  privacy: {
    title: 'Privacy Policy',
    intro: 'FootwearKart uses your information to run your retailer account, personalize the catalogue and manage orders.',
    sections: [
      { title: 'Information you provide', body: 'This can include your name, mobile number, store name and location, footwear categories, buying preferences, saved styles, cart contents, order details and payment receipts you upload.' },
      { title: 'Recent app activity', body: 'When signed in, the app saves recent product opens, category and brand selections, search submissions and cart actions to improve the retailer experience. Search text is not saved. The account keeps the latest 100 activity events and action totals.' },
      { title: 'Information used for delivery', body: 'If you grant location permission during checkout, the app uses your current location to estimate delivery time. The app does not save those coordinates. You can instead use the location saved in your retailer profile.' },
      { title: 'How information is used', body: 'We use this information to maintain your account, show relevant styles, create and manage orders, review payment receipts, provide support and protect the service.' },
      { title: 'Firebase and payments', body: 'Firebase Authentication, Firestore and Storage process account, catalogue, cart, recent activity, order and receipt data. Payments are completed separately in your UPI or banking app; FootwearKart does not collect your UPI PIN or banking password.' },
      { title: 'Your choices', body: 'You can edit retailer profile details in the app and deny location permission. For account or data requests, contact FootwearKart through its official support channels.' },
    ],
  },
  terms: {
    title: 'Terms of Service',
    intro: 'FootwearKart provides a wholesale footwear catalogue and retailer ordering tools. By using the app, you agree to these terms.',
    sections: [
      { title: 'Retailer account', body: 'Provide accurate contact and store details, keep your sign-in credentials private and use your account only for activity you are authorized to make.' },
      { title: 'Catalogue and pricing', body: 'Styles, sets, wholesale prices, minimum quantities and availability are shown from the live catalogue and may change. The app checks current product details again when you place an order.' },
      { title: 'Orders and delivery', body: 'Submitting an order records your requested items, delivery address and payment choice. Orders may require payment or receipt review before confirmation. Delivery estimates and charges depend on the order and destination; the app displays applicable details at checkout.' },
      { title: 'Payments and receipts', body: 'UPI payments are completed in your chosen payment app. Bank transfers are made through your bank. For payment options that require proof, upload an accurate receipt so FootwearKart can review it. Never share your UPI PIN or banking password in the app.' },
      { title: 'Acceptable use', body: 'Do not misuse the app, interfere with its operation, submit false order or payment information, or attempt to access another retailer’s account or data.' },
      { title: 'Changes and support', body: 'FootwearKart may update catalogue details, app features and these terms. For help with an account or order, use FootwearKart’s official support channels.' },
    ],
  },
};

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const [satisfyLoaded] = useSatisfyFonts({ Satisfy_400Regular });
  const [winterBannerWidth, setWinterBannerWidth] = useState(0);
  const [stickySearchVisible, setStickySearchVisible] = useState(false);
  const stickyVisible = useSharedValue(false);
  const stickyProgress = useSharedValue(0);
  const stickySearchThreshold = insets.top + 72;
  const { preferences } = useLaunchSplash();
  const { products, curatedProducts, curatedLoading, config, loading, loadingMore, hasMore, loadMore, error } = useCatalog();
  const { user } = useSavedProducts();
  const [legalDocument, setLegalDocument] = useState<LegalDocument | null>(null);
  const [retailerProfile, setRetailerProfile] = useState<{ userId: string; categories: string[]; buyingRange: string; location: string; businessName: string } | null>(null);

  useEffect(() => {
    if (!user || !db) return;
    return onSnapshot(doc(db, 'users', user.uid), (snapshot) => {
      const categoriesValue = snapshot.data()?.categories;
      const profile = snapshot.data();
      setRetailerProfile({
        userId: user.uid,
        categories: Array.isArray(categoriesValue) ? categoriesValue.filter((value): value is string => typeof value === 'string') : [],
        buyingRange: typeof profile?.buyingRange === 'string' ? profile.buyingRange : '',
        location: typeof profile?.location === 'string' ? profile.location : '',
        businessName: typeof profile?.businessName === 'string' ? profile.businessName : '',
      });
    }, () => setRetailerProfile({ userId: user.uid, categories: [], buyingRange: '', location: '', businessName: '' }));
  }, [user]);

  const retailerPreferences = retailerProfile?.userId === user?.uid ? retailerProfile : null;
  const retailerCategories = retailerPreferences?.categories.length ? retailerPreferences.categories : preferences.categories;
  const buyingRange = retailerPreferences?.buyingRange || preferences.buyingRange;
  const retailerBusinessName = retailerPreferences?.businessName || preferences.businessName;
  const preferredPriceRange = useMemo(() => {
    const values: Record<string, [number, number]> = {
      '₹100–200': [100, 200],
      '₹200–500': [200, 500],
      '₹500–2,000+': [500, 2000],
    };
    return values[buyingRange] ?? null;
  }, [buyingRange]);
  const rankedProducts = useMemo(() => {
    const unique = new Map<string, Product>();
    [...curatedProducts, ...products].filter(isProductVisible).forEach((product) => unique.set(product.id, product));
    const score = (product: Product) => {
      const categoryFit = retailerCategories.some((category) => productMatchesCategory(product, category)) ? 10_000 : 0;
      const consumerPrice = product.mrp || product.price || product.netRate || 0;
      const priceFit = preferredPriceRange && consumerPrice >= preferredPriceRange[0] && consumerPrice <= preferredPriceRange[1] ? 800 : 0;
      const demandScore = product.demandRank ? Math.max(0, 1_000 - product.demandRank) : 0;
      return categoryFit + priceFit + (product.fastMoving ? 500 : 0) + demandScore + Math.log1p(product.unitsSold) * 20;
    };
    return [...unique.values()].sort((a, b) => score(b) - score(a));
  }, [curatedProducts, preferredPriceRange, products, retailerCategories]);

  const productById = useMemo(() => new Map(rankedProducts.map((product) => [product.id, product])), [rankedProducts]);
  const adminSections = useMemo<FeedSection[]>(() => (config?.sectionCatalogues ?? [])
    .filter((section) => section.active && section.productIds.length > 0 && !/^high demand$/i.test(section.title.trim()))
    .map((section) => {
      const sectionProducts = section.productIds.map((id) => productById.get(id)).filter((product): product is Product => Boolean(product)).slice(0, 10);
      return {
        id: section.id,
        title: section.title,
        subtitle: section.subtitle,
        products: sectionProducts,
        loading: curatedLoading && sectionProducts.length === 0,
      };
    })
    .filter((section) => section.products.length > 0 || section.loading), [config?.sectionCatalogues, curatedLoading, productById]);

  const recentArrivals = useMemo(() => products.filter(isProductVisible)
    .sort((left, right) => (right.createdAt ?? 0) - (left.createdAt ?? 0))
    .slice(0, 8), [products]);
  const winterFootwearProducts = useMemo(() => rankedProducts
    .filter((product) => /boot|sneaker|trainer|running shoe|sports shoe|formal shoe|casual shoe|school shoe|closed shoe|loafer|clog/i.test(`${product.name} ${product.category}`))
    .slice(0, 10), [rankedProducts]);
  const trendingProducts = useMemo(() => (config?.trendingProductIds ?? [])
    .flatMap((id) => {
      const product = productById.get(id);
      return product && isProductVisible(product) ? [product] : [];
    })
    .slice(0, 12), [config?.trendingProductIds, productById]);
  const trendingProductsLoading = Boolean((config?.trendingProductIds.length ?? 0) > 0 && curatedLoading && !trendingProducts.length);
  const womenPickProducts = useMemo(() => (config?.womenPickProductIds ?? [])
    .flatMap((id) => {
      const product = productById.get(id);
      return product && isProductVisible(product) ? [product] : [];
    })
    .slice(0, 12), [config?.womenPickProductIds, productById]);
  const womenPickProductsLoading = Boolean((config?.womenPickProductIds.length ?? 0) > 0 && curatedLoading && !womenPickProducts.length);
  const searchProducts = useMemo(() => {
    const unique = new Map<string, Product>();
    [...curatedProducts, ...products].forEach((product) => unique.set(product.id, product));
    return [...unique.values()];
  }, [curatedProducts, products]);
  const appearance = config?.appearance;
  const themeBackground = appearance?.colors?.background || colors.paper;
  const themeText = appearance?.colors?.text || colors.ink;
  const homeSections = useMemo<HomeFeedSection[]>(() => {
    const sections: HomeFeedSection[] = [];
    if (winterFootwearProducts.length || loading || curatedLoading) {
      sections.push({ id: 'winter-footwear-edit', title: 'High Demand', eyebrow: 'WINTER FOOTWEAR', subtitle: 'Fast-moving styles for your store.', products: winterFootwearProducts, onSeeAll: () => router.navigate('/trending-wholesale'), seeAllLabel: 'See fast-moving styles', loading: loading || curatedLoading });
    }
    if (appearance?.home?.showNewArrivals !== false && recentArrivals.length) {
      sections.push({ id: 'new-arrivals', title: 'New Arrivals', eyebrow: 'RECENTLY ADDED', products: recentArrivals.slice(0, 4), onSeeAll: () => router.navigate('/new-arrivals'), seeAllLabel: 'See All New Arrivals' });
    }
    if (trendingProducts.length || trendingProductsLoading) {
      sections.push({ id: 'trending-products', title: 'Trending Products', eyebrow: 'CURATED · VIRAL · HIGH DEMAND', subtitle: 'Retailer picks with strong customer pull.', products: trendingProducts, onSeeAll: () => router.navigate('/trending-viral'), seeAllLabel: 'See all trending products', loading: trendingProductsLoading });
    }
    sections.push(...adminSections.map((section) => ({ ...section, id: `catalog-${section.id}`, eyebrow: 'SELECTED FOR RETAILERS', onSeeAll: () => router.navigate('/explore') })));
    if (womenPickProducts.length || womenPickProductsLoading) {
      sections.push({ id: 'women-picks', title: 'Top Picks for Women’s Footwear', eyebrow: 'WOMEN’S EDIT', subtitle: 'Styles selected for your women’s footwear range.', products: womenPickProducts, onSeeAll: () => router.navigate('/women-picks'), seeAllLabel: 'See all women picks', loading: womenPickProductsLoading });
    }
    sections.push({ id: 'all-footwear', title: 'All Footwear', eyebrow: 'FULL CATALOG', subtitle: 'Every footwear style, with more loading as you scroll.', products: rankedProducts, onSeeAll: () => router.navigate('/explore'), seeAllLabel: 'Discover all footwear', loading: loading && !rankedProducts.length, layout: 'grid' });
    return sections;
  }, [adminSections, appearance?.home?.showNewArrivals, curatedLoading, loading, rankedProducts, recentArrivals, trendingProducts, trendingProductsLoading, womenPickProducts, womenPickProductsLoading, winterFootwearProducts]);
  const renderHomeSection = useCallback(({ item }: { item: HomeFeedSection }) => (
    <ProductSection title={item.title} eyebrow={item.eyebrow} subtitle={item.subtitle} products={item.products} onSeeAll={item.onSeeAll} loading={item.loading} seeAllLabel={item.seeAllLabel} layout={item.layout} />
  ), []);
  const openSearch = useCallback((value = '') => {
    recordUserInteraction({ action: 'search.submit', targetType: 'catalog', route: '/explore' });
    router.push({ pathname: '/explore', params: value.trim() ? { search: value.trim() } : {} });
  }, []);
  const openAllSearchResults = useCallback((value: string) => {
    const term = value.trim();
    recordUserInteraction({ action: 'search.submit', targetType: 'catalog', route: '/search-results' });
    router.push({ pathname: '/search-results', params: term ? { search: term } : {} });
  }, []);
  const onHomeScroll = useAnimatedScrollHandler({
    onScroll: (event) => {
      const offsetY = event.contentOffset.y;
      const shouldShowSearch = stickyVisible.get() ? offsetY > 40 : offsetY > stickySearchThreshold;
      if (shouldShowSearch !== stickyVisible.get()) {
        stickyVisible.set(shouldShowSearch);
        runOnJS(setStickySearchVisible)(shouldShowSearch);
      }
    },
  });
  useEffect(() => {
    stickyProgress.set(withTiming(stickySearchVisible ? 1 : 0, { duration: 180 }));
  }, [stickyProgress, stickySearchVisible]);
  const stickySearchStyle = useAnimatedStyle(() => ({
    opacity: stickyProgress.get(),
    transform: [{ translateY: interpolate(stickyProgress.get(), [0, 1], [-12, 0]) }],
  }));
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    if (user) recordUserInteraction({ action: 'screen.open', targetType: 'screen', targetId: 'home', route: '/' });
  }, [user, user?.uid]);

  return (
    <HomeSearchStateProvider>
    <View style={[styles.screen, { backgroundColor: themeBackground }]}>
      <StatusBar style="dark" />
      <Animated.FlatList
        data={homeSections}
        keyExtractor={(section) => section.id}
        renderItem={renderHomeSection}
        initialNumToRender={2}
        maxToRenderPerBatch={2}
        windowSize={5}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScroll={onHomeScroll}
        onEndReached={() => { if (hasMore && !loadingMore) void loadMore(); }}
        onEndReachedThreshold={0.45}
        scrollEventThrottle={16}
        contentContainerStyle={[styles.content, { paddingTop: 0 }]}
        ListHeaderComponent={
          <View>
          <View style={styles.homeHeaderStack}>
            <View pointerEvents="none" onLayout={({ nativeEvent }) => setWinterBannerWidth((current) => Math.abs(current - nativeEvent.layout.width) < 1 ? current : nativeEvent.layout.width)} style={styles.homeBackgroundClip}>
              <Image source={require('@/assets/images/winter-cabin-snowfield.png')} contentFit="cover" cachePolicy="memory-disk" priority="high" style={StyleSheet.absoluteFill} />
              <LinearGradient colors={['rgba(17,81,151,0.06)', 'rgba(231,246,255,0.02)', 'rgba(223,239,251,0.58)']} locations={[0, 0.48, 1]} style={StyleSheet.absoluteFill} />
              <WinterSnowfall reducedMotion={reducedMotion} active={isFocused} />
              <LinearGradient pointerEvents="none" colors={['rgba(218,239,255,0)', 'rgba(218,239,255,0.58)', 'rgba(218,239,255,0.84)']} locations={[0, 0.72, 1]} style={styles.winterBaseGlow} />
            </View>
            <View style={[styles.winterHomeTop, { paddingTop: insets.top + 8 }]}>
              <View style={styles.header}>
                <View style={styles.wordmarkWrap}>
                  <View style={styles.wordmarkLine}>
                    <Text style={styles.brandName}>Footwear</Text>
                    <Text style={styles.brandNameTail}>Kart</Text>
                  </View>
                  <Text style={styles.headerSubtitle}>{retailerBusinessName ? `WHOLESALE FOR ${retailerBusinessName.toUpperCase()}` : 'FOOTWEAR WHOLESALE · SINCE 2000'}</Text>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Open account" onPress={() => { recordUserInteraction({ action: 'account.open', targetType: 'screen', targetId: 'profile', route: '/profile' }); router.navigate('/profile'); }} style={({ pressed }) => [styles.notificationButton, styles.winterAccountButton, pressed && styles.pressed]}>
                  <SymbolView name={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }} tintColor="#111111" size={22} />
                </Pressable>
              </View>
              <HomeSearch products={searchProducts} onSubmit={openSearch} onSeeAll={openAllSearchResults} active={!stickySearchVisible} backgroundColor="rgba(255,255,255,0.9)" inputColor="#111111" />

              <View style={styles.winterCampaignHero}>
                <View style={styles.winterCampaignCopy}>
                  <View style={styles.winterSaleLockup}>
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82} style={styles.winterSaleWinter}>WINTER SEASON</Text>
                    <View style={styles.winterSaleTilt}>
                      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.winterSaleScript, styles.winterSaleSale, satisfyLoaded && styles.winterSaleScriptLoaded]}>Sale</Text>
                    </View>
                  </View>
                  <View style={styles.winterSaleLive}>
                    <View style={styles.winterSaleLiveDot} />
                    <Text style={styles.winterSaleLiveText}>IS LIVE</Text>
                  </View>
                  <Text style={styles.winterCampaignSubtitle}>Time to restock your shop with high margin trending footwear collection</Text>
                </View>
                <View pointerEvents="none" style={[styles.winterCutDivider, winterBannerWidth > 0 && { width: winterBannerWidth, marginLeft: -18 }]}>
                  {Array.from({ length: 36 }, (_, index) => <View key={index} style={index % 2 === 0 ? styles.winterCutToothUp : styles.winterCutToothDown} />)}
                </View>
              </View>
            </View>
        {appearance?.home?.announcement ? <View style={styles.announcement}><Text style={[styles.announcementText, { color: themeText }]}>{appearance.home.announcement}</Text></View> : null}

          </View>
          <View style={styles.winterCategoriesWrap}>
            <View style={styles.winterRedReveal}>
              <Text style={styles.winterOfferEyebrow}>WINTER WHOLESALE OFFER</Text>
              <View style={styles.winterOfferStats}>
                <View style={styles.winterOfferStat}>
                  <Text style={styles.winterOfferValue}>3× MARGIN</Text>
                  <Text style={styles.winterOfferCaption}>on select winter styles</Text>
                </View>
                <View style={styles.winterOfferRule} />
                <View style={styles.winterOfferStat}>
                  <Text style={styles.winterOfferValue}>UP TO 40%</Text>
                  <Text style={styles.winterOfferCaption}>margin on branded footwear</Text>
                </View>
              </View>
              <View style={styles.winterOfferBenefits}>
                <Text style={styles.winterOfferBenefit}>EXCITING RETAILER GIFTS</Text>
                <View style={styles.winterOfferBenefitDivider} />
                <Text style={styles.winterOfferBenefit}>TRENDING · HIGH DEMAND</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="View retailer winter scheme" onPress={() => {
                recordUserInteraction({ action: 'scheme.open', targetType: 'screen', targetId: 'retailer-winter-scheme', route: '/retailer-winter-scheme' });
                router.push('/retailer-winter-scheme');
              }} style={({ pressed }) => [styles.winterOfferButton, pressed && styles.pressed]}>
                <Text style={styles.winterOfferButtonText}>View retailer winter scheme</Text>
                <Text style={styles.winterOfferButtonArrow}>›</Text>
              </Pressable>
            </View>
            <View style={styles.winterCategoriesSection}>
              <Text style={styles.winterCategoriesTitle}>Trending Winter Picks</Text>
              <Text style={styles.winterCategoriesSubtitle}>High-margin styles with strong customer demand this winter.</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.winterCategoriesRail}>
                {WINTER_CATEGORY_TILES.map((item) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`Browse ${item.label.toLowerCase()}`} onPress={() => {
                  recordUserInteraction({ action: 'category.open', targetType: 'category', targetId: item.id, route: '/category/[category]' });
                  router.push({ pathname: '/category/[category]', params: { category: item.category } });
                }} style={({ pressed }) => [styles.winterCategoryItem, pressed && styles.pressed]}>
                  <View style={[styles.winterCategoryCircle, item.backgroundColor ? { backgroundColor: item.backgroundColor } : null]}><Image source={item.image} contentFit="contain" cachePolicy="memory-disk" style={[styles.winterCategoryImage, item.backgroundColor ? { backgroundColor: item.backgroundColor } : null]} /></View>
                  <Text numberOfLines={2} style={styles.winterCategoryLabel}>{item.label}</Text>
                </Pressable>)}
              </ScrollView>
            </View>
          </View>
          </View>
        }
        ListFooterComponent={
          <View style={{ gap: 19 }}>
            {error ? <Text style={styles.catalogError}>{error}</Text> : null}
            <View style={styles.bottomNote}>
          <Text style={[styles.bottomNoteTitle, { color: themeText }]}>{appearance?.home?.tagline || 'Made for independent retailers.'}</Text>
          <Text style={styles.bottomNoteBody}>Browse every page without an account. Sign in only when you’re ready to save styles or place an order.</Text>
          <View style={styles.legalNotice}>
            <Text style={styles.legalNoticeText}>By continuing, you agree to our </Text>
            <Pressable accessibilityRole="button" onPress={() => setLegalDocument('terms')}><Text style={styles.legalLink}>Terms of Service</Text></Pressable>
            <Text style={styles.legalNoticeText}> and </Text>
            <Pressable accessibilityRole="button" onPress={() => setLegalDocument('privacy')}><Text style={styles.legalLink}>Privacy Policy</Text></Pressable>
            <Text style={styles.legalNoticeText}>.</Text>
          </View>
            </View>
          </View>
        }
      />
      <Animated.View pointerEvents={stickySearchVisible ? 'auto' : 'none'} style={[styles.stickySearchBar, { paddingTop: insets.top + 8 }, stickySearchStyle]}>
        <HomeSearch products={searchProducts} onSubmit={openSearch} onSeeAll={openAllSearchResults} active={stickySearchVisible} backgroundColor="#FFFFFF" inputColor="#111111" />
      </Animated.View>
      <Modal visible={legalDocument !== null} transparent animationType="slide" onRequestClose={() => setLegalDocument(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.legalSheet}>
            <View style={styles.legalHeader}>
              <View style={styles.legalTitleWrap}>
                <Text style={styles.legalEyebrow}>FOOTWEARKART</Text>
                <Text style={styles.legalTitle}>{legalDocument ? LEGAL_DOCUMENTS[legalDocument].title : ''}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Close legal document" onPress={() => setLegalDocument(null)} style={styles.legalClose}>
                <SymbolView name={{ ios: 'xmark', android: 'close', web: 'close' }} tintColor={colors.ink} size={16} />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.legalContent}>
              {legalDocument ? <>
                <Text style={styles.legalIntro}>{LEGAL_DOCUMENTS[legalDocument].intro}</Text>
                {LEGAL_DOCUMENTS[legalDocument].sections.map((section) => (
                  <View key={section.title} style={styles.legalSection}>
                    <Text style={styles.legalSectionTitle}>{section.title}</Text>
                    <Text style={styles.legalBody}>{section.body}</Text>
                  </View>
                ))}
              </> : null}
            </ScrollView>
            <Pressable accessibilityRole="button" onPress={() => setLegalDocument(null)} style={styles.legalDone}><Text style={styles.legalDoneText}>Done</Text></Pressable>
          </View>
        </View>
      </Modal>
    </View>
    </HomeSearchStateProvider>
  );
}

const HomeSearch = memo(function HomeSearch({ products, onSubmit, onSeeAll, active, backgroundColor, inputColor }: { products: Product[]; onSubmit: (value: string) => void; onSeeAll: (value: string) => void; active: boolean; backgroundColor: string; inputColor: string }) {
  const { value, onChangeText } = useHomeSearchState();
  const deferredSearchText = useDeferredValue(value);
  const searchPending = deferredSearchText !== value;
  const searchSuggestions = useMemo(() => !active || searchPending ? [] : searchCatalog(products.slice(0, 200), deferredSearchText, 4), [active, deferredSearchText, products, searchPending]);
  const trimmedSearch = value.trim();
  return <View style={styles.searchContainer}>
    <View style={[styles.searchBar, { backgroundColor }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Search" onPress={() => onSubmit(value)} hitSlop={8}>
        <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} tintColor={colors.navy} size={19} />
      </Pressable>
      <TextInput
        accessibilityLabel="Search styles, brands and SKUs"
        value={value}
        onChangeText={onChangeText}
        placeholder="Search styles, brands, SKUs..."
        placeholderTextColor="#65728E"
        returnKeyType="search"
        onSubmitEditing={() => onSubmit(value)}
        style={[styles.searchInput, { color: inputColor }]}
      />
      {value ? <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onChangeText('')}><SymbolView name={{ ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' }} tintColor="#8A96AB" size={17} /></Pressable> : null}
    </View>
    {trimmedSearch ? <View style={styles.searchSuggestionPanel}>
      {searchPending ? <Text style={styles.suggestionEmpty}>Finding matching styles…</Text> : searchSuggestions.length ? <>
        <View style={styles.suggestionHeadingRow}>
          <Text style={styles.suggestionHeading}>MATCHING FOOTWEAR</Text>
          <Text style={styles.suggestionCount}>{searchSuggestions.length} picks</Text>
        </View>
        {searchSuggestions.map(({ product }) => {
          const image = productImageSource(product.images[0] || product.image);
          const price = formatPrice(product.price || product.netRate || 0);
          return <Pressable key={product.id} accessibilityRole="button" accessibilityLabel={`Open ${product.brand} ${product.name}, ${price} per pair`} onPress={() => { recordUserInteraction({ action: 'product.open', targetType: 'product', targetId: product.id, route: '/product/[productId]' }); router.push({ pathname: '/product/[productId]', params: { productId: product.id } }); }} style={styles.suggestionRow}>
            <View style={styles.suggestionImage}>{image ? <Image source={image} contentFit="contain" cachePolicy="memory-disk" style={StyleSheet.absoluteFill} /> : <Text style={styles.suggestionImageFallback}>{(product.brand || product.category || 'F').slice(0, 1)}</Text>}</View>
            <View style={styles.suggestionCopy}>
              <Text numberOfLines={1} style={styles.suggestionBrand}>{product.brand || 'FOOTWEAR'}</Text>
              <Text numberOfLines={2} style={styles.suggestionName}>{product.name}</Text>
              <Text style={styles.suggestionPrice}>{price}<Text style={styles.suggestionPriceUnit}> / pair</Text></Text>
            </View>
            <SymbolView name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }} tintColor={colors.muted} size={14} />
          </Pressable>;
        })}
      </> : <Text style={styles.suggestionEmpty}>No matching styles yet. Try a brand, type, or article number.</Text>}
      <Pressable accessibilityRole="button" accessibilityLabel={`See all results for ${value}`} onPress={() => onSeeAll(value)} style={styles.suggestionSeeAll}><Text style={styles.suggestionSeeAllText}>See all search results</Text><SymbolView name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} tintColor={colors.blue} size={14} /></Pressable>
    </View> : null}
  </View>;
});

function WinterSnowfall({ reducedMotion, active }: { reducedMotion: boolean | null; active: boolean }) {
  const [sceneHeight, setSceneHeight] = useState(0);
  return (
    <View pointerEvents="none" onLayout={(event) => setSceneHeight((current) => current === event.nativeEvent.layout.height ? current : event.nativeEvent.layout.height)} style={StyleSheet.absoluteFill}>
      {WINTER_SNOW.map((flake) => <WinterSnowParticle key={flake.left} {...flake} travelDistance={Math.max(sceneHeight, 360) + 36} reducedMotion={reducedMotion === true} active={active} />)}
    </View>
  );
}

function WinterSnowParticle({ left, delay, duration, size, drift, opacity, travelDistance, reducedMotion, active, crystal }: { left: `${number}%`; delay: number; duration: number; size: number; drift: number; opacity: number; travelDistance: number; reducedMotion: boolean; active: boolean; crystal: boolean }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion || !active) {
      cancelAnimation(progress);
      progress.set(0);
      return;
    }
    progress.set(withDelay(delay, withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false)));
    return () => cancelAnimation(progress);
  }, [active, delay, duration, progress, reducedMotion]);
  const animate = active && !reducedMotion;
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: !animate ? opacity : opacity * interpolate(progress.get(), [0, 0.06, 0.88, 1], [0, 1, 0.92, 0]) * (crystal ? 0.82 + (Math.sin(progress.get() * Math.PI * 10) + 1) * 0.09 : 1),
    transform: !animate ? undefined : [
      { translateY: interpolate(progress.get(), [0, 1], [-24, travelDistance]) },
      { translateX: Math.sin(progress.get() * Math.PI * 2) * drift + Math.sin(progress.get() * Math.PI * 5) * drift * 0.16 },
      { rotate: `${interpolate(progress.get(), [0, 1], [-24, crystal ? 92 : 14])}deg` },
      { scale: interpolate(progress.get(), [0, 0.5, 1], [0.78, 1, 0.84]) },
    ],
  }), [animate, crystal, drift, opacity, travelDistance]);
  return (
    <Animated.View style={[styles.snowParticle, { left, top: animate ? 0 : `${(Number.parseInt(left, 10) * 1.7) % 88}%`, width: crystal ? 22 : size, height: crystal ? 24 : size }, animatedStyle]}>
      {crystal ? <Text style={[styles.snowCrystal, { fontSize: size + 3 }]}>{size > 13 ? '❄' : '✧'}</Text> : <View style={[styles.snowDot, { width: size, height: size, borderRadius: size / 2 }]} />}
    </Animated.View>
  );
}

function ProductSection({ title, eyebrow, subtitle, products, onSeeAll, loading = false, seeAllLabel = 'See All', layout = 'rail' }: { title: string; eyebrow: string; subtitle?: string; products: Product[]; onSeeAll: () => void; loading?: boolean; seeAllLabel?: string; layout?: 'rail' | 'grid' }) {
  const { width } = useWindowDimensions();
  const { user, savedProductIds, toggleSaved } = useSavedProducts();
  const [saveError, setSaveError] = useState('');
  const cardWidth = Math.min((width - 52) / 2, 245);
  const renderProductCard = (product: Product) => {
    const image = productImageSource(product.images[0] || product.image);
    const saved = savedProductIds.includes(product.id);
    return <View key={product.id} style={[styles.productCard, { width: cardWidth }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${product.brand} ${product.name}, ${formatPrice(product.price || product.netRate || 0)} per pair`} onPress={() => router.push({ pathname: '/product/[productId]', params: { productId: product.id } })} style={({ pressed }) => [pressed && styles.pressed]}>
        <View style={styles.productImageWrap}>{image ? <CatalogProductImage source={image} style={styles.productImage} /> : <View style={styles.productFallback}><Text style={styles.productFallbackText}>{(product.brand || product.category).slice(0, 1)}</Text></View>}{productIsSoldOut(product) ? <View style={styles.homeStockBadge}><Text style={styles.homeStockBadgeText}>SOLD OUT</Text></View> : product.inventoryTracked ? <View style={styles.homeStockBadgeAvailable}><Text style={styles.homeStockBadgeAvailableText}>{productStockSummary(product)}</Text></View> : null}</View>
        <View style={styles.productCopy}><Text numberOfLines={1} style={styles.productBrand}>{product.brand || product.category}</Text><Text numberOfLines={2} style={styles.productName}>{product.name}</Text><Text style={styles.productPrice}>{formatPrice(product.price || product.netRate || 0)} <Text style={styles.productUnit}>/ pair</Text></Text>{isWalkarooProduct(product) ? <Text style={styles.productUnit}>1 set = {pairsPerProductSet(product)} pairs</Text> : null}</View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={saved ? 'Remove from saved styles' : 'Save style'} accessibilityState={{ selected: saved }} onPress={() => {
        if (!user) { router.navigate('/profile'); return; }
        setSaveError('');
        void toggleSaved(product.id).catch(() => setSaveError('Could not update saved styles in your account. Check your connection and try again.'));
      }} hitSlop={8} style={styles.saveProductButton}>
        <SymbolView name={{ ios: saved ? 'heart.fill' : 'heart', android: saved ? 'favorite' : 'favorite_border', web: saved ? 'favorite' : 'favorite_border' }} tintColor={saved ? '#D9193E' : colors.navy} size={21} />
      </Pressable>
    </View>;
  };
  return (
    <View style={styles.productSection}>
      <View style={styles.sectionHeading}>
        <View style={styles.sectionHeadingCopy}>{eyebrow ? <Text style={styles.sectionEyebrow}>{eyebrow}</Text> : null}<Text style={styles.sectionTitle}>{title}</Text>{subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}</View>
        <Pressable accessibilityRole="button" accessibilityLabel={seeAllLabel} onPress={() => { recordUserInteraction({ action: 'home.section_open', targetType: 'home_section', targetId: title, route: '/home' }); onSeeAll(); }} style={styles.seeAll}><Text style={styles.seeAllText}>{seeAllLabel}</Text><SymbolView name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }} tintColor={colors.blue} size={16} /></Pressable>
      </View>
      {saveError ? <Text style={styles.catalogError}>{saveError}</Text> : null}
      {products.length && layout === 'grid' ? (
        <View style={styles.catalogGrid}>
          {Array.from({ length: Math.ceil(products.length / 2) }, (_, rowIndex) => {
            const row = products.slice(rowIndex * 2, rowIndex * 2 + 2);
            return <View key={`catalog-row-${rowIndex}`} style={styles.catalogGridRow}>{row.map(renderProductCard)}{row.length === 1 ? <View key={`catalog-empty-${rowIndex}`} style={{ width: cardWidth }} /> : null}</View>;
          })}
        </View>
      ) : products.length ? (
        <FlatList
          horizontal
          data={products.slice(0, 12)}
          keyExtractor={(product) => product.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.productRail}
          initialNumToRender={3}
          maxToRenderPerBatch={3}
          windowSize={5}
          renderItem={({ item: product }) => renderProductCard(product)}
        />
      ) : loading ? <ProductRailSkeleton cardWidth={cardWidth} /> : <Text style={styles.emptyFeed}>New styles will appear here as they join the live catalogue.</Text>}
    </View>
  );
}

function formatPrice(value: number) { return `₹${Math.round(value).toLocaleString('en-IN')}`; }

const colors = { ink: '#101B5A', navy: '#101B5A', blue: '#063DBA', muted: '#69738A', paper: '#FFFFFF', line: '#E6ECF8', paleBlue: '#F0F5FF', accent: Colors.light.accent };

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.paper },
  content: { width: '100%', maxWidth: 760, alignSelf: 'center', gap: 19, paddingHorizontal: 18, paddingBottom: 36 },
  homeHeaderStack: { position: 'relative', gap: 18, marginHorizontal: -18, paddingHorizontal: 18, paddingBottom: 0, backgroundColor: '#C92E3A' },
  homeBackgroundClip: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden', borderBottomLeftRadius: 28, borderBottomRightRadius: 28, backgroundColor: '#DCEFFF' },
  winterBaseGlow: { position: 'absolute', right: 0, bottom: 0, left: 0, height: 84 },
  winterHomeTop: { gap: 13, paddingBottom: 0 },
  header: { minHeight: 45, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  wordmarkWrap: { justifyContent: 'center', gap: 1 },
  wordmarkLine: { flexDirection: 'row', alignItems: 'baseline' },
  brandName: { color: '#111111', fontSize: 22, lineHeight: 26, fontWeight: '700', letterSpacing: -0.75 },
  brandNameTail: { color: '#111111', fontSize: 22, lineHeight: 26, fontWeight: '800', letterSpacing: -0.75 },
  headerSubtitle: { color: '#111111', fontSize: 7, lineHeight: 10, fontWeight: '700', letterSpacing: 0.8 },
  notificationButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  winterAccountButton: { backgroundColor: 'transparent' },
  searchContainer: { position: 'relative', zIndex: 10, height: 50 },
  stickySearchBar: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 40, paddingHorizontal: 18, paddingBottom: 9, borderBottomWidth: 1, borderBottomColor: 'rgba(6,61,186,0.1)', backgroundColor: 'rgba(255,255,255,0.97)', boxShadow: '0 4px 16px rgba(16,27,90,0.12)' },
  searchBar: { height: 50, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 15, borderWidth: 1, borderColor: 'rgba(255,255,255,0.78)', borderRadius: 15, backgroundColor: 'rgba(237,248,255,0.88)' },
  searchInput: { flex: 1, paddingVertical: 0, color: colors.navy, fontSize: 13 },
  searchSuggestionPanel: { position: 'absolute', top: 56, left: 0, right: 0, zIndex: 20, maxHeight: 440, overflow: 'hidden', padding: 12, borderWidth: 1, borderColor: '#E4EAF4', borderRadius: 20, backgroundColor: '#FFFFFF', boxShadow: '0 10px 28px rgba(16,27,90,0.18)' },
  suggestionHeadingRow: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 3, marginBottom: 7 },
  suggestionHeading: { color: colors.ink, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  suggestionCount: { color: colors.muted, fontSize: 10, fontWeight: '600' },
  suggestionRow: { minHeight: 76, flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 7, padding: 8, borderWidth: 1, borderColor: '#EDF1F7', borderRadius: 15, backgroundColor: '#F8FAFD' },
  suggestionImage: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderWidth: 1, borderColor: '#EFF2F7', borderRadius: 13, backgroundColor: '#FFFFFF' },
  suggestionImageFallback: { color: colors.blue, fontSize: 21, fontWeight: '800' },
  suggestionCopy: { flex: 1, gap: 2 },
  suggestionBrand: { color: colors.muted, fontSize: 9, fontWeight: '800', letterSpacing: 0.7, textTransform: 'uppercase' },
  suggestionName: { color: colors.ink, fontSize: 12, lineHeight: 16, fontWeight: '700' },
  suggestionPrice: { marginTop: 1, color: colors.blue, fontSize: 12, fontWeight: '900' },
  suggestionPriceUnit: { color: colors.muted, fontSize: 9, fontWeight: '500' },
  suggestionEmpty: { padding: 10, color: colors.muted, fontSize: 12, lineHeight: 18 },
  suggestionSeeAll: { minHeight: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 2, borderTopWidth: 1, borderTopColor: colors.line },
  suggestionSeeAllText: { color: colors.blue, fontSize: 11, fontWeight: '700' },
  winterCampaignHero: { width: '100%', justifyContent: 'flex-start', alignItems: 'center', paddingTop: 10, paddingBottom: 28 },
  winterCampaignCopy: { width: '100%', maxWidth: 340, alignItems: 'center', gap: 1 },
  winterSaleLockup: { width: '100%', alignItems: 'center', gap: 0 },
  winterSaleScript: { color: '#102B58', fontWeight: '400', textAlign: 'center', textShadowColor: 'rgba(255,255,255,0.55)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  winterSaleWinter: { width: '100%', color: '#153B67', fontSize: 13, lineHeight: 20, fontWeight: '800', letterSpacing: 4.2, textAlign: 'center', textShadowColor: 'rgba(255,255,255,0.72)', textShadowRadius: 4 },
  winterSaleTilt: { width: '100%', alignItems: 'center', justifyContent: 'center', marginTop: -4, paddingHorizontal: 20, transform: [{ rotate: '-3deg' }] },
  winterSaleSale: { width: '100%', fontSize: 72, lineHeight: 78, textAlign: 'center' },
  winterSaleScriptLoaded: { fontFamily: 'Satisfy_400Regular' },
  winterSaleLive: { minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: -1, paddingHorizontal: 13, paddingVertical: 5, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.74)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.86)' },
  winterSaleLiveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#2875B8' },
  winterSaleLiveText: { color: '#153B67', fontSize: 9, fontWeight: '800', letterSpacing: 2 },
  winterCampaignSubtitle: { maxWidth: 290, marginTop: 5, color: '#102B58', fontSize: 8, lineHeight: 11, fontWeight: '700', letterSpacing: 2.2, textAlign: 'center', textShadowColor: 'rgba(255,255,255,0.86)', textShadowRadius: 3 },
  winterCutDivider: { width: '100%', alignSelf: 'flex-start', height: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', overflow: 'hidden', marginTop: 8, marginBottom: 0 },
  winterCutToothUp: { width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderBottomWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderBottomColor: 'rgba(255,255,255,0.9)' },
  winterCutToothDown: { width: 0, height: 0, borderLeftWidth: 5, borderRightWidth: 5, borderTopWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: 'rgba(255,255,255,0.9)' },
  winterCategoriesWrap: { width: 'auto', alignSelf: 'stretch', marginHorizontal: -18, marginTop: 0, backgroundColor: '#FFFFFF' },
  winterRedReveal: { width: '100%', gap: 13, paddingHorizontal: 18, paddingTop: 20, paddingBottom: 22, overflow: 'hidden', backgroundColor: '#F20D2F', borderBottomLeftRadius: 28, borderBottomRightRadius: 28 },
  winterOfferEyebrow: { color: '#FFE1A0', fontSize: 9, lineHeight: 12, fontWeight: '900', letterSpacing: 2.1 },
  winterOfferStats: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 14 },
  winterOfferStat: { flex: 1, minHeight: 78, justifyContent: 'center', gap: 3, paddingHorizontal: 11, paddingVertical: 9, borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)', borderRadius: 13, backgroundColor: 'rgba(255,255,255,0.1)' },
  winterOfferValue: { color: '#FFFFFF', fontSize: 23, lineHeight: 28, fontWeight: '900', letterSpacing: -0.7 },
  winterOfferCaption: { color: 'rgba(255,255,255,0.92)', fontSize: 9, lineHeight: 13, fontWeight: '600' },
  winterOfferRule: { display: 'none', width: 1, height: 39, backgroundColor: 'rgba(255,255,255,0.34)' },
  winterOfferBenefits: { minHeight: 22, flexDirection: 'row', alignItems: 'center', gap: 9, paddingTop: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.24)' },
  winterOfferBenefit: { flexShrink: 1, color: '#FFFFFF', fontSize: 8, lineHeight: 12, fontWeight: '800', letterSpacing: 0.8 },
  winterOfferBenefitDivider: { width: 3, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.65)' },
  winterOfferButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 16, borderWidth: 1, borderColor: '#FFE1A0', borderRadius: 14, backgroundColor: '#FFE1A0', boxShadow: '0 4px 12px rgba(73, 8, 17, 0.3)' },
  winterOfferButtonText: { color: '#A51F2C', fontSize: 12, fontWeight: '800', letterSpacing: 0.1 },
  winterOfferButtonArrow: { color: '#A51F2C', fontSize: 21, lineHeight: 22, fontWeight: '600' },
  winterCategoriesSection: { width: '100%', gap: 11, paddingHorizontal: 18, paddingTop: 18, paddingBottom: 15, backgroundColor: '#FFFFFF' },
  winterCategoriesTitle: { color: colors.ink, fontSize: 17, lineHeight: 22, fontWeight: '800', letterSpacing: -0.25 },
  winterCategoriesSubtitle: { marginTop: -6, color: colors.muted, fontSize: 11, lineHeight: 15, fontWeight: '500' },
  winterCategoriesRail: { gap: 14, paddingRight: 18 },
  winterCategoryItem: { width: 90, alignItems: 'center', gap: 7 },
  winterCategoryCircle: { width: 82, height: 82, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 41, borderWidth: 1, borderColor: '#E9EEF3', backgroundColor: '#FFFFFF' },
  winterCategoryImage: { width: '100%', height: '100%', backgroundColor: '#FFFFFF' },
  winterCategoryLabel: { width: '100%', color: colors.ink, fontSize: 10, lineHeight: 13, fontWeight: '700', textAlign: 'center' },
  snowParticle: { position: 'absolute', top: 0, alignItems: 'center', justifyContent: 'center' },
  snowDot: { backgroundColor: 'rgba(255,255,255,0.92)' },
  snowCrystal: { color: 'rgba(255,255,255,0.88)', lineHeight: 24, textShadowColor: 'rgba(255,255,255,0.85)', textShadowRadius: 7 },
  pressed: { opacity: 0.78 },
  productSection: { width: '100%', maxWidth: 760, gap: 12 },
  announcement: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12, backgroundColor: '#EFF3FC' },
  announcementText: { fontSize: 11, fontWeight: '700' },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  sectionHeadingCopy: { flex: 1, gap: 3 },
  sectionEyebrow: { color: colors.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1.1 },
  sectionTitle: { color: colors.ink, fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: -0.45 },
  sectionSubtitle: { maxWidth: 320, color: colors.muted, fontSize: 10, lineHeight: 15 },
  seeAll: { minHeight: 30, flexDirection: 'row', alignItems: 'center', gap: 3, paddingLeft: 6 },
  seeAllText: { color: colors.blue, fontSize: 11, fontWeight: '700' },
  productRail: { gap: 10 },
  catalogGrid: { gap: 12 },
  catalogGridRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, alignItems: 'stretch' },
  productCard: { overflow: 'hidden', position: 'relative', borderRadius: 16, backgroundColor: '#FFFFFF' },
  productImageWrap: { width: '100%', height: 150, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', borderRadius: 15, backgroundColor: '#FFFFFF' },
  homeStockBadge: { position: 'absolute', top: 8, left: 8, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: '#A32A35' },
  homeStockBadgeText: { color: '#FFFFFF', fontSize: 8, fontWeight: '800' },
  homeStockBadgeAvailable: { position: 'absolute', top: 8, left: 8, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 8, backgroundColor: '#E8F7EF' },
  homeStockBadgeAvailableText: { color: '#178454', fontSize: 8, fontWeight: '800' },
  productImage: { width: '100%', height: '100%' },
  productFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  productFallbackText: { color: colors.muted, fontSize: 32, fontWeight: '700' },
  productCopy: { gap: 4, paddingHorizontal: 3, paddingTop: 9, paddingBottom: 7 },
  productBrand: { color: colors.muted, fontSize: 8, fontWeight: '800', letterSpacing: 0.7, textTransform: 'uppercase' },
  productName: { minHeight: 31, color: colors.ink, fontSize: 11, lineHeight: 15, fontWeight: '700' },
  productPrice: { marginTop: 1, color: colors.ink, fontSize: 14, fontWeight: '900' },
  productUnit: { color: colors.muted, fontSize: 9, fontWeight: '500' },
  saveProductButton: { position: 'absolute', top: 11, right: 11, width: 33, height: 33, alignItems: 'center', justifyContent: 'center', borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.92)' },
  emptyFeed: { marginHorizontal: 20, padding: 14, borderRadius: 14, backgroundColor: '#F7F5F1', color: colors.muted, fontSize: 11 },
  catalogError: { maxWidth: 680, paddingHorizontal: 20, color: '#7A4B34', fontSize: 10, lineHeight: 15 },
  bottomNote: { width: '100%', maxWidth: 720, gap: 5, paddingHorizontal: 20, paddingTop: 10 },
  bottomNoteTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  bottomNoteBody: { maxWidth: 520, color: colors.muted, fontSize: 10, lineHeight: 16 },
  legalNotice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 8 },
  legalNoticeText: { color: colors.muted, fontSize: 9, lineHeight: 15 },
  legalLink: { color: colors.ink, fontSize: 9, lineHeight: 15, fontWeight: '800', textDecorationLine: 'underline' },
  modalBackdrop: { flex: 1, justifyContent: 'flex-end', paddingTop: 40, backgroundColor: 'rgba(0,0,0,0.38)' },
  legalSheet: { maxHeight: '88%', paddingHorizontal: 22, paddingTop: 21, paddingBottom: 20, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: colors.paper },
  legalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: colors.line },
  legalTitleWrap: { gap: 3 },
  legalEyebrow: { color: colors.muted, fontSize: 8, fontWeight: '800', letterSpacing: 1.4 },
  legalTitle: { color: colors.ink, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  legalClose: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 19, backgroundColor: '#F4F2EE' },
  legalContent: { gap: 16, paddingTop: 17, paddingBottom: 18 },
  legalIntro: { color: colors.ink, fontSize: 13, lineHeight: 20, fontWeight: '600' },
  legalSection: { gap: 5 },
  legalSectionTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  legalBody: { color: colors.muted, fontSize: 11, lineHeight: 17 },
  legalDone: { minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: colors.ink },
  legalDoneText: { color: colors.paper, fontSize: 12, fontWeight: '800' },
});
