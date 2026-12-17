import type { DocumentData } from 'firebase/firestore';

export type ProductSizeSet = {
  id?: string;
  sku?: string;
  label: string;
  sizes: string[];
  description?: string;
  moq?: number;
  pairsPerSet?: number;
  pairsPerBox?: number;
  price?: number;
  mrp?: number;
  reorderPoint?: number;
  stockByWarehouse?: Record<string, number>;
  active?: boolean;
};

export type ProductAudience = 'kids' | 'men' | 'women' | 'unisex';

export type Product = {
  id: string;
  createdAt?: number;
  active?: boolean;
  status?: string;
  inventoryTracked?: boolean;
  reorderPoint?: number;
  stockByWarehouse?: Record<string, number>;
  name: string;
  articleNumber?: string;
  brand: string;
  brandLogo?: string;
  category: string;
  audience?: ProductAudience;
  subcategory?: string;
  type?: string;
  material?: string;
  tags: string[];
  description?: string;
  image: string;
  images: string[];
  video?: string;
  price: number;
  mrp?: number;
  netRate?: number;
  moq: number;
  sizes: string[];
  sizeSets: ProductSizeSet[];
  promoTags: string[];
  fastMoving: boolean;
  unitsSold: number;
  demandRank?: number;
  prebookAvailable: boolean;
  prebookDelivery?: string;
};

export function isWalkarooProduct(product?: Pick<Product, 'brand'>) {
  return Boolean(product?.brand?.trim().toLowerCase().includes('walkaroo'));
}

export function pairsPerProductSet(product?: Pick<Product, 'brand'>, sizeSet?: ProductSizeSet) {
  return Math.max(1, sizeSet?.pairsPerSet ?? (product && isWalkarooProduct(product) ? 6 : sizeSet?.sizes.length ?? 1));
}

export function isProductVisible(product: Pick<Product, 'active' | 'status'>) {
  return product.active !== false && !['draft', 'archived', 'inactive'].includes((product.status || '').toLowerCase());
}

export function warehouseStockTotal(stockByWarehouse?: Record<string, number>) {
  return Object.values(stockByWarehouse || {}).reduce((total, value) => total + Math.max(0, Number(value) || 0), 0);
}

export function sizeSetStock(sizeSet?: ProductSizeSet) {
  return sizeSet ? warehouseStockTotal(sizeSet.stockByWarehouse) : 0;
}

export function stockBoxesForSizeSet(sizeSet: ProductSizeSet, stockSets = sizeSetStock(sizeSet)) {
  const pairsPerBox = sizeSet.pairsPerBox;
  if (!pairsPerBox || !Number.isFinite(pairsPerBox)) return undefined;
  const pairsPerSet = Math.max(1, sizeSet.pairsPerSet ?? 6);
  return Math.floor(Math.max(0, stockSets) / (pairsPerBox / pairsPerSet));
}

export function productStock(product: Product) {
  if (product.sizeSets.length) return product.sizeSets.filter((set) => set.active !== false).reduce((total, set) => total + sizeSetStock(set), 0);
  return warehouseStockTotal(product.stockByWarehouse);
}

export function productStockSummary(product: Product, selectedSizeSet?: ProductSizeSet) {
  const variants = selectedSizeSet ? [selectedSizeSet] : product.sizeSets.filter((sizeSet) => sizeSet.active !== false);
  const sets = selectedSizeSet ? sizeSetStock(selectedSizeSet) : productStock(product);
  const boxes = variants.length && variants.every((sizeSet) => stockBoxesForSizeSet(sizeSet) !== undefined)
    ? variants.reduce((total, sizeSet) => total + (stockBoxesForSizeSet(sizeSet) || 0), 0)
    : undefined;
  return `${boxes === undefined ? '—' : boxes.toLocaleString('en-IN')} ${boxes === 1 ? 'box' : 'boxes'} · ${sets.toLocaleString('en-IN')} ${sets === 1 ? 'set' : 'sets'}`;
}

export function productIsSoldOut(product: Product) {
  return product.status?.toLowerCase() === 'sold_out' || (product.inventoryTracked === true && productStock(product) <= 0);
}

export function sizeSetIsAvailable(product: Product, sizeSet?: ProductSizeSet) {
  if (!isProductVisible(product) || sizeSet?.active === false || productIsSoldOut(product)) return false;
  return product.inventoryTracked !== true || (sizeSet ? sizeSetStock(sizeSet) > 0 : warehouseStockTotal(product.stockByWarehouse) > 0);
}

export function productForActiveWarehouses(product: Product, activeWarehouseIds: Set<string>) {
  const keepActive = (stocks?: Record<string, number>) => Object.fromEntries(
    Object.entries(stocks || {}).filter(([warehouseId]) => activeWarehouseIds.has(warehouseId)),
  );
  return {
    ...product,
    stockByWarehouse: keepActive(product.stockByWarehouse),
    sizeSets: product.sizeSets.map((sizeSet) => ({ ...sizeSet, stockByWarehouse: keepActive(sizeSet.stockByWarehouse) })),
  };
}

export type StoreBanner = {
  title: string;
  subtitle?: string;
  image: string;
  active: boolean;
  destination?: string;
  cta?: string;
};

export type StoreAppearance = {
  colors?: { primary?: string; background?: string; surface?: string; text?: string };
  home?: { tagline?: string; showNewArrivals?: boolean; showBrands?: boolean; showRecommendations?: boolean; announcement?: string };
};

export type RetailerOffer = {
  id: string;
  kind: 'cart_reward' | 'quantity_discount' | 'product_reward';
  title: string;
  description?: string;
  image?: string;
  thresholdAmount?: number;
  productId?: string;
  minimumPairs?: number;
  discountPercent?: number;
  active: boolean;
  startsAt?: string;
  endsAt?: string;
};

export type StoreCommerceConfig = {
  productSearchIndexVersion?: number;
  minimumCartValue: number;
  freeDeliveryThreshold: number;
  distanceLimitKm: number;
  deliveryFee: number;
  deliveryOrigin: string;
  upiAddress: string;
  categories: string[];
  brands: string[];
  banners: StoreBanner[];
  festivePickProductIds: string[];
  trendingProductIds: string[];
  womenPickProductIds: string[];
  sectionCatalogues: {
    id: string;
    title: string;
    subtitle?: string;
    productIds: string[];
    active: boolean;
  }[];
  offers: RetailerOffer[];
  appearance?: StoreAppearance;
};

function strings(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((item) => item.trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map((item) => item.trim()).filter(Boolean);
  return [];
}

function number(value: unknown): number | undefined {
  const result = Number(value);
  return Number.isFinite(result) && result > 0 ? result : undefined;
}

export function productFromFirestore(id: string, data: DocumentData): Product {
  const createdValue = data.createdAt ?? data.addedAt ?? data.dateAdded ?? data.created_at ?? data.createdOn;
  const createdAt = createdValue instanceof Date
    ? createdValue.getTime()
    : typeof createdValue?.toMillis === 'function'
      ? createdValue.toMillis()
      : typeof createdValue?.seconds === 'number'
        ? createdValue.seconds * 1000
        : typeof createdValue === 'number'
          ? createdValue
          : typeof createdValue === 'string' && Number.isFinite(Date.parse(createdValue))
            ? Date.parse(createdValue)
            : undefined;
  const sizeSets = Array.isArray(data.sizeSets)
    ? data.sizeSets
        .map((set: Record<string, unknown>, index: number) => ({
          id: set.id ? String(set.id) : undefined,
          sku: set.sku ? String(set.sku) : undefined,
          label: String(set.label || `Size set ${index + 1}`),
          sizes: strings(set.sizes),
          description: set.description ? String(set.description) : undefined,
          moq: number(set.moq),
          pairsPerSet: number(set.pairsPerSet),
          pairsPerBox: number(set.pairsPerBox),
          price: number(set.price),
          mrp: number(set.mrp),
          reorderPoint: number(set.reorderPoint),
          stockByWarehouse: dataMap(set.stockByWarehouse),
          active: set.active !== false,
        }))
        .filter((set: ProductSizeSet) => set.sizes.length > 0)
    : [];

  return {
    id,
    createdAt,
    active: data.active !== false,
    status: String(data.status || 'active'),
    inventoryTracked: data.inventoryTracked === true,
    reorderPoint: number(data.reorderPoint),
    stockByWarehouse: dataMap(data.stockByWarehouse),
    name: String(data.name || data.title || 'Footwear style'),
    articleNumber: data.articleNumber ? String(data.articleNumber) : undefined,
    brand: String(data.brand || data.maker || ''),
    brandLogo: data.brandLogo ? String(data.brandLogo) : undefined,
    category: String(data.category || 'Footwear'),
    audience: data.audience ? String(data.audience).toLowerCase() as ProductAudience : undefined,
    subcategory: data.subcategory ? String(data.subcategory) : undefined,
    type: data.type ? String(data.type) : undefined,
    material: data.material ? String(data.material) : undefined,
    tags: strings(data.tags),
    description: data.description ? String(data.description) : undefined,
    image: String(data.image || data.imageUrl || strings(data.images || data.gallery)[0] || ''),
    images: strings(data.images || data.gallery),
    video: typeof data.video === 'string' ? data.video : typeof data.videoUrl === 'string' ? data.videoUrl : undefined,
    price: number(data.wholesalePrice ?? data.wholesaleRate ?? data.price ?? data.netRate ?? data.looseRate) || 0,
    mrp: number(data.mrp ?? data.mrpPrice ?? data.retailPrice),
    netRate: number(data.netRate ?? data.looseRate),
    moq: number(data.moq ?? data.minimumOrderQuantity) || 6,
    sizes: strings(data.sizes ?? data.availableSizes),
    sizeSets,
    promoTags: strings(data.promoTags),
    fastMoving: data.fastMoving === true,
    unitsSold: number(data.unitsSold ?? data.monthlySales ?? data.soldThisMonth ?? data.totalSales) || 0,
    demandRank: number(data.demandRank ?? data.salesRank),
    prebookAvailable: data.prebookAvailable === true,
    prebookDelivery: data.prebookDelivery ? String(data.prebookDelivery) : undefined,
  };
}

function dataMap(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, stock]) => [key, Math.max(0, Number(stock) || 0)]));
}

export function commerceFromFirestore(data: DocumentData): StoreCommerceConfig {
  const finiteAmount = (value: unknown, fallback: number) => {
    const result = Number(value);
    return Number.isFinite(result) && result >= 0 ? result : fallback;
  };
  return {
    productSearchIndexVersion: finiteAmount(data.productSearchIndexVersion, 0),
    minimumCartValue: finiteAmount(data.minimumCartValue, 0),
    freeDeliveryThreshold: finiteAmount(data.freeDeliveryThreshold, 4_999),
    distanceLimitKm: finiteAmount(data.distanceLimitKm, 10),
    deliveryFee: finiteAmount(data.deliveryFee, 85),
    deliveryOrigin: String(data.deliveryOrigin || 'Siwan'),
    upiAddress: String(data.upiAddress || '8538900011@fam'),
    categories: strings(data.categories),
    brands: strings(data.brands),
    banners: Array.isArray(data.banners)
      ? data.banners.filter((banner: StoreBanner) => banner.active && banner.image)
      : [],
    festivePickProductIds: strings(data.festivePickProductIds),
    trendingProductIds: strings(data.trendingProductIds),
    womenPickProductIds: strings(data.womenPickProductIds),
    sectionCatalogues: Array.isArray(data.sectionCatalogues)
      ? data.sectionCatalogues.filter((section) => section.active && Array.isArray(section.productIds))
      : [],
    offers: Array.isArray(data.offers)
      ? data.offers.filter((offer: RetailerOffer) => offer.active && offer.id && offer.kind && offer.title)
      : [],
    appearance: data.appearance && typeof data.appearance === 'object' ? data.appearance as StoreAppearance : undefined,
  };
}

export function productImageSource(image: unknown) {
  if (typeof image !== 'string' || !image || image.includes('placeholder-shoe')) return null;
  if (/^(https?:|data:|file:|content:|blob:)/i.test(image)) return { uri: image };
  return { uri: `https://footwearkart.com/${image.replace(/^\/+/, '')}` };
}

const categoryKeywords: Record<string, string[]> = {
  'Hawai Slippers': ['hawai', 'hawaii', 'flip flop'],
  Sneakers: ['sneaker', 'casual shoe'],
  'Men’s Sandals': ['sandal'],
  Sliders: ['slider', 'sliders', 'slide', 'slipper'],
  'Women’s Winter Bellies': ['bellies', 'ballerina', 'belly'],
  Slippers: ['slipper', 'flip flop', 'hawai', 'chappal', 'slide'],
  'Running Shoes': ['running', 'runner', 'jogging'],
  Sandals: ['sandal'],
  'Loose Products': ['loose', 'unboxed'],
  'EVA Footwear': ['eva', 'clog'],
  'Sports Shoes': ['sports shoe', 'sportswear', 'athletic shoe'],
  'School Shoes': ['school shoe'],
  'Formal Shoes': ['formal shoe', 'loafer'],
};

export function catalogCategorySearchTokens(category: string) {
  const aliases = Object.entries(categoryKeywords).find(([name]) => name.toLocaleLowerCase() === category.toLocaleLowerCase())?.[1];
  const terms = aliases ?? [category];
  return [...new Set(terms.flatMap((term) => term.toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((token, index) => token.length >= 2 && (index === 0 || !['shoe', 'shoes', 'footwear'].includes(token)))))].slice(0, 30);
}

export function productMatchesCategory(product: Product, category: string) {
  if (category === 'All') return true;
  const value = [product.name, product.category, product.subcategory, product.type, product.material, product.brand, ...product.tags]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/[-_]/g, ' ');
  const terms = Object.entries(categoryKeywords).find(([name]) => name.toLocaleLowerCase() === category.toLocaleLowerCase())?.[1] ?? [category.toLowerCase()];
  return terms.some((term) => value.includes(term));
}

export function productAudience(product: Pick<Product, 'audience' | 'name' | 'category' | 'subcategory' | 'type' | 'material' | 'tags'>): ProductAudience | undefined {
  const selected = String(product.audience || '').trim().toLowerCase();
  if (selected === 'kids' || selected === 'kid' || selected === 'children' || selected === 'child') return 'kids';
  if (selected === 'men' || selected === 'mens' || selected === 'male') return 'men';
  if (selected === 'women' || selected === 'womens' || selected === 'female' || selected === 'ladies') return 'women';
  if (selected === 'unisex' || selected === 'all') return 'unisex';
  const terms = [product.name, product.category, product.subcategory, product.type, product.material, ...product.tags]
    .filter(Boolean).join(' ').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  if (/(^| )(kids?|children|child|boys?|girls?|infant|toddler)( |$)/.test(terms)) return 'kids';
  if (/(^| )(womens?|ladies|lady|female|girls?|heels?|bellies|ballerina)( |$)/.test(terms)) return 'women';
  if (/(^| )(mens?|male|boys?)( |$)/.test(terms)) return 'men';
  return undefined;
}

export function quantityDiscountPercent(offers: RetailerOffer[], productId: string, pairCount: number) {
  return offers.filter((offer) => offer.active && offer.kind === 'quantity_discount' && offer.productId === productId && (offer.minimumPairs || 0) <= pairCount)
    .reduce((best, offer) => Math.max(best, Math.min(100, offer.discountPercent || 0)), 0);
}
