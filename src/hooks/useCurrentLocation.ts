import { useEffect, useState } from "react";
import * as Location from "expo-location";

export type CurrentLocation = {
  latitude: number;
  longitude: number;
};

export const FALLBACK_LOCATION: CurrentLocation = {
  latitude: -36.5418,
  longitude: -56.6905,
};

type CurrentLocationState = {
  location: CurrentLocation;
  loading: boolean;
  error: string | null;
  permissionStatus: Location.PermissionStatus | null;
  usingFallback: boolean;
};

export const useCurrentLocation = () => {
  const [state, setState] = useState<CurrentLocationState>({
    location: FALLBACK_LOCATION,
    loading: true,
    error: null,
    permissionStatus: null,
    usingFallback: true,
  });

  useEffect(() => {
    let isActive = true;

    const loadLocation = async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();

        if (!isActive) {
          return;
        }

        if (permission.status !== Location.PermissionStatus.GRANTED) {
          setState({
            location: FALLBACK_LOCATION,
            loading: false,
            error: "Permiti la ubicacion para ver changas cerca tuyo.",
            permissionStatus: permission.status,
            usingFallback: true,
          });
          return;
        }

        const position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
        });

        if (!isActive) {
          return;
        }

        setState({
          location: {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          },
          loading: false,
          error: null,
          permissionStatus: permission.status,
          usingFallback: false,
        });
      } catch {
        if (!isActive) {
          return;
        }

        setState({
          location: FALLBACK_LOCATION,
          loading: false,
          error: "No pudimos obtener tu ubicacion. Estamos usando una ubicacion de referencia.",
          permissionStatus: null,
          usingFallback: true,
        });
      }
    };

    void loadLocation();

    return () => {
      isActive = false;
    };
  }, []);

  return state;
};
