import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { collection, doc, documentId, getDoc, getDocs, limit, onSnapshot, orderBy, query, startAfter, where, type QueryDocumentSnapshot } from 'firebase/firestore';
import { catalogCategorySearchTokens, commerceFromFirestore, isProductVisible, productForActiveWarehouses, productFromFirestore, productMatchesCategory, type Product, type StoreCommerceConfig } from '@/lib/catalog';
import { catalogSearchQueryTokens } from '@/lib/catalog-search';
import { db } from '@/lib/firebase';

type CatalogValue = {
  products: Product[];
  curatedProducts: Product[];
  curatedLoading: boolean;
  config: StoreCommerceConfig | null;
  categories: string[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  retry: () => void;
  loadProduct: (productId: string) => Promise<Product | null>;
  loadCategoryPage: (category: string, reset?: boolean) => Promise<{ products: Product[]; hasMore: boolean; indexed: boolean; error: string | null }>;
  searchProducts: (search: string, reset?: boolean) => Promise<{ products: Product[]; hasMore: boolean; error: string | null }>;
  loadMore: () => Promise<void>;
};

// Keep the first live query small so every tab can show products quickly.
// Later pages are fetched as the shopper scrolls toward the end of a list.
const PAGE_SIZE = 40;
const SEARCH_PAGE_SIZE = 40;
const CATALOG_CACHE_KEY = 'footwearkart.catalog-cache.v1';
const CatalogContext = createContext<CatalogValue | null>(null);

function withoutInlineImages(product: Product): Product {
  const clean = (value: string) => /^data:image\//i.test(value) ? '' : value;
  return {
    ...product,
    image: clean(product.image),
    images: product.images.map(clean).filter(Boolean),
    brandLogo: product.brandLogo && /^data:image\//i.test(product.brandLogo) ? undefined : product.brandLogo,
  };
}

function withoutInlineConfigImages(config: StoreCommerceConfig | null) {
  if (!config) return config;
  const clean = (value?: string) => value && /^data:image\//i.test(value) ? undefined : value;
  return {
    ...config,
    banners: config.banners.map((banner) => ({ ...banner, image: clean(banner.image) || '' })).filter((banner) => banner.image),
    offers: config.offers.map((offer) => ({ ...offer, image: clean(offer.image) })),
  };
}

export function CatalogProvider({ children }: PropsWithChildren) {
  const [products, setProducts] = useState<Product[]>([]);
  const [config, setConfig] = useState<StoreCommerceConfig | null>(null);
  const [loading, setLoading] = useState(Boolean(db));
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(Boolean(db));
  const [error, setError] = useState<string | null>(db ? null : 'The store catalog is not configured on this build.');
  const [retryKey, setRetryKey] = useState(0);
  const [additionalProducts, setAdditionalProducts] = useState<Product[]>([]);
  const [curatedProducts, setCuratedProducts] = useState<Product[]>([]);
  const [curatedSettledKey, setCuratedSettledKey] = useState('');
  const [activeWarehouseIds, setActiveWarehouseIds] = useState<Set<string> | null>(null);
  const [catalogCacheReady, setCatalogCacheReady] = useState(false);
  const lastDocument = useRef<QueryDocumentSnapshot | null>(null);
  const moreBusy = useRef(false);
  const hasLiveProducts = useRef(false);
  const hasLiveConfig = useRef(false);
  const hasLiveWarehouses = useRef(false);
  const hasLiveCuratedProducts = useRef(false);
  const cacheWriteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchPages = useRef(new Map<string, { cursors: Map<string, QueryDocumentSnapshot>; exhausted: Set<string>; seenIds: Set<string> }>());
  const searchRequests = useRef(new Map<string, Promise<{ products: Product[]; hasMore: boolean; error: string | null }>>());
  const categoryPages = useRef(new Map<string, { cursor: QueryDocumentSnapshot | null; exhausted: boolean; seenIds: Set<string> }>());
  const categoryRequests = useRef(new Map<string, Promise<{ products: Product[]; hasMore: boolean; indexed: boolean; error: string | null }>>());

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(CATALOG_CACHE_KEY)
      .then((raw) => {
        if (!active || !raw) return;
        const cached = JSON.parse(raw) as {
          products?: Product[];
          curatedProducts?: Product[];
          config?: StoreCommerceConfig | null;
          activeWarehouseIds?: string[] | null;
        };
        if (!hasLiveProducts.current && Array.isArray(cached.products)) {
          setProducts(cached.products.filter((product) => product?.id).map((product) => productFromFirestore(product.id, product)));
          setLoading(false);
        }
        if (!hasLiveCuratedProducts.current && Array.isArray(cached.curatedProducts)) {
          setCuratedProducts(cached.curatedProducts.filter((product) => product?.id).map((product) => productFromFirestore(product.id, product)));
        }
        if (!hasLiveConfig.current && cached.config) setConfig(commerceFromFirestore(cached.config));
        if (!hasLiveWarehouses.current && Array.isArray(cached.activeWarehouseIds)) setActiveWarehouseIds(new Set(cached.activeWarehouseIds));
      })
      .catch(() => undefined)
      .finally(() => { if (active) setCatalogCacheReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!catalogCacheReady) return;
    if (cacheWriteTimer.current) clearTimeout(cacheWriteTimer.current);
    cacheWriteTimer.current = setTimeout(() => {
      const cache = JSON.stringify({
        products: products.slice(0, PAGE_SIZE).map(withoutInlineImages),
        curatedProducts: curatedProducts.slice(0, 60).map(withoutInlineImages),
        config: withoutInlineConfigImages(config),
        activeWarehouseIds: activeWarehouseIds ? [...activeWarehouseIds] : null,
      });
      void AsyncStorage.setItem(CATALOG_CACHE_KEY, cache).catch(() => undefined);
    }, 600);
    return () => { if (cacheWriteTimer.current) clearTimeout(cacheWriteTimer.current); };
  }, [activeWarehouseIds, catalogCacheReady, config, curatedProducts, products]);

  useEffect(() => {
    if (!db) return;
    const stopProducts = onSnapshot(
      query(collection(db, 'products'), orderBy(documentId()), limit(PAGE_SIZE)),
      (snapshot) => {
        hasLiveProducts.current = true;
        lastDocument.current = snapshot.docs.at(-1) ?? null;
        setHasMore(snapshot.size === PAGE_SIZE);
        setProducts(snapshot.docs.map((item) => productFromFirestore(item.id, item.data())));
        setLoading(false);
        setError(null);
      },
      (cause: Error & { code?: string }) => {
        setLoading(false);
        setError(
          cause.code === 'permission-denied'
            ? 'The catalog cannot be read with the current Firestore rules.'
            : 'We could not reach the catalog. Check your connection and try again.',
        );
      },
    );
    const stopConfig = onSnapshot(
      doc(db, 'store_config', 'commerce'),
      (snapshot) => { hasLiveConfig.current = true; setConfig(snapshot.exists() ? commerceFromFirestore(snapshot.data()) : null); },
      () => setConfig(null),
    );
    const stopWarehouses = onSnapshot(
      collection(db, 'warehouses'),
      (snapshot) => { hasLiveWarehouses.current = true; setActiveWarehouseIds(new Set(snapshot.docs.filter((item) => item.data().active !== false).map((item) => item.id))); },
      () => setActiveWarehouseIds(new Set()),
    );

    return () => {
      stopProducts();
      stopConfig();
      stopWarehouses();
    };
  }, [retryKey]);

  const curatedIds = useMemo(() => {
    const activeSectionIds = config?.sectionCatalogues
      .filter((section) => section.active)
      .flatMap((section) => section.productIds) ?? [];
    return [...new Set([...(config?.trendingProductIds ?? []), ...(config?.womenPickProductIds ?? []), ...activeSectionIds, ...(config?.festivePickProductIds ?? [])]).values()].slice(0, 60);
  }, [config]);
  const curatedQueryKey = curatedIds.join('|');
  const curatedLoading = Boolean(db && curatedIds.length && !curatedProducts.length && curatedSettledKey !== curatedQueryKey);

  useEffect(() => {
    const firestore = db;
    if (!firestore || !curatedIds.length) return;
    let active = true;
    const settledChunks = new Set<number>();
    const chunks = Array.from({ length: Math.ceil(curatedIds.length / 30) }, (_, index) => curatedIds.slice(index * 30, index * 30 + 30));
    const markSettled = (index: number) => {
      settledChunks.add(index);
      if (settledChunks.size === chunks.length) setCuratedSettledKey(curatedQueryKey);
    };
    const unsubscribe = chunks.map((ids, index) => onSnapshot(
      query(collection(firestore, 'products'), where(documentId(), 'in', ids)),
      (snapshot) => {
        if (!active) return;
        hasLiveCuratedProducts.current = true;
        const byId = new Map(snapshot.docs.map((item) => [item.id, productFromFirestore(item.id, item.data())] as const));
        setCuratedProducts((current) => {
          const merged = new Map(current.map((product) => [product.id, product]));
          byId.forEach((product, id) => merged.set(id, product));
          return curatedIds.flatMap((id) => {
          const product = byId.get(id);
            const selected = product ?? merged.get(id);
            return selected ? [selected] : [];
          });
        });
        markSettled(index);
      },
      () => { if (active) markSettled(index); },
    ));
    return () => {
      active = false;
      unsubscribe.forEach((stop) => stop());
    };
  }, [curatedIds, curatedQueryKey]);

  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setAdditionalProducts([]);
    setLoadingMore(false);
    setHasMore(Boolean(db));
    moreBusy.current = false;
    lastDocument.current = null;
    setRetryKey((key) => key + 1);
  }, []);
  const loadProduct = useCallback(async (productId: string) => {
    if (!db) return null;
    const snapshot = await getDoc(doc(db, 'products', productId));
    if (!snapshot.exists()) return null;
    const product = productFromFirestore(snapshot.id, snapshot.data());
    return activeWarehouseIds ? productForActiveWarehouses(product, activeWarehouseIds) : product;
  }, [activeWarehouseIds]);
  const loadCategoryPage = useCallback(async (category: string, reset = false) => {
    const firestore = db;
    if (!firestore || (config?.productSearchIndexVersion ?? 0) < 1) {
      return { products: [], hasMore: false, indexed: false, error: null };
    }
    const tokens = catalogCategorySearchTokens(category);
    if (!tokens.length) return { products: [], hasMore: false, indexed: true, error: null };
    const pageKey = `${category.toLocaleLowerCase()}|${tokens.join(',')}`;
    const pending = categoryRequests.current.get(pageKey);
    if (pending) return pending;
    const state = reset
      ? { cursor: null as QueryDocumentSnapshot | null, exhausted: false, seenIds: new Set<string>() }
      : categoryPages.current.get(pageKey) ?? { cursor: null, exhausted: false, seenIds: new Set<string>() };
    categoryPages.current.set(pageKey, state);
    if (state.exhausted) return { products: [], hasMore: false, indexed: true, error: null };
    const request = (async () => {
      try {
        const base = query(
          collection(firestore, 'products'),
          where('searchTokens', 'array-contains-any', tokens),
          orderBy(documentId()),
        );
        const page = await getDocs(state.cursor
          ? query(base, startAfter(state.cursor), limit(PAGE_SIZE))
          : query(base, limit(PAGE_SIZE)));
        state.cursor = page.docs.at(-1) ?? state.cursor;
        if (page.size < PAGE_SIZE) state.exhausted = true;
        const matches = page.docs
          .filter((item) => !state.seenIds.has(item.id))
          .map((item) => {
            state.seenIds.add(item.id);
            return productFromFirestore(item.id, item.data());
          })
          .filter((product) => isProductVisible(product) && productMatchesCategory(product, category));
        return {
          products: activeWarehouseIds ? matches.map((product) => productForActiveWarehouses(product, activeWarehouseIds)) : matches,
          hasMore: !state.exhausted,
          indexed: true,
          error: null,
        };
      } catch {
        return { products: [], hasMore: false, indexed: true, error: 'Filtered styles could not load. Check your connection and try again.' };
      } finally {
        categoryRequests.current.delete(pageKey);
      }
    })();
    categoryRequests.current.set(pageKey, request);
    return request;
  }, [activeWarehouseIds, config?.productSearchIndexVersion]);
  const searchProducts = useCallback(async (search: string, reset = false) => {
    const firestore = db;
    if (!firestore || (config?.productSearchIndexVersion ?? 0) < 1) return { products: [], hasMore: false, error: null };
    const tokens = catalogSearchQueryTokens(search);
    if (!tokens.length) return { products: [], hasMore: false, error: null };
    const searchKey = tokens.join(' ');
    const pending = searchRequests.current.get(searchKey);
    if (pending) return pending;
    const state = reset ? { cursors: new Map<string, QueryDocumentSnapshot>(), exhausted: new Set<string>(), seenIds: new Set<string>() } : searchPages.current.get(searchKey)
      ?? { cursors: new Map<string, QueryDocumentSnapshot>(), exhausted: new Set<string>(), seenIds: new Set<string>() };
    searchPages.current.set(searchKey, state);
    const request = (async () => {
      try {
        const activeTokens = tokens.filter((token) => !state.exhausted.has(token));
        const pages = await Promise.all(activeTokens.map((token) => {
          const base = query(collection(firestore, 'products'), where('searchTokens', 'array-contains', token));
          const cursor = state.cursors.get(token);
          return getDocs(cursor ? query(base, startAfter(cursor), limit(SEARCH_PAGE_SIZE)) : query(base, limit(SEARCH_PAGE_SIZE)));
        }));
        const matches = new Map<string, Product>();
        pages.forEach((page, index) => {
          const token = activeTokens[index];
          const last = page.docs.at(-1);
          if (last) state.cursors.set(token, last);
          if (page.size < SEARCH_PAGE_SIZE) state.exhausted.add(token);
          page.docs.forEach((item) => {
            if (!state.seenIds.has(item.id)) {
              state.seenIds.add(item.id);
              matches.set(item.id, productFromFirestore(item.id, item.data()));
            }
          });
        });
        const results = [...matches.values()];
        return {
          products: activeWarehouseIds ? results.map((product) => productForActiveWarehouses(product, activeWarehouseIds)) : results,
          hasMore: state.exhausted.size < tokens.length,
          error: null,
        };
      } catch {
        return { products: [], hasMore: false, error: 'Search could not complete. Check your connection and try again.' };
      } finally {
        searchRequests.current.delete(searchKey);
      }
    })();
    searchRequests.current.set(searchKey, request);
    return request;
  }, [activeWarehouseIds, config?.productSearchIndexVersion]);
  const loadMore = useCallback(async () => {
    if (!db || !lastDocument.current || !hasMore || moreBusy.current) return;
    moreBusy.current = true;
    setLoadingMore(true);
    try {
      const page = await getDocs(query(
        collection(db, 'products'),
        orderBy(documentId()),
        startAfter(lastDocument.current),
        limit(PAGE_SIZE),
      ));
      lastDocument.current = page.docs.at(-1) ?? lastDocument.current;
      setHasMore(page.size === PAGE_SIZE);
      setError(null);
      const next = page.docs.map((item) => productFromFirestore(item.id, item.data()));
      setAdditionalProducts((current) => {
        const merged = new Map(current.map((product) => [product.id, product]));
        next.forEach((product) => merged.set(product.id, product));
        return [...merged.values()];
      });
    } catch {
      setError('More styles could not load. Check your connection and try again.');
    } finally {
      moreBusy.current = false;
      setLoadingMore(false);
    }
  }, [hasMore]);
  const allProducts = useMemo(() => {
    const merged = new Map(additionalProducts.map((product) => [product.id, product]));
    products.forEach((product) => merged.set(product.id, product));
    return [...merged.values()];
  }, [additionalProducts, products]);
  const categories = config?.categories.length
    ? config.categories
    : [...new Set(allProducts.map((product) => product.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));

  const activeProducts = useMemo(
    () => activeWarehouseIds ? allProducts.map((product) => productForActiveWarehouses(product, activeWarehouseIds)) : allProducts,
    [activeWarehouseIds, allProducts],
  );
  const activeCuratedProducts = useMemo(
    () => activeWarehouseIds ? curatedProducts.map((product) => productForActiveWarehouses(product, activeWarehouseIds)) : curatedProducts,
    [activeWarehouseIds, curatedProducts],
  );
  const value = useMemo(
    () => ({ products: activeProducts, curatedProducts: activeCuratedProducts, curatedLoading, config, categories, loading, loadingMore, hasMore, error, retry, loadProduct, loadCategoryPage, searchProducts, loadMore }),
    [activeProducts, activeCuratedProducts, categories, config, curatedLoading, error, hasMore, loadCategoryPage, loadMore, loadProduct, loading, loadingMore, retry, searchProducts],
  );

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog() {
  const context = useContext(CatalogContext);
  if (!context) throw new Error('useCatalog must be used within CatalogProvider.');
  return context;
}
