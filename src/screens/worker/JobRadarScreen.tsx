import { useEffect, useMemo, useState } from "react";
import { NavigationProp, ParamListBase, useNavigation } from "@react-navigation/native";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { useCurrentLocation } from "@/hooks/useCurrentLocation";
import { jobService } from "@/services/jobService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Job } from "@/types/entities";

const DEFAULT_WORK_RADIUS_KM = 10;

type Coordinate = {
  latitude: number;
  longitude: number;
};

type RadarJob = {
  job: Job;
  coordinate: Coordinate | null;
  distanceKm: number | null;
  isNear: boolean;
};

const isValidCoordinate = (latitude: unknown, longitude: unknown) =>
  typeof latitude === "number" &&
  typeof longitude === "number" &&
  latitude >= -90 &&
  latitude <= 90 &&
  longitude >= -180 &&
  longitude <= 180;

const getJobCoordinate = (job: Job): Coordinate | null => {
  if (isValidCoordinate(job.latitude, job.longitude)) {
    return {
      latitude: job.latitude as number,
      longitude: job.longitude as number,
    };
  }

  if (isValidCoordinate(job.location?.lat, job.location?.lng)) {
    return {
      latitude: job.location?.lat as number,
      longitude: job.location?.lng as number,
    };
  }

  return null;
};

const degreesToRadians = (degrees: number) => degrees * (Math.PI / 180);

const calculateDistanceKm = (from: Coordinate, to: Coordinate) => {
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

const getLocationLabel = (job: Job) => {
  const location = [job.address, job.city].filter(Boolean).join(", ");
  return location || "Ubicacion a confirmar";
};

const getPriceLabel = (job: Job) => {
  if (job.estimatedTotal !== null) {
    return `$${job.estimatedTotal} estimado`;
  }

  if (job.fixedPrice !== null) {
    return `$${job.fixedPrice}`;
  }

  if (job.hourlyRate !== null) {
    return `$${job.hourlyRate} por hora`;
  }

  return "Precio a acordar";
};

export const JobRadarScreen = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { profile } = useAuth();
  const { location, loading: locationLoading, error: locationError, usingFallback } = useCurrentLocation();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const workRadiusKm =
    typeof profile?.workRadiusKm === "number" && profile.workRadiusKm > 0
      ? profile.workRadiusKm
      : DEFAULT_WORK_RADIUS_KM;

  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubscribe = jobService.subscribeOpenJobs(
      (openJobs) => {
        setJobs(openJobs);
        setLoading(false);
      },
      (message) => {
        setError(message || "No se pudieron cargar las changas del radar.");
        setLoading(false);
      },
    );

    return unsubscribe;
  }, []);

  const radarJobs = useMemo<RadarJob[]>(() => {
    return jobs
      .map((job) => {
        const coordinate = getJobCoordinate(job);
        const distanceKm = coordinate ? calculateDistanceKm(location, coordinate) : null;

        return {
          job,
          coordinate,
          distanceKm,
          isNear: distanceKm !== null && distanceKm <= workRadiusKm,
        };
      })
      .sort((left, right) => {
        if (left.distanceKm === null) {
          return 1;
        }

        if (right.distanceKm === null) {
          return -1;
        }

        return left.distanceKm - right.distanceKm;
      });
  }, [jobs, location, workRadiusKm]);

  const unlocatedRadarJobs = useMemo(
    () => radarJobs.filter((item) => item.coordinate === null),
    [radarJobs],
  );

  return (
    <Screen title="Radar de changas" subtitle="Changas disponibles cerca de tu ubicacion" contentMaxWidth={860} compactMobile denseMobile>
      <Card style={styles.locationCard}>
        <View style={styles.locationHeader}>
          <View>
            <Text style={styles.locationTitle}>Changas cerca</Text>
            <Text style={styles.locationSubtitle}>
              {usingFallback ? "Ubicacion de referencia" : "Tu ubicacion actual"}
            </Text>
          </View>
          <Text style={styles.radiusPill}>Radio {workRadiusKm} km</Text>
        </View>
        <View style={styles.locationSummary}>
          <Text style={styles.coordinateText}>
            {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}
          </Text>
          <Text style={styles.notice}>
            El mapa esta disponible en la version web. En Expo Go mostramos las changas ordenadas por distancia.
          </Text>
        </View>

        {locationLoading ? <Text style={styles.notice}>Obteniendo tu ubicacion...</Text> : null}
        {locationError ? <Text style={styles.locationError}>{locationError}</Text> : null}
        {usingFallback && !locationError ? (
          <Text style={styles.notice}>Usando Santa Teresita como referencia temporal.</Text>
        ) : null}
      </Card>

      {loading ? <Text>Cargando changas...</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      {!loading && radarJobs.length === 0 ? (
        <EmptyState
          title="Sin changas abiertas"
          description="Cuando haya publicaciones activas, apareceran en tu radar."
        />
      ) : null}

      {!loading && unlocatedRadarJobs.length > 0 ? (
        <Text style={styles.notice}>
          Hay {unlocatedRadarJobs.length} changa(s) sin ubicacion confirmada.
        </Text>
      ) : null}

      {radarJobs.map((item) => (
        <Card key={item.job.id} style={styles.radarJobCard}>
          <View style={styles.jobCardHeader}>
            <View style={styles.jobCardText}>
              <Text style={styles.title}>{item.job.title}</Text>
              <Text style={styles.meta}>
                {item.distanceKm !== null
                  ? `${getLocationLabel(item.job)} - A ${item.distanceKm.toFixed(1)} km`
                  : "Esta changa no tiene ubicacion confirmada."}
              </Text>
            </View>
            <Text style={styles.price}>{getPriceLabel(item.job)}</Text>
          </View>
          <Button
            title="Ver changa"
            compact
            onPress={() => navigation.navigate("WorkerJobDetail", { jobId: item.job.id })}
          />
        </Card>
      ))}
    </Screen>
  );
};

const styles = StyleSheet.create({
  locationHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  locationTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  locationSubtitle: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 13,
  },
  radiusPill: {
    borderRadius: 999,
    backgroundColor: colors.primary,
    color: colors.surface,
    fontWeight: "700",
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  locationSummary: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#d6e2df",
    backgroundColor: colors.background,
    padding: 10,
    gap: 3,
  },
  coordinateText: {
    color: colors.text,
    fontWeight: "800",
  },
  notice: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 12,
  },
  locationError: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "700",
  },
  jobCardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  jobCardText: {
    flex: 1,
    gap: spacing.xs,
  },
  title: {
    color: colors.text,
    fontWeight: "700",
    fontSize: 16,
  },
  price: {
    color: colors.text,
    fontWeight: "800",
  },
  meta: {
    ...secondaryItalic,
    color: colors.mutedText,
  },
  error: {
    color: colors.danger,
  },
  locationCard: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  radarJobCard: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
});


