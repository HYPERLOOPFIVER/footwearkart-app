import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  type Auth,
} from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
// Firebase 13's React Native entry exports this, but its shared public .d.ts does not.
// @ts-expect-error This export is present in Firebase's React Native platform bundle.
import { getReactNativePersistence } from 'firebase/auth';

const firebaseConfig = {
  apiKey: 'AIzaSyAbCa9uv6mM6Tgkgy2kPY0eRxsv3Z63wLM',
  authDomain: 'brothers-5a754.firebaseapp.com',
  projectId: 'brothers-5a754',
  storageBucket: 'brothers-5a754.firebasestorage.app',
  messagingSenderId: '255770311620',
  appId: '1:255770311620:web:3af98ab133b2bafcb98291',
  measurementId: 'G-4J5R1KF59W',
};

export const firebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId,
);

export const firebaseApp = firebaseConfigured
  ? getApps().length ? getApp() : initializeApp(firebaseConfig)
  : null;

function createAuth(): Auth | null {
  if (!firebaseApp) return null;

  if (process.env.EXPO_OS === 'web') {
    return getAuth(firebaseApp);
  }

  try {
    return initializeAuth(firebaseApp, {
      persistence: getReactNativePersistence(AsyncStorage),
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already-initialized')) {
      return getAuth(firebaseApp);
    }
    throw error;
  }
}

export const auth = createAuth();
export const db: Firestore | null = firebaseApp ? getFirestore(firebaseApp) : null;
export const storage: FirebaseStorage | null = firebaseApp ? getStorage(firebaseApp) : null;
