type NominatimResult = {
  lat?: string;
  lon?: string;
  display_name?: string;
  address?: {
    road?: string;
    pedestrian?: string;
    residential?: string;
    footway?: string;
    path?: string;
    house_number?: string;
    neighbourhood?: string;
    suburb?: string;
    city_district?: string;
    state_district?: string;
    quarter?: string;
    hamlet?: string;
    locality?: string;
    borough?: string;
    postcode?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    county?: string;
    state?: string;
    province?: string;
  };
};

type NominatimReverseResult = {
  display_name?: string;
  address?: NominatimResult["address"];
  error?: string;
};

type ReverseGeocodeResult = ReturnType<typeof parseAddressParts> & {
  formattedAddress: string;
  rawAddress: NominatimResult["address"] | null;
  rawDisplayName: string | null;
};

type LocalityCenter = {
  name: string;
  latitude: number;
  longitude: number;
};

const NOMINATIM_USER_AGENT = "QChanga/1.0 (reverse-geocoding; contact: soporte@qchanga.app)";
const NOMINATIM_MIN_REQUEST_INTERVAL_MS = 1200;
const REVERSE_GEOCODE_COORDINATE_PRECISION = 5;
const reverseGeocodeCache = new Map<string, ReverseGeocodeResult | null>();
const reverseGeocodePendingRequests = new Map<string, Promise<ReverseGeocodeResult | null>>();
let lastNominatimReverseRequestAt = 0;
let reverseGeocodeRequestQueue = Promise.resolve();

const LA_COSTA_LOCALITY_CENTERS: LocalityCenter[] = [
  { name: "San Clemente del Tuyú", latitude: -36.3569, longitude: -56.7232 },
  { name: "Las Toninas", latitude: -36.4894, longitude: -56.7017 },
  { name: "Santa Teresita", latitude: -36.5418, longitude: -56.6905 },
  { name: "Mar del Tuyú", latitude: -36.5746, longitude: -56.6887 },
  { name: "Costa del Este", latitude: -36.6084, longitude: -56.6884 },
  { name: "Aguas Verdes", latitude: -36.6372, longitude: -56.6905 },
  { name: "La Lucila del Mar", latitude: -36.6511, longitude: -56.6865 },
  { name: "Costa Azul", latitude: -36.6637, longitude: -56.6819 },
  { name: "San Bernardo", latitude: -36.6871, longitude: -56.6782 },
  { name: "Mar de Ajó", latitude: -36.7249, longitude: -56.6768 },
  { name: "Nueva Atlantis", latitude: -36.7849, longitude: -56.6888 },
];

const normalizeText = (value?: string | null) =>
  value
    ?.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim() ?? "";

const degreesToRadians = (degrees: number) => degrees * (Math.PI / 180);

const calculateDistanceKm = (from: { latitude: number; longitude: number }, to: { latitude: number; longitude: number }) => {
  const earthRadiusKm = 6371;
  const deltaLatitude = degreesToRadians(to.latitude - from.latitude);
  const deltaLongitude = degreesToRadians(to.longitude - from.longitude);
  const startLatitude = degreesToRadians(from.latitude);
  const endLatitude = degreesToRadians(to.latitude);
  const haversine =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(startLatitude) * Math.cos(endLatitude) * Math.sin(deltaLongitude / 2) ** 2;

  return earthRadiusKm * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

const wait = (milliseconds: number) => new Promise<void>((resolve) => {
  setTimeout(resolve, milliseconds);
});

const buildReverseGeocodeCacheKey = (latitude: number, longitude: number) =>
  `${latitude.toFixed(REVERSE_GEOCODE_COORDINATE_PRECISION)},${longitude.toFixed(REVERSE_GEOCODE_COORDINATE_PRECISION)}`;

const waitForNominatimReverseSlot = () => {
  const queuedWait = reverseGeocodeRequestQueue.then(async () => {
    const elapsed = Date.now() - lastNominatimReverseRequestAt;
    const remaining = NOMINATIM_MIN_REQUEST_INTERVAL_MS - elapsed;

    if (remaining > 0) {
      await wait(remaining);
    }

    lastNominatimReverseRequestAt = Date.now();
  });

  reverseGeocodeRequestQueue = queuedWait.catch(() => undefined);

  return queuedWait;
};

const inferLaCostaLocality = (latitude: number, longitude: number) => {
  const nearest = LA_COSTA_LOCALITY_CENTERS.map((center) => ({
    ...center,
    distanceKm: calculateDistanceKm({ latitude, longitude }, center),
  })).sort((left, right) => left.distanceKm - right.distanceKm)[0];

  return nearest && nearest.distanceKm <= 18 ? nearest : null;
};

export type GeocodedAddress = {
  latitude: number;
  longitude: number;
  displayName: string | null;
  query: string;
};

export type AddressSuggestion = {
  id: string;
  address: string;
  city: string;
  province: string;
  latitude: number;
  longitude: number;
  formattedAddress: string;
};

const parseSuggestion = (item: NominatimResult, index: number): AddressSuggestion | null => {
  const latitude = item.lat ? parseFloat(item.lat) : Number.NaN;
  const longitude = item.lon ? parseFloat(item.lon) : Number.NaN;

  if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
    return null;
  }

  const addressParts = [
    item.address?.road ?? item.address?.pedestrian,
    item.address?.house_number,
  ].filter(Boolean);
  const city =
    item.address?.city ??
    item.address?.town ??
    item.address?.village ??
    item.address?.municipality ??
    item.address?.county ??
    "";
  const province = item.address?.state ?? item.address?.province ?? "Buenos Aires";
  const formattedAddress = item.display_name ?? addressParts.join(" ");

  return {
    id: `${latitude}:${longitude}:${index}`,
    address: addressParts.join(" ").trim(),
    city,
    province,
    latitude,
    longitude,
    formattedAddress,
  };
};

const parseAddressParts = (address: NominatimResult["address"] | undefined, latitude: number, longitude: number) => {
  const road = address?.road ?? address?.pedestrian ?? address?.residential ?? address?.footway ?? address?.path ?? "";
  const houseNumber = address?.house_number ?? "";
  const localityCandidates = [
    address?.city,
    address?.town,
    address?.village,
    address?.suburb,
    address?.municipality,
    address?.county,
    address?.state_district,
    address?.locality,
    address?.hamlet,
    address?.neighbourhood,
    address?.quarter,
    address?.city_district,
    address?.borough,
  ].filter((value): value is string => Boolean(value?.trim()));
  const detectedLaCostaLocality = localityCandidates.find((candidate) =>
    LA_COSTA_LOCALITY_CENTERS.some((center) => normalizeText(center.name) === normalizeText(candidate)),
  );
  const inferredLocality = inferLaCostaLocality(latitude, longitude);
  const city =
    detectedLaCostaLocality ??
    inferredLocality?.name ??
    localityCandidates[0] ??
    "";
  const province = address?.state ?? address?.province ?? "Buenos Aires";

  return {
    street: road,
    houseNumber,
    address: [road, houseNumber].filter(Boolean).join(" ").trim(),
    city,
    province,
    postcode: address?.postcode ?? null,
    inferredLocality: inferredLocality
      ? { name: inferredLocality.name, distanceKm: Number(inferredLocality.distanceKm.toFixed(2)) }
      : null,
  };
};

const prioritizeBuenosAiresCosta = (suggestions: AddressSuggestion[]) =>
  [...suggestions].sort((left, right) => {
    const leftText = `${left.formattedAddress} ${left.city} ${left.province}`.toLowerCase();
    const rightText = `${right.formattedAddress} ${right.city} ${right.province}`.toLowerCase();
    const score = (value: string) =>
      (value.includes("buenos aires") ? 2 : 0) + (value.includes("la costa") ? 3 : 0);

    return score(rightText) - score(leftText);
  });

export const geocodingService = {
  async searchAddressSuggestions(queryText: string) {
    const normalizedQuery = queryText.trim();

    if (normalizedQuery.length < 3) {
      return [];
    }

    try {
      const query = `${normalizedQuery}, Buenos Aires, Argentina`;
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&countrycodes=ar&q=${encodeURIComponent(query)}`,
      );

      if (!response.ok) {
        return [];
      }

      const results = (await response.json()) as NominatimResult[];
      const suggestions = results
        .map(parseSuggestion)
        .filter((item): item is AddressSuggestion => item !== null);

      return prioritizeBuenosAiresCosta(suggestions);
    } catch {
      return [];
    }
  },

  async geocodeAddress(address: string, city: string, province = "Buenos Aires") {
    const normalizedProvince = province.toLowerCase().includes("buenos aires")
      ? "Buenos Aires"
      : province.trim();
    const query = `${address.trim()}, ${city.trim()}, ${normalizedProvince}, Argentina`;

    console.log("[QCHANGA:geocoding] query", {
      address,
      city,
      province: normalizedProvince,
      query,
    });
    console.log("[QCHANGA:geocoding] final-query", { query });
    console.log("[QCHANGA:geocoding] publish-query", { query });

    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`,
      );

      if (!response.ok) {
        console.log("[QCHANGA:geocoding] failed", {
          query,
          status: response.status,
        });
        console.log("[QCHANGA:geocoding] publish-failed", {
          query,
          status: response.status,
        });
        return null;
      }

      const results = (await response.json()) as NominatimResult[];
      const firstResult = results[0];

      if (!firstResult?.lat || !firstResult.lon) {
        console.log("[QCHANGA:geocoding] failed", {
          query,
          reason: "empty-result",
        });
        console.log("[QCHANGA:geocoding] publish-failed", {
          query,
          reason: "empty-result",
        });
        return null;
      }

      const latitude = parseFloat(firstResult.lat);
      const longitude = parseFloat(firstResult.lon);

      if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
        console.log("[QCHANGA:geocoding] failed", {
          query,
          reason: "invalid-coordinates",
          lat: firstResult.lat,
          lon: firstResult.lon,
        });
        console.log("[QCHANGA:geocoding] publish-failed", {
          query,
          reason: "invalid-coordinates",
          lat: firstResult.lat,
          lon: firstResult.lon,
        });
        return null;
      }

      const result = {
        latitude,
        longitude,
        displayName: firstResult.display_name ?? null,
        query,
      };

      console.log("[QCHANGA:geocoding] result", result);
      console.log("[QCHANGA:geocoding] publish-success", result);

      return result;
    } catch (error) {
      console.log("[QCHANGA:geocoding] failed", {
        query,
        error,
      });
      console.log("[QCHANGA:geocoding] publish-failed", {
        query,
        error,
      });
      return null;
    }
  },

  async reverseGeocode(latitude: number, longitude: number) {
    const cacheKey = buildReverseGeocodeCacheKey(latitude, longitude);
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&lat=${latitude}&lon=${longitude}`;

    if (reverseGeocodeCache.has(cacheKey)) {
      const cachedResult = reverseGeocodeCache.get(cacheKey) ?? null;

      console.log("[QCHANGA:geocoding] reverse:cache-hit", {
        latitude,
        longitude,
        cacheKey,
        found: cachedResult !== null,
      });

      return cachedResult;
    }

    const pendingRequest = reverseGeocodePendingRequests.get(cacheKey);

    if (pendingRequest) {
      console.log("[QCHANGA:geocoding] reverse:pending-hit", {
        latitude,
        longitude,
        cacheKey,
      });

      return pendingRequest;
    }

    console.log("[QCHANGA:geocoding] reverse:start", {
      latitude,
      longitude,
      cacheKey,
      url,
    });

    const request = (async (): Promise<ReverseGeocodeResult | null> => {
      await waitForNominatimReverseSlot();

      const response = await fetch(url, {
        headers: {
          "Accept-Language": "es-AR",
          "User-Agent": NOMINATIM_USER_AGENT,
        },
      });

      console.log("[QCHANGA:geocoding] reverse:http", {
        latitude,
        longitude,
        cacheKey,
        status: response.status,
        ok: response.ok,
      });

      if (!response.ok) {
        console.log("[QCHANGA:geocoding] reverse:blocked-or-failed", {
          latitude,
          longitude,
          cacheKey,
          status: response.status,
          reason: response.status === 403 ? "nominatim-forbidden" : "http-not-ok",
        });
        reverseGeocodeCache.set(cacheKey, null);
        return null;
      }

      const result = (await response.json()) as NominatimReverseResult;
      const parts = parseAddressParts(result.address, latitude, longitude);
      const formattedAddress = result.display_name ?? [parts.address, parts.city, parts.province].filter(Boolean).join(", ");

      console.log("[QCHANGA:geocoding] reverse:result", {
        latitude,
        longitude,
        displayName: result.display_name ?? null,
        address: result.address ?? null,
        parsed: parts,
        appliedStreet: parts.street,
        appliedHouseNumber: parts.houseNumber,
        appliedCity: parts.city,
        appliedProvince: parts.province,
        emptyBecauseMissingRealData: {
          street: !parts.street,
          houseNumber: !parts.houseNumber,
          city: !parts.city,
          province: !parts.province,
        },
        error: result.error ?? null,
      });

      return {
        ...parts,
        formattedAddress,
        rawAddress: result.address ?? null,
        rawDisplayName: result.display_name ?? null,
      };
    })();

    reverseGeocodePendingRequests.set(cacheKey, request);

    try {
      const result = await request;
      reverseGeocodeCache.set(cacheKey, result);
      return result;
    } catch (error) {
      console.log("[QCHANGA:geocoding] reverse:failed", {
        latitude,
        longitude,
        cacheKey,
        error: error instanceof Error ? error.message : String(error),
      });
      reverseGeocodeCache.set(cacheKey, null);
      return null;
    } finally {
      reverseGeocodePendingRequests.delete(cacheKey);
    }
  },
};
