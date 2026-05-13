import React, { useEffect, useMemo, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import { NavigationProp, ParamListBase, useNavigation } from "@react-navigation/native";
import { divIcon } from "leaflet";
import { MapContainer, Marker, Polyline, Popup, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { jobService } from "@/services/jobService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { Job } from "@/types/entities";

const DEFAULT_WORK_RADIUS_KM = 10;
const ESRI_TOPO_ATTRIBUTION =
  "Tiles &copy; Esri, HERE, Garmin, FAO, NOAA, USGS, &copy; OpenStreetMap contributors";
const FALLBACK_WORKER_LOCATION = {
  latitude: -36.5418,
  longitude: -56.6905,
};

type Coordinate = {
  latitude: number;
  longitude: number;
};

type RadarJob = {
  job: Job;
  distanceKm: number | null;
  isNear: boolean;
};

const isValidCoordinate = (latitude: number | null, longitude: number | null) =>
  typeof latitude === "number" &&
  typeof longitude === "number" &&
  latitude >= -90 &&
  latitude <= 90 &&
  longitude >= -180 &&
  longitude <= 180;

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

const workerIcon = divIcon({
  className: "qchanga-worker-marker",
  html: '<div class="qchanga-marker-shell qchanga-marker-user"><div class="qchanga-marker-pulse"></div><div class="qchanga-marker-core"></div></div>',
  iconSize: [42, 42],
  iconAnchor: [21, 21],
});

const jobIcon = divIcon({
  className: "qchanga-job-marker",
  html: '<div class="qchanga-pin-shell"><div class="qchanga-pin-glow"></div><div class="qchanga-pin-head"><div class="qchanga-pin-dot"></div></div><div class="qchanga-pin-tip"></div></div>',
  iconSize: [30, 38],
  iconAnchor: [15, 36],
});

const MapChromeStyles = () =>
  React.createElement("style", {
    dangerouslySetInnerHTML: {
      __html: `
        .qchanga-modern-map .leaflet-container {
          background: #EAF6FF;
          font-family: inherit;
        }
        .qchanga-modern-map .leaflet-tile-pane {
          filter: saturate(1.24) contrast(1.10) brightness(1.02);
        }
        .qchanga-modern-map .leaflet-control-zoom {
          border: 0;
          border-radius: 16px;
          overflow: hidden;
          box-shadow: 0 18px 40px rgba(18,59,122,0.20), 0 0 32px rgba(255,140,0,0.12);
          backdrop-filter: blur(12px);
        }
        .qchanga-modern-map .leaflet-control-zoom a {
          width: 36px;
          height: 36px;
          line-height: 36px;
          border: 0;
          color: #123B7A;
          background: rgba(255,255,255,0.92);
          font-weight: 900;
        }
        .qchanga-modern-map .leaflet-control-zoom a:hover {
          background: rgba(255,140,0,0.92);
          color: #FFFFFF;
        }
        .qchanga-modern-map .leaflet-control-attribution {
          border-top-left-radius: 12px;
          background: rgba(255,255,255,0.82);
          color: rgba(7,26,70,0.56);
          font-size: 10px;
          padding: 3px 7px;
        }
        .qchanga-modern-map .leaflet-control-attribution a {
          color: rgba(91,61,245,0.78);
        }
        .qchanga-modern-map .leaflet-popup-content-wrapper {
          border-radius: 18px;
          background: rgba(255,255,255,0.96);
          box-shadow: 0 22px 54px rgba(0,0,0,0.32);
        }
        .qchanga-modern-map .leaflet-popup-tip {
          background: rgba(255,255,255,0.96);
          box-shadow: 0 8px 18px rgba(0,0,0,0.16);
        }
        .qchanga-marker-shell {
          position: relative;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 999px;
        }
        .qchanga-marker-user {
          width: 42px;
          height: 42px;
          background: radial-gradient(circle, rgba(37,99,255,0.24), rgba(91,61,245,0.08) 62%, rgba(91,61,245,0));
          filter: drop-shadow(0 12px 20px rgba(37,99,255,0.30));
        }
        .qchanga-marker-core {
          position: relative;
          z-index: 2;
          border-radius: 999px;
          border: 3px solid #FFFFFF;
        }
        .qchanga-marker-user .qchanga-marker-core {
          width: 19px;
          height: 19px;
          background: linear-gradient(135deg,#38BDF8,#5B3DF5 52%,#1D4ED8);
          box-shadow: 0 0 15px rgba(56,189,248,0.42), 0 9px 18px rgba(37,99,255,0.24);
        }
        .qchanga-marker-pulse {
          position: absolute;
          inset: 7px;
          z-index: 1;
          border-radius: 999px;
          animation: qchangaPulse 2.4s ease-out infinite;
        }
        .qchanga-marker-user .qchanga-marker-pulse {
          border: 1.5px solid rgba(56,189,248,0.38);
          box-shadow: 0 0 14px rgba(56,189,248,0.24);
        }
        @keyframes qchangaPulse {
          0% { transform: scale(0.78); opacity: 0.58; }
          72% { transform: scale(1.28); opacity: 0; }
          100% { transform: scale(1.28); opacity: 0; }
        }
        .qchanga-pin-shell {
          position: relative;
          width: 30px;
          height: 38px;
          filter: drop-shadow(0 9px 15px rgba(138,20,38,0.24));
        }
        .qchanga-pin-glow {
          position: absolute;
          left: 4px;
          top: 4px;
          width: 22px;
          height: 22px;
          border-radius: 999px;
          background: rgba(220,38,38,0.13);
          box-shadow: 0 0 16px rgba(220,38,38,0.20);
        }
        .qchanga-pin-head {
          position: absolute;
          left: 5px;
          top: 2px;
          width: 20px;
          height: 20px;
          border-radius: 12px 12px 12px 4px;
          transform: rotate(-45deg);
          background: linear-gradient(135deg,#EF4444,#B91C1C);
          border: 3px solid #FFFFFF;
          box-shadow: 0 8px 15px rgba(138,20,38,0.22);
        }
        .qchanga-pin-dot {
          position: absolute;
          left: 4px;
          top: 4px;
          width: 5px;
          height: 5px;
          border-radius: 999px;
          background: rgba(255,255,255,0.94);
          box-shadow: 0 0 10px rgba(255,255,255,0.8);
        }
        .qchanga-pin-tip {
          position: absolute;
          left: 12px;
          bottom: 0;
          width: 5px;
          height: 5px;
          border-radius: 999px;
          background: rgba(185,28,28,0.88);
          box-shadow: 0 0 8px rgba(185,28,28,0.26);
        }
        .qchanga-route-glow {
          filter: drop-shadow(0 0 8px rgba(91,61,245,0.25));
        }
      `,
    },
  });

export const JobRadarScreen = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { profile } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [workerLocation, setWorkerLocation] = useState<Coordinate>(FALLBACK_WORKER_LOCATION);
  const [usingApproximateLocation, setUsingApproximateLocation] = useState(true);

  const workRadiusKm =
    typeof profile?.workRadiusKm === "number" && profile.workRadiusKm > 0
      ? profile.workRadiusKm
      : DEFAULT_WORK_RADIUS_KM;

  useEffect(() => {
    setLoading(true);
    setError(null);

    const unsubscribe = jobService.subscribeOpenJobs(
      (openJobs) => {
        console.log("[QCHANGA:radar] jobs", openJobs.map((job) => ({
          id: job.id,
          title: job.title,
          locationText: job.locationText,
          latitude: job.latitude,
          longitude: job.longitude,
          locationConfirmed: job.locationConfirmed,
          hasCoordinates: isValidCoordinate(job.latitude, job.longitude),
        })));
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

  useEffect(() => {
    if (Platform.OS !== "web" || !("geolocation" in navigator)) {
      setWorkerLocation(FALLBACK_WORKER_LOCATION);
      setUsingApproximateLocation(true);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setWorkerLocation({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        });
        setUsingApproximateLocation(false);
      },
      () => {
        setWorkerLocation(FALLBACK_WORKER_LOCATION);
        setUsingApproximateLocation(true);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  }, []);

  const radarJobs = useMemo<RadarJob[]>(() => {
    return jobs
      .map((job) => {
        const hasLocation = isValidCoordinate(job.latitude, job.longitude);
        const distanceKm = hasLocation
          ? calculateDistanceKm(workerLocation, {
              latitude: job.latitude as number,
              longitude: job.longitude as number,
            })
          : null;

        return {
          job,
          distanceKm,
          isNear: distanceKm !== null && distanceKm <= workRadiusKm,
        };
      })
      .sort((left, right) => {
        if (left.isNear !== right.isNear) {
          return left.isNear ? -1 : 1;
        }

        if (left.distanceKm === null) {
          return 1;
        }

        if (right.distanceKm === null) {
          return -1;
        }

        return left.distanceKm - right.distanceKm;
      });
  }, [jobs, workRadiusKm, workerLocation]);

  const locatedRadarJobs = useMemo(
    () => radarJobs.filter((item) => isValidCoordinate(item.job.latitude, item.job.longitude)),
    [radarJobs],
  );

  const unlocatedRadarJobs = useMemo(
    () => radarJobs.filter((item) => !isValidCoordinate(item.job.latitude, item.job.longitude)),
    [radarJobs],
  );

  const orderedRadarJobs = useMemo(
    () => [...locatedRadarJobs, ...unlocatedRadarJobs],
    [locatedRadarJobs, unlocatedRadarJobs],
  );

  return (
    <>
    <MapChromeStyles />
    <Screen title="Radar de changas" subtitle="Changas disponibles cerca de tu zona" contentMaxWidth={860} compactMobile>
      <Card style={styles.mapCard}>
        <View style={styles.mapHeader}>
          <View>
            <Text style={styles.mapTitle}>Changas cerca</Text>
            <Text style={styles.mapSubtitle}>Santa Teresita</Text>
          </View>
          <Text style={styles.radiusPill}>Radio 10 km</Text>
        </View>
        <View style={styles.mapFrame}>
          <View pointerEvents="none" style={styles.mapGlow} />
          <MapContainer
            key={`${workerLocation.latitude}-${workerLocation.longitude}`}
            center={[workerLocation.latitude, workerLocation.longitude]}
            zoom={15}
            scrollWheelZoom
            className="qchanga-modern-map"
            style={{ width: "100%", height: "100%" }}
          >
            <TileLayer
              attribution={ESRI_TOPO_ATTRIBUTION}
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}"
              maxZoom={20}
            />
            <Marker
              position={[workerLocation.latitude, workerLocation.longitude]}
              icon={workerIcon}
            >
              <Popup>Tu ubicacion</Popup>
            </Marker>
            {locatedRadarJobs.map((item) => {
              const positions: [number, number][] = [
                [workerLocation.latitude, workerLocation.longitude],
                [item.job.latitude as number, item.job.longitude as number],
              ];

              return (
                <React.Fragment key={`route-${item.job.id}`}>
                  <Polyline
                    positions={positions}
                    pathOptions={{
                      color: "#5B3DF5",
                      opacity: 0.12,
                      weight: 6,
                      lineCap: "round",
                      lineJoin: "round",
                    }}
                  />
                  <Polyline
                    positions={positions}
                    pathOptions={{
                      color: "#6D4AFF",
                      opacity: 0.48,
                      weight: 2.5,
                      lineCap: "round",
                      lineJoin: "round",
                      dashArray: "10 8",
                      className: "qchanga-route-glow",
                    }}
                  />
                </React.Fragment>
              );
            })}
            {locatedRadarJobs.map((item) => (
                <Marker
                  key={item.job.id}
                  position={[item.job.latitude as number, item.job.longitude as number]}
                  icon={jobIcon}
                >
                  <Popup>
                    <View style={styles.popupContent}>
                      <Text style={styles.popupTitle}>{item.job.title}</Text>
                      <Text style={styles.popupText}>{getLocationLabel(item.job)}</Text>
                      <Text style={styles.popupText}>{getPriceLabel(item.job)}</Text>
                      <Button
                        title="Ver detalle"
                        compact
                        onPress={() => navigation.navigate("WorkerJobDetail", { jobId: item.job.id })}
                      />
                    </View>
                  </Popup>
                </Marker>
              ))}
          </MapContainer>
        </View>
        {usingApproximateLocation ? (
          <Text style={styles.notice}>
            Usando ubicación aproximada. Permití GPS para mayor precisión.
          </Text>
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
          Esta changa no tiene ubicacion confirmada. Hay {unlocatedRadarJobs.length} changa(s) sin marcador.
        </Text>
      ) : null}

      {orderedRadarJobs.map((item) => (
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
    </>
  );
};

const styles = StyleSheet.create({
  mapHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  mapTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  mapSubtitle: {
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
  mapFrame: {
    height: 360,
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "rgba(91,61,245,0.34)",
    backgroundColor: "#EAF6FF",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.34,
    shadowRadius: 44,
    shadowOffset: {
      width: 0,
      height: 18,
    },
  },
  mapGlow: {
    position: "absolute",
    top: 12,
    left: 12,
    right: 12,
    bottom: 12,
    borderRadius: 20,
    backgroundColor: "rgba(255,140,0,0.012)",
    boxShadow: "inset 0 0 42px rgba(91,61,245,0.045), inset 0 0 32px rgba(37,99,255,0.035)",
    zIndex: 450,
  },
  notice: {
    color: colors.mutedText,
    fontSize: 12,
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
    color: colors.mutedText,
  },
  error: {
    color: colors.danger,
  },
  popupContent: {
    gap: 4,
    minWidth: 180,
  },
  popupTitle: {
    color: colors.text,
    fontWeight: "800",
  },
  popupText: {
    color: colors.mutedText,
  },
  mapCard: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
    borderRadius: 22,
    borderColor: "rgba(91,61,245,0.28)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.28,
  },
  radarJobCard: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
});



