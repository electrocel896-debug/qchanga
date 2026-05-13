type NominatimResult = {
  lat?: string;
  lon?: string;
  display_name?: string;
  address?: {
    road?: string;
    pedestrian?: string;
    house_number?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    county?: string;
    state?: string;
    province?: string;
  };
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
};
