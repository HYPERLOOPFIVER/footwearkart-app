export type IndiaPinLookup = {
  postalCode: string;
  postOffice: string;
  district: string;
  state: string;
  latitude: number | null;
  longitude: number | null;
};

type IndiaPinApiOffice = {
  office_name?: unknown;
  pincode?: unknown;
  delivery_status?: unknown;
  district?: unknown;
  state?: unknown;
  latitude?: unknown;
  longitude?: unknown;
};

type IndiaPinApiResponse = {
  success?: unknown;
  data?: {
    pincode?: unknown;
    post_offices?: IndiaPinApiOffice[];
  };
};

function isCoordinatePair(office: IndiaPinApiOffice): office is IndiaPinApiOffice & { latitude: number; longitude: number } {
  return typeof office.latitude === 'number' && Number.isFinite(office.latitude) && Math.abs(office.latitude) <= 90
    && typeof office.longitude === 'number' && Number.isFinite(office.longitude) && Math.abs(office.longitude) <= 180;
}

export async function lookupIndiaPin(postalCode: string, signal: AbortSignal): Promise<IndiaPinLookup> {
  if (!/^[1-9]\d{5}$/.test(postalCode)) {
    throw new Error('Enter a valid 6-digit Indian PIN code.');
  }

  const response = await fetch(`https://api.pincodeapi.in/api/v1/pincode/${postalCode}`, { signal });
  if (!response.ok) {
    throw new Error(response.status === 429 ? 'PIN lookup is busy. Try again in a moment.' : 'PIN lookup is temporarily unavailable.');
  }

  const payload = await response.json() as IndiaPinApiResponse;
  const offices = payload.success === true && payload.data?.pincode === postalCode && Array.isArray(payload.data.post_offices)
    ? payload.data.post_offices
    : [];
  const office = offices.find((candidate) =>
    candidate.delivery_status === 'Delivery'
      && typeof candidate.office_name === 'string'
      && typeof candidate.district === 'string'
      && typeof candidate.state === 'string'
      && isCoordinatePair(candidate)
  ) ?? offices.find((candidate) =>
    typeof candidate.office_name === 'string'
      && typeof candidate.district === 'string'
      && typeof candidate.state === 'string'
  );

  if (!office || typeof office.office_name !== 'string' || typeof office.district !== 'string' || typeof office.state !== 'string') {
    throw new Error('That PIN code was not found. Check the 6 digits and try again.');
  }

  const hasCoordinates = isCoordinatePair(office);
  return {
    postalCode,
    postOffice: office.office_name,
    district: office.district,
    state: office.state,
    latitude: hasCoordinates ? office.latitude : null,
    longitude: hasCoordinates ? office.longitude : null,
  };
}
