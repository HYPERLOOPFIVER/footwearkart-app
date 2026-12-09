import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import type { User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { pairsPerProductSet, productStock, quantityDiscountPercent, sizeSetStock, type Product, type ProductSizeSet } from '@/lib/catalog';
import { useCatalog } from '@/components/catalog-provider';
import { useSavedProducts } from '@/components/saved-products-context';
import { db } from '@/lib/firebase';
import { recordUserInteraction } from '@/lib/user-activity';

export type CartLine = {
  key: string;
  product: Product;
  quantity: number;
  sizeSet?: ProductSizeSet;
  pairsPerSet: number;
};

type CartValue = {
  lines: CartLine[];
  lineCount: number;
  pairCount: number;
  subtotal: number;
  ready: boolean;
  synced: boolean;
  syncError: string | null;
  add: (product: Product, sizeSet: ProductSizeSet | undefined, quantity: number) => boolean;
  setQuantity: (key: string, quantity: number) => void;
  remove: (key: string) => void;
  clear: () => void;
};

const STORAGE_KEY = 'footwearkart.cart.v1';
const CartContext = createContext<CartValue | null>(null);

export function CartProvider({ children }: PropsWithChildren) {
  const { config } = useCatalog();
  const { user, authReady } = useSavedProducts();
  const [lines, setLines] = useState<CartLine[]>([]);
  const [localReady, setLocalReady] = useState(false);
  const [remoteReadyUser, setRemoteReadyUser] = useState<User | null>(null);
  const [accountCacheUserId, setAccountCacheUserId] = useState<string | null>(null);
  const [hasAccountCache, setHasAccountCache] = useState(false);
  const [linesOwnerId, setLinesOwnerId] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const linesOwnerIdRef = useRef<string | null>(null);
  const setLinesOwner = (userId: string | null) => {
    linesOwnerIdRef.current = userId;
    setLinesOwnerId(userId);
  };
  const linesRef = useRef<CartLine[]>([]);
  const previousUserId = useRef<string | null>(null);
  const pendingCartChanges = useRef(new Map<string, CartLine | null>());
  const pendingCartClear = useRef(false);
  const synced = !user || !db || (remoteReadyUser === user && !syncError);
  const ready = localReady && authReady && (!user || accountCacheUserId === user.uid) && (!user || linesOwnerId === user.uid) && (!user || !db || hasAccountCache || remoteReadyUser === user);
  const activeLines = useMemo(
    () => authReady && linesOwnerId === (user?.uid ?? null) ? lines : [],
    [authReady, lines, linesOwnerId, user?.uid],
  );

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(STORAGE_KEY).then((stored) => {
      if (!active || linesOwnerIdRef.current !== null) return;
      if (stored) {
        try {
          const saved = JSON.parse(stored) as CartLine[];
          if (Array.isArray(saved)) setLines(normalizeCartLines(saved));
        } catch {
          void AsyncStorage.removeItem(STORAGE_KEY);
        }
      }
      setLocalReady(true);
    }).catch(() => { if (active) setLocalReady(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => { linesRef.current = lines; }, [lines]);

  useEffect(() => {
    if (!authReady || !localReady) return;
    const userId = user?.uid ?? null;
    if (!userId) {
      pendingCartChanges.current.clear();
      pendingCartClear.current = false;
      return;
    }

    let active = true;
    pendingCartChanges.current.clear();
    pendingCartClear.current = false;
    void AsyncStorage.getItem(`${STORAGE_KEY}.${userId}`)
      .then((cached) => {
        if (!active) return;
        if (cached) {
          try {
            const saved = JSON.parse(cached) as CartLine[];
            if (Array.isArray(saved)) {
              setLines(normalizeCartLines(saved));
              setLinesOwner(userId);
              setHasAccountCache(true);
            } else {
              setLines([]);
              setLinesOwner(userId);
              setHasAccountCache(false);
            }
          } catch {
            setLines([]);
            setLinesOwner(userId);
            setHasAccountCache(false);
          }
        } else {
          setLines([]);
          setLinesOwner(userId);
          setHasAccountCache(false);
        }
        setSyncError(null);
        setAccountCacheUserId(userId);
      })
      .catch(() => {
        if (!active) return;
        setLines([]);
        setLinesOwner(userId);
        setHasAccountCache(false);
        setAccountCacheUserId(userId);
      });
    return () => { active = false; };
  }, [authReady, localReady, user?.uid]);

  useEffect(() => {
    if (!authReady || !localReady || (user && accountCacheUserId !== user.uid)) return;
    const userId = user?.uid ?? null;
    if (!userId) {
      if (previousUserId.current) {
        setLines([]);
        setLinesOwner(null);
        void AsyncStorage.setItem(STORAGE_KEY, '[]');
      }
      previousUserId.current = null;
      return;
    }

    previousUserId.current = userId;
    const firestore = db;
    if (!firestore) {
      return;
    }

    let active = true;
    const profileRef = doc(firestore, 'users', userId);
    void getDoc(profileRef).then(async (snapshot) => {
      if (!active) return;
      const savedCart = snapshot.data()?.cartItems;
      if (Array.isArray(savedCart)) {
        setLines(mergeCartChanges(normalizeCartLines(savedCart), pendingCartChanges.current, pendingCartClear.current));
        setLinesOwner(userId);
        setSyncError(null);
        pendingCartChanges.current.clear();
        pendingCartClear.current = false;
      } else {
        // Never seed an account from the previous account or the guest cart.
        // Only restore this user's own device cache, then apply edits made while loading.
        const accountCart = linesOwnerId === userId && hasAccountCache ? linesRef.current : [];
        const preservedCart = mergeCartChanges(accountCart, pendingCartChanges.current, pendingCartClear.current);
        pendingCartChanges.current.clear();
        pendingCartClear.current = false;
        setLines(preservedCart);
        setLinesOwner(userId);
        await setDoc(profileRef, {
          cartItems: serializeCartLines(preservedCart),
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }
    }).catch(async () => {
      if (active) setSyncError('Your cart could not sync with your account. Check your connection and try again.');
      // The account cache was already shown while the remote read ran.
      if (hasAccountCache) return;
      const cached = await AsyncStorage.getItem(`${STORAGE_KEY}.${userId}`).catch(() => null);
      if (active && cached) {
        try {
          setLines(mergeCartChanges(normalizeCartLines(JSON.parse(cached)), pendingCartChanges.current, pendingCartClear.current));
          setLinesOwner(userId);
        } catch { setLines([]); setLinesOwner(userId); }
      } else if (active) {
        setLines([]);
        setLinesOwner(userId);
      }
    }).finally(() => {
      if (active) {
        pendingCartChanges.current.clear();
        pendingCartClear.current = false;
        setRemoteReadyUser(user);
      }
    });

    return () => { active = false; };
  }, [accountCacheUserId, authReady, hasAccountCache, linesOwnerId, localReady, user, user?.uid]);

  useEffect(() => {
    if (!ready || linesOwnerId !== (user?.uid ?? null)) return;
    const key = user ? `${STORAGE_KEY}.${user.uid}` : STORAGE_KEY;
    void AsyncStorage.setItem(key, JSON.stringify(serializeCartLines(lines)));
  }, [lines, linesOwnerId, ready, user]);

  useEffect(() => {
    const firestore = db;
    if (!ready || !user || !firestore || remoteReadyUser !== user || linesOwnerId !== user.uid) return;
    const timer = setTimeout(() => {
      void setDoc(doc(firestore, 'users', user.uid), {
        cartItems: serializeCartLines(lines),
        updatedAt: serverTimestamp(),
      }, { merge: true })
        .then(() => setSyncError(null))
        .catch(() => setSyncError('Your cart is saved on this device, but could not sync with your account. Check your connection and try again.'));
    }, 500);
    return () => clearTimeout(timer);
  }, [lines, linesOwnerId, ready, remoteReadyUser, user]);

  const add = useCallback((product: Product, sizeSet: ProductSizeSet | undefined, quantity: number) => {
    const label = sizeSet?.label || 'Standard set';
    const key = `${product.id}:${sizeSet?.id || label}`;
    const pairsPerSet = pairsPerProductSet(product, sizeSet);
    const minimumPairs = sizeSet?.moq ?? product.moq;
    const minimumQuantity = Math.max(1, Math.ceil(minimumPairs / pairsPerSet));
    const nextQuantity = Math.max(minimumQuantity, Math.floor(quantity));
    if (product.inventoryTracked && (sizeSet ? sizeSetStock(sizeSet) : productStock(product)) < nextQuantity) return false;
    setLines((current) => {
      const scoped = user && linesOwnerId !== user.uid ? [] : current;
      const found = scoped.find((line) => line.key === key);
      const updated = found ? scoped.map((line) => line.key === key
        ? { ...line, product, quantity: line.quantity + nextQuantity, pairsPerSet, sizeSet }
        : line) : [...scoped, { key, product, quantity: nextQuantity, pairsPerSet, sizeSet }];
      if (user && remoteReadyUser !== user) pendingCartChanges.current.set(key, updated.find((line) => line.key === key) ?? null);
      return updated;
    });
    recordUserInteraction({ action: 'cart.add', targetType: 'product', targetId: product.id, route: '/cart' });
    return true;
  }, [linesOwnerId, remoteReadyUser, user]);

  const setQuantity = useCallback((key: string, quantity: number) => {
    setLines((current) => current.map((line) => {
      if (line.key !== key) return line;
      const minimum = Math.max(1, Math.ceil((line.sizeSet?.moq ?? line.product.moq) / line.pairsPerSet));
      const requested = Math.max(minimum, Math.floor(quantity));
      const stock = line.sizeSet ? sizeSetStock(line.sizeSet) : productStock(line.product);
      const capped = line.product.inventoryTracked ? Math.min(requested, Math.max(minimum, stock)) : requested;
      const updated = { ...line, quantity: capped };
      if (user && remoteReadyUser !== user) pendingCartChanges.current.set(key, updated);
      return updated;
    }));
    recordUserInteraction({ action: 'cart.quantity_change', targetType: 'cart_line', targetId: key, route: '/cart' });
  }, [remoteReadyUser, user]);

  const remove = useCallback((key: string) => {
    setLines((current) => current.filter((line) => line.key !== key));
    if (user && remoteReadyUser !== user) pendingCartChanges.current.set(key, null);
    recordUserInteraction({ action: 'cart.remove', targetType: 'cart_line', targetId: key, route: '/cart' });
  }, [remoteReadyUser, user]);
  const clear = useCallback(() => {
    setLines([]);
    if (user && remoteReadyUser !== user) {
      pendingCartClear.current = true;
      pendingCartChanges.current.clear();
    }
    recordUserInteraction({ action: 'cart.clear', targetType: 'cart', route: '/cart' });
  }, [remoteReadyUser, user]);
  const lineCount = activeLines.length;
  const pairCount = activeLines.reduce((sum, line) => sum + line.quantity * line.pairsPerSet, 0);
  const subtotal = activeLines.reduce((sum, line) => {
    const pairs = line.quantity * line.pairsPerSet;
    const rate = line.sizeSet?.price ?? line.product.price ?? line.product.netRate ?? 0;
    const discount = quantityDiscountPercent(config?.offers ?? [], line.product.id, pairs);
    return sum + pairs * rate * (1 - discount / 100);
  }, 0);
  const value = useMemo(() => ({ lines: activeLines, lineCount, pairCount, subtotal, ready, synced, syncError, add, setQuantity, remove, clear }), [activeLines, add, clear, lineCount, pairCount, ready, remove, setQuantity, subtotal, syncError, synced]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const value = useContext(CartContext);
  if (!value) throw new Error('useCart must be used within CartProvider.');
  return value;
}

function isCartLine(value: unknown): value is CartLine {
  if (!value || typeof value !== 'object') return false;
  const line = value as Partial<CartLine>;
  return typeof line.key === 'string'
    && typeof line.quantity === 'number'
    && line.quantity > 0
    && typeof line.pairsPerSet === 'number'
    && line.pairsPerSet > 0
    && Boolean(line.product && typeof line.product.id === 'string');
}

function normalizeCartLines(value: unknown): CartLine[] {
  if (!Array.isArray(value)) return [];
  return value.filter(isCartLine).map((line) => {
    const product = normalizeProduct(line.product);
    const sizeSet = line.sizeSet ? normalizeSizeSet(line.sizeSet) : undefined;
    return { ...line, product, sizeSet, pairsPerSet: pairsPerProductSet(product, sizeSet) };
  });
}

function mergeCartChanges(base: CartLine[], changes: Map<string, CartLine | null>, clearFirst: boolean): CartLine[] {
  const merged = new Map((clearFirst ? [] : base).map((line) => [line.key, line] as const));
  changes.forEach((line, key) => {
    if (line) merged.set(key, line);
    else merged.delete(key);
  });
  return [...merged.values()];
}

function serializeCartLines(lines: CartLine[]) {
  return lines.map((line) => ({
    key: line.key,
    quantity: line.quantity,
    pairsPerSet: line.pairsPerSet,
    product: compactProduct(line.product),
    ...(line.sizeSet ? { sizeSet: compactSizeSet(line.sizeSet) } : {}),
  }));
}

function compactProduct(product: Product): Product {
  const image = cartPreviewImage(product);
  return {
    id: product.id,
    name: product.name,
    brand: product.brand,
    category: product.category,
    image,
    images: [],
    price: product.price,
    ...(product.mrp !== undefined ? { mrp: product.mrp } : {}),
    ...(product.netRate !== undefined ? { netRate: product.netRate } : {}),
    moq: product.moq,
    sizes: product.sizes,
    sizeSets: product.sizeSets.map(compactSizeSet),
    tags: [],
    promoTags: [],
    fastMoving: product.fastMoving,
    unitsSold: product.unitsSold,
    ...(product.inventoryTracked !== undefined ? { inventoryTracked: product.inventoryTracked } : {}),
    ...(product.stockByWarehouse ? { stockByWarehouse: product.stockByWarehouse } : {}),
    prebookAvailable: product.prebookAvailable,
  };
}

function compactSizeSet(sizeSet: ProductSizeSet): ProductSizeSet {
  return {
    label: sizeSet.label,
    sizes: sizeSet.sizes,
    ...(sizeSet.id ? { id: sizeSet.id } : {}),
    ...(sizeSet.price !== undefined ? { price: sizeSet.price } : {}),
    ...(sizeSet.mrp !== undefined ? { mrp: sizeSet.mrp } : {}),
    ...(sizeSet.moq !== undefined ? { moq: sizeSet.moq } : {}),
    ...(sizeSet.pairsPerSet !== undefined ? { pairsPerSet: sizeSet.pairsPerSet } : {}),
    ...(sizeSet.pairsPerBox !== undefined ? { pairsPerBox: sizeSet.pairsPerBox } : {}),
    ...(sizeSet.stockByWarehouse ? { stockByWarehouse: sizeSet.stockByWarehouse } : {}),
    ...(sizeSet.active !== undefined ? { active: sizeSet.active } : {}),
  };
}

function normalizeProduct(product: Product): Product {
  return {
    ...product,
    name: typeof product.name === 'string' ? product.name : '',
    brand: typeof product.brand === 'string' ? product.brand : '',
    category: typeof product.category === 'string' ? product.category : '',
    image: cartPreviewImage(product),
    images: [],
    price: Number(product.price) || 0,
    moq: Number(product.moq) || 1,
    sizes: Array.isArray(product.sizes) ? product.sizes.filter((size): size is string => typeof size === 'string') : [],
    sizeSets: Array.isArray(product.sizeSets) ? product.sizeSets.map(normalizeSizeSet) : [],
    tags: Array.isArray(product.tags) ? product.tags : [],
    promoTags: Array.isArray(product.promoTags) ? product.promoTags : [],
    fastMoving: Boolean(product.fastMoving),
    unitsSold: Number(product.unitsSold) || 0,
    prebookAvailable: Boolean(product.prebookAvailable),
  };
}

function cartPreviewImage(product: Product): string {
  const gallery = Array.isArray(product.images) ? product.images : [];
  return gallery.find((image) => typeof image === 'string' && !/^data:image\//i.test(image))
    || (typeof product.image === 'string' && !/^data:image\//i.test(product.image) ? product.image : '')
    || product.image
    || gallery[0]
    || '';
}

function normalizeSizeSet(sizeSet: ProductSizeSet): ProductSizeSet {
  return {
    ...sizeSet,
    label: typeof sizeSet.label === 'string' ? sizeSet.label : 'Standard set',
    sizes: Array.isArray(sizeSet.sizes) ? sizeSet.sizes.filter((size): size is string => typeof size === 'string') : [],
    stockByWarehouse: sizeSet.stockByWarehouse && typeof sizeSet.stockByWarehouse === 'object' ? sizeSet.stockByWarehouse : {},
  };
}
