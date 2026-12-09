import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { arrayRemove, arrayUnion, collection, documentId, onSnapshot, query, serverTimestamp, setDoc, where, getDocs, doc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { productFromFirestore, type Product } from '@/lib/catalog';

type SavedProductsValue = {
  user: User | null;
  authReady: boolean;
  savedProductIds: string[];
  savedProducts: Product[];
  loading: boolean;
  ready: boolean;
  toggleSaved: (productId: string) => Promise<void>;
};

const SavedProductsContext = createContext<SavedProductsValue | null>(null);

export function SavedProductsProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<User | null>(auth?.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser : null);
  const [authReady, setAuthReady] = useState(!auth);
  const [savedProductIds, setSavedProductIds] = useState<string[]>([]);
  const [loadedProducts, setLoadedProducts] = useState<Product[]>([]);
  const [loadedIdsKey, setLoadedIdsKey] = useState('');
  const [ready, setReady] = useState(!auth);

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (nextUser) => {
      const retailer = nextUser && !nextUser.isAnonymous ? nextUser : null;
      setUser(retailer);
      setAuthReady(true);
      setReady(!retailer);
      setSavedProductIds([]);
      if (!retailer) {
        setLoadedProducts([]);
        setLoadedIdsKey('');
      }
    }, () => {
      setUser(null);
      setSavedProductIds([]);
      setLoadedProducts([]);
      setLoadedIdsKey('');
      setReady(true);
      setAuthReady(true);
    });
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user || !db) return;
    return onSnapshot(doc(db, 'users', user.uid), (snapshot) => {
      const value: unknown = snapshot.data()?.savedProductIds;
      setSavedProductIds(Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string'))] : []);
      setReady(true);
    }, () => { setSavedProductIds([]); setReady(true); });
  }, [authReady, user]);

  useEffect(() => {
    const firestore = db;
    if (!firestore || !savedProductIds.length) return;

    let active = true;
    const ids = [...savedProductIds];
    const idsKey = `${user?.uid || ''}:${ids.join('|')}`;
    const chunks = Array.from({ length: Math.ceil(ids.length / 30) }, (_, index) => ids.slice(index * 30, index * 30 + 30));
    void Promise.all(chunks.map((ids) => getDocs(query(collection(firestore, 'products'), where(documentId(), 'in', ids)))))
      .then((snapshots) => {
        if (!active) return;
        const byId = new Map(snapshots.flatMap((snapshot) => snapshot.docs.map((item) => [item.id, productFromFirestore(item.id, item.data())] as const)));
        setLoadedProducts(ids.map((id) => byId.get(id)).filter((item): item is Product => Boolean(item)));
        setLoadedIdsKey(idsKey);
      })
      .catch(() => { if (active) { setLoadedProducts([]); setLoadedIdsKey(idsKey); } });

    return () => { active = false; };
  }, [savedProductIds, user]);

  const toggleSaved = useCallback(async (productId: string) => {
    if (!user || !db) throw new Error('Sign in to save footwear styles.');
    const isSaved = savedProductIds.includes(productId);
    await setDoc(doc(db, 'users', user.uid), {
      savedProductIds: isSaved ? arrayRemove(productId) : arrayUnion(productId),
      updatedAt: serverTimestamp(),
    }, { merge: true });
  }, [savedProductIds, user]);

  const productsById = useMemo(() => new Map(loadedProducts.map((product) => [product.id, product])), [loadedProducts]);
  const savedProducts = useMemo(() => savedProductIds.flatMap((id) => {
    const product = productsById.get(id);
    return product ? [product] : [];
  }), [productsById, savedProductIds]);
  const loading = Boolean(savedProductIds.length && loadedIdsKey !== `${user?.uid || ''}:${savedProductIds.join('|')}`);
  const value = useMemo(() => ({ user, authReady, savedProductIds, savedProducts, loading, ready, toggleSaved }), [authReady, loading, ready, savedProductIds, savedProducts, toggleSaved, user]);
  return <SavedProductsContext.Provider value={value}>{children}</SavedProductsContext.Provider>;
}

export function useSavedProducts() {
  const context = useContext(SavedProductsContext);
  if (!context) throw new Error('useSavedProducts must be used within SavedProductsProvider.');
  return context;
}
