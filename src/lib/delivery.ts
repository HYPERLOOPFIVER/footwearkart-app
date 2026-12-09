import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';

export const SUPPORT_PHONE = '8538900011';
export const UPI_ID = '7004766211@ibl';
export const UPI_BANK = 'Union Bank of India';
export const ORIGIN_CITY = 'Siwan';

const STORE_LOCATION_STORAGE_KEY = 'footwearkart.store_location.v2';
const storeLocationStorageKey = (userId?: string | null) => userId ? `${STORE_LOCATION_STORAGE_KEY}.${userId}` : STORE_LOCATION_STORAGE_KEY;

const CITY_COORDINATES: Record<string, [number, number]> = {
  siwan: [26.2196, 84.3567], gopalganj: [26.4673, 84.44], chapra: [25.78, 84.75], saran: [25.78, 84.75],
  patna: [25.5941, 85.1376], muzaffarpur: [26.1209, 85.3647], motihari: [26.6486, 84.9166], bettiah: [26.8025, 84.5031],
  hajipur: [25.685, 85.209], ara: [25.556, 84.6603], arrah: [25.556, 84.6603], buxar: [25.5647, 83.9777],
  darbhanga: [26.1542, 85.8918], madhubani: [26.3537, 86.0717], samastipur: [25.8629, 85.781], saharsa: [25.8835, 86.6006],
  begusarai: [25.4182, 86.1272], bhagalpur: [25.2425, 86.9842], purnia: [25.7771, 87.4753], gaya: [24.7914, 85],
  sasaram: [24.949, 84.0314], dehri: [24.9277, 84.19], jamui: [24.926, 86.225], nawada: [24.8777, 85.535],
  banka: [24.8809, 86.9226], lakhisarai: [25.1677, 86.0945], munger: [25.3748, 86.4735], khagaria: [25.5022, 86.4671],
  kishanganj: [26.0911, 87.9384], araria: [26.1328, 87.4535], supaul: [26.1153, 86.595], sheohar: [26.515, 85.294],
  sitamarhi: [26.5887, 85.5013], jehanabad: [25.2137, 84.9871], aurangabad: [24.7457, 84.3742], 'bihar sharif': [25.1982, 85.5149],
  nalanda: [25.1357, 85.4438], rohtas: [24.952, 84.035], vaishali: [25.69, 85.21], kanti: [26.063, 85.204],
  mirganj: [26.355, 84.325], mairwa: [26.233, 84.15], darauli: [26.088, 84.12], andhar: [26.02, 84.39],
  basantpur: [26.25, 84.4], barharia: [26.325, 84.43], pachrukhi: [26.23, 84.42], raghunathpur: [26.265, 84.13],
  hussainganj: [26.2, 84.33], ziradei: [26.18, 84.28], siswan: [26.22, 84.24], bhagwanpur: [26.29, 84.37],
  daraundha: [26.2, 84.5], 'lakri nabiganj': [26.31, 84.35], 'naya bazar': [26.215, 84.36], 'siwan sadar': [26.2196, 84.3567],
  gorakhpur: [26.7606, 83.3732], deoria: [26.5023, 83.7791], ballia: [25.7610, 84.1497],
};

const PIN_CODE_MAP: Record<string, string> = {
  '841226': 'siwan',
  '841227': 'siwan',
  '841286': 'siwan',
  '841243': 'siwan',
  '841428': 'gopalganj',
  '841438': 'mirganj',
  '841301': 'chapra',
  '841302': 'chapra',
  '800001': 'patna',
  '800020': 'patna',
  '842001': 'muzaffarpur',
  '845401': 'motihari',
  '845438': 'bettiah',
};

function cityPoint(location: string) {
  const clean = location.toLowerCase().trim();
  // Check PIN code match first
  for (const [pin, cityName] of Object.entries(PIN_CODE_MAP)) {
    if (clean.includes(pin)) {
      const coords = CITY_COORDINATES[cityName];
      if (coords) return { latitude: coords[0], longitude: coords[1] };
    }
  }

  const town = clean.split(/[,.\s]+/)[0].trim();
  const match = Object.keys(CITY_COORDINATES).find((city) => clean.includes(city) || (town && town.includes(city)));
  const coordinates = match ? CITY_COORDINATES[match] : undefined;
  return coordinates ? { latitude: coordinates[0], longitude: coordinates[1] } : null;
}

function haversineDistance(latitude: number, longitude: number, origin: { latitude: number; longitude: number }) {
  const radians = (value: number) => (value * Math.PI) / 180;
  const latitudeDelta = radians(latitude - origin.latitude);
  const longitudeDelta = radians(longitude - origin.longitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(origin.latitude)) * Math.cos(radians(latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return Number((6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine))).toFixed(1));
}

export function distanceFromStoreCoordinates(latitude: number, longitude: number, deliveryOrigin = ORIGIN_CITY) {
  const origin = cityPoint(deliveryOrigin);
  return origin ? haversineDistance(latitude, longitude, origin) : null;
}

export function estimateDistanceFromStore(location: string, deliveryOrigin = ORIGIN_CITY) {
  if (!location || !location.trim()) return null;
  const destination = cityPoint(location);
  const origin = cityPoint(deliveryOrigin);
  return destination && origin ? haversineDistance(destination.latitude, destination.longitude, origin) : null;
}

/** Estimate a delivery window from straight-line PIN distance. */
export function calculateDeliveryEstimate(distanceKm: number | null | undefined): {
  minutes: number;
  hours: number;
  days: number | null;
  earliestDays: number | null;
  label: string;
  shortLabel: string;
} {
  if (distanceKm === null || distanceKm === undefined || isNaN(distanceKm) || distanceKm < 0) {
    return {
      minutes: 0,
      hours: 0,
      days: null,
      earliestDays: null,
      label: 'Add a delivery PIN to see the expected delivery window',
      shortLabel: 'PIN required',
    };
  }

  const travelMinutes = Math.ceil(distanceKm / 2) * 30;
  const processingDays = distanceKm > 200 ? 2 : 0;
  const totalMinutes = travelMinutes + processingDays * 24 * 60;
  const totalHours = Math.ceil(totalMinutes / 60);
  const days = Math.max(1, Math.ceil(totalMinutes / (24 * 60)));
  const earliestDays = Math.max(1, days - 3);
  const label = days === 1
    ? 'Delivery within 1 day'
    : `Delivery in ${earliestDays}–${days} days`;
  return {
    minutes: totalMinutes,
    hours: totalHours,
    days,
    earliestDays,
    label,
    shortLabel: label,
  };
}

export type SavedStoreLocation = {
  location: string;
  state?: string | null;
  address?: string | null;
  landmark?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  postalCode?: string | null;
  distanceKm?: number | null;
};

export async function getSavedStoreLocation(userId?: string | null): Promise<SavedStoreLocation | null> {
  try {
    const raw = await AsyncStorage.getItem(storeLocationStorageKey(userId));
    if (!raw) return null;
    return JSON.parse(raw) as SavedStoreLocation;
  } catch {
    return null;
  }
}

export async function saveStoreLocation(data: SavedStoreLocation, userId?: string | null): Promise<void> {
  try {
    await AsyncStorage.setItem(storeLocationStorageKey(userId), JSON.stringify(data));
  } catch {
    // ignore storage error
  }
}

export function useStoreLocation(userId?: string | null) {
  const [storeLocation, setStoreLocation] = useState<SavedStoreLocation | null>(null);
  const [locationOwnerId, setLocationOwnerId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void getSavedStoreLocation(userId).then((saved) => {
      if (active) {
        setStoreLocation(saved);
        setLocationOwnerId(userId ?? null);
        setLoaded(true);
      }
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const updateLocation = async (next: SavedStoreLocation) => {
    setStoreLocation(next);
    setLocationOwnerId(userId ?? null);
    await saveStoreLocation(next, userId);
  };

  const activeStoreLocation = locationOwnerId === (userId ?? null) ? storeLocation : null;
  const locationQuery = [activeStoreLocation?.location, activeStoreLocation?.state, activeStoreLocation?.postalCode].filter(Boolean).join(', ');
  const distance = activeStoreLocation?.distanceKm ??
    (typeof activeStoreLocation?.latitude === 'number' && typeof activeStoreLocation.longitude === 'number'
      ? distanceFromStoreCoordinates(activeStoreLocation.latitude, activeStoreLocation.longitude)
      : locationQuery
        ? estimateDistanceFromStore(locationQuery)
        : null);

  const estimate = calculateDeliveryEstimate(distance);

  return {
    storeLocation: activeStoreLocation,
    distanceKm: distance,
    deliveryEstimate: estimate,
    loaded,
    updateLocation,
  };
}
