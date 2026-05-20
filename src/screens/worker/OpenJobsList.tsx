import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PremiumDialog } from "@/components/ui/PremiumDialog";
import { appConfig } from "@/config/env";
import { getCategoryLabel } from "@/constants/categories";
import { useAuth } from "@/hooks/useAuth";
import { useCurrentLocation } from "@/hooks/useCurrentLocation";
import { applicationService } from "@/services/applicationService";
import { jobService } from "@/services/jobService";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Job, JobApplication, JobCategory, UserProfile } from "@/types/entities";
import { WorkerStackScreenProps } from "@/types/navigation";

const getShortDescription = (description: string) => {
  if (description.length <= 90) {
    return description;
  }

  return `${description.slice(0, 87).trim()}...`;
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

  return "A coordinar";
};

const getCreatedAtLabel = (createdAt?: string | null) => {
  if (!createdAt) {
    return "Sin fecha";
  }

  return new Date(createdAt).toLocaleDateString("es-AR");
};

const FILTER_CATEGORIES: Array<{ value: JobCategory | "Todas"; label: string }> = [
  { value: "Todas", label: "Todas" },
  { value: "limpieza", label: "Limpieza" },
  { value: "jardineria", label: "Jardinería" },
  { value: "pintura", label: "Pintura" },
  { value: "plomeria", label: "Plomería" },
  { value: "albanileria", label: "Albañilería" },
  { value: "mudanzas", label: "Mudanzas" },
  { value: "mandados", label: "Mandados" },
  { value: "otros", label: "Otros" },
];

const getReputationLabel = (profile?: UserProfile | null) => {
  const count = profile?.reviewsCount ?? profile?.ratingsCount ?? 0;

  if (!profile || count === 0 || typeof profile.averageRating !== "number") {
    return "Sin reseñas";
  }

  return `${profile.averageRating.toFixed(2)} / 5 (${count} reseñas)`;
};

const APPLY_INFO_MESSAGE =
  "Si el solicitante acepta tu postulacion, se habilitara un chat privado para coordinar la changa.\n\nEl solicitante podra iniciar y finalizar la changa desde la app para registrar el tiempo y calcular un valor estimado recomendado por Q´CHANGA.\n\nTambien podras finalizar la changa desde tu aplicacion cuando finalice o si decidis retirarte.";

type Coordinate = {
  latitude: number;
  longitude: number;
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

export const OpenJobsList = () => {
  const navigation = useNavigation<WorkerStackScreenProps<"WorkerHome">["navigation"]>();
  const { profile, refreshProfile } = useAuth();
  const { location, loading: locationLoading, error: locationError, usingFallback } = useCurrentLocation();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [clientProfiles, setClientProfiles] = useState<Record<string, UserProfile | null>>({});
  const [applicationsByJobId, setApplicationsByJobId] = useState<Record<string, JobApplication>>({});
  const [categoryFilter, setCategoryFilter] = useState<JobCategory | "Todas">("Todas");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successByJobId, setSuccessByJobId] = useState<Record<string, string>>({});
  const [submittingJobId, setSubmittingJobId] = useState<string | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<Job | null>(null);
  const [applyInfoTarget, setApplyInfoTarget] = useState<Job | null>(null);
  const [verificationDialogOpen, setVerificationDialogOpen] = useState(false);
  const canApplyToJobs =
    appConfig.devBypassVerification ||
    (profile?.verificationStatus === "approved" && profile.canWork && profile.isIdentityVerified);
  const verificationDialogMessage =
    "Para postularte a una changa necesitás completar tu perfil y enviar tu verificación. Te vamos a pedir DNI, fecha de nacimiento, fotos del DNI, una selfie y tu consentimiento de revisión.";

  const loadJobs = useCallback(async () => {
    setLoading(true);

    if (!profile?.id) {
      setJobs([]);
      setClientProfiles({});
      setApplicationsByJobId({});
      setLoading(false);
      return;
    }

    try {
      setError(null);
      const [nextJobs, applications] = await Promise.all([
        jobService.listOpenJobs(),
        applicationService.listByWorker(profile.id),
      ]);

      console.log("[QCHANGA:workerHome] application-status-check", {
        workerId: profile.id,
        applications: applications.map((application) => ({
          jobId: application.jobId,
          status: application.status,
        })),
      });

      const profiles = await Promise.all(
        nextJobs.map(async (job) => {
          const clientProfile = await userService.getPublicProfile(job.clientId);
          return [job.clientId, clientProfile] as const;
        }),
      );

      setJobs(nextJobs);
      setClientProfiles(Object.fromEntries(profiles));
      setApplicationsByJobId(Object.fromEntries(applications.map((application) => [application.jobId, application])));
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudieron cargar los changas.");
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const reloadedProfile = profile?.id ? await refreshProfile(profile.id).catch(() => null) : null;

        console.log("[QCHANGA:workerHome] profile refreshed on focus", {
          uid: profile?.id ?? null,
          verificationStatus: reloadedProfile?.verificationStatus ?? profile?.verificationStatus ?? null,
          kycStatus: reloadedProfile?.kycStatus ?? profile?.kycStatus ?? null,
          isIdentityVerified: reloadedProfile?.isIdentityVerified ?? profile?.isIdentityVerified ?? null,
          canWork: reloadedProfile?.canWork ?? profile?.canWork ?? null,
          canApplyToJobs:
            appConfig.devBypassVerification ||
            Boolean(
              (reloadedProfile ?? profile)?.verificationStatus === "approved" &&
                (reloadedProfile ?? profile)?.canWork &&
                (reloadedProfile ?? profile)?.isIdentityVerified,
            ),
        });

        await loadJobs();
      })();
      return undefined;
    }, [loadJobs, profile?.id]),
  );

  const requestApplyConfirmation = async (job: Job) => {
    if (!profile?.id) {
      setError("No hay una sesiÃ³n activa.");
      return;
    }

    const refreshedProfile = await refreshProfile(profile.id).catch((error) => {
      console.log("[QCHANGA:workerHome] apply profile refresh failed", {
        uid: profile.id,
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    });
    const effectiveProfile = refreshedProfile ?? profile;
    const canApplyNow =
      appConfig.devBypassVerification ||
      (effectiveProfile.verificationStatus === "approved" &&
        effectiveProfile.canWork &&
        effectiveProfile.isIdentityVerified);

    console.log("[QCHANGA:workerHome] apply validation after profile refresh", {
      uid: profile.id,
      verificationStatus: effectiveProfile.verificationStatus ?? null,
      kycStatus: effectiveProfile.kycStatus ?? null,
      isIdentityVerified: effectiveProfile.isIdentityVerified,
      canWork: effectiveProfile.canWork,
      canApplyNow,
    });

    if (!canApplyNow) {
      console.log("[QCHANGA:workerHome] apply blocked: profile not approved", {
        uid: profile.id,
        verificationStatus: effectiveProfile.verificationStatus ?? null,
        kycStatus: effectiveProfile.kycStatus ?? null,
        isIdentityVerified: effectiveProfile.isIdentityVerified,
        canWork: effectiveProfile.canWork,
        required: {
          verificationStatus: "approved",
          isIdentityVerified: true,
          canWork: true,
        },
      });
      setVerificationDialogOpen(true);
      return;
    }

    const currentApplication = applicationsByJobId[job.id];

    if (currentApplication && ["pending", "accepted"].includes(currentApplication.status)) {
      return;
    }

    setApplyInfoTarget(job);
  };

  const executeApply = async (job: Job) => {
    if (!profile?.id) {
      setError("No hay una sesión activa.");
      return;
    }

    const refreshedProfile = await refreshProfile(profile.id).catch((error) => {
      console.log("[QCHANGA:workerHome] execute apply profile refresh failed", {
        uid: profile.id,
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    });
    const effectiveProfile = refreshedProfile ?? profile;
    const canApplyNow =
      appConfig.devBypassVerification ||
      (effectiveProfile.verificationStatus === "approved" &&
        effectiveProfile.canWork &&
        effectiveProfile.isIdentityVerified);

    console.log("[QCHANGA:workerHome] execute apply validation after profile refresh", {
      uid: profile.id,
      verificationStatus: effectiveProfile.verificationStatus ?? null,
      kycStatus: effectiveProfile.kycStatus ?? null,
      isIdentityVerified: effectiveProfile.isIdentityVerified,
      canWork: effectiveProfile.canWork,
      canApplyNow,
    });

    if (!canApplyNow) {
      console.log("[QCHANGA:workerHome] execute apply blocked: profile not approved", {
        uid: profile.id,
        verificationStatus: effectiveProfile.verificationStatus ?? null,
        kycStatus: effectiveProfile.kycStatus ?? null,
        isIdentityVerified: effectiveProfile.isIdentityVerified,
        canWork: effectiveProfile.canWork,
      });
      setVerificationDialogOpen(true);
      return;
    }

    const currentApplication = applicationsByJobId[job.id];

    if (currentApplication && ["pending", "accepted"].includes(currentApplication.status)) {
      return;
    }

    setError(null);
    setSuccessByJobId((current) => ({ ...current, [job.id]: "" }));
    setSubmittingJobId(job.id);

    try {
      await applicationService.applyToJob({
        jobId: job.id,
        workerId: effectiveProfile.id,
      });

      setApplicationsByJobId((current) => ({
        ...current,
        [job.id]: {
          id: applicationService.getApplicationId(job.id, effectiveProfile.id),
          jobId: job.id,
          workerId: effectiveProfile.id,
          message: "",
          proposedRate: null,
          status: "pending",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      }));
      setSuccessByJobId((current) => ({
        ...current,
        [job.id]: "Postulacion enviada.",
      }));
      setJobs((current) =>
        current.map((item) =>
          item.id === job.id
            ? { ...item, applicantsCount: item.applicantsCount + 1 }
            : item,
        ),
      );
    } catch (nextError) {
      const message = nextError instanceof Error ? nextError.message : "No se pudo enviar la postulacion.";

      if (message.includes("Ya existe")) {
        setApplicationsByJobId((current) => ({
          ...current,
          [job.id]: {
            id: applicationService.getApplicationId(job.id, effectiveProfile.id),
            jobId: job.id,
            workerId: effectiveProfile.id,
            message: "",
            proposedRate: null,
            status: "pending",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        }));
        setSuccessByJobId((current) => ({
          ...current,
          [job.id]: "Postulación pendiente.",
        }));
        return;
      }

      setError(message);
    } finally {
      setSubmittingJobId(null);
    }
  };

  const executeWithdraw = async (job: Job) => {
    if (!profile?.id) {
      setError("No hay una sesión activa.");
      return;
    }

    const currentApplication = applicationsByJobId[job.id];

    if (currentApplication?.status !== "pending") {
      return;
    }

    setError(null);
    setSuccessByJobId((current) => ({ ...current, [job.id]: "" }));
    setSubmittingJobId(job.id);

    try {
      await applicationService.withdrawApplication(job.id, profile.id);
      setApplicationsByJobId((current) => ({
        ...current,
        [job.id]: {
          ...currentApplication,
          status: "withdrawn",
          withdrawnAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      }));
      setSuccessByJobId((current) => ({
        ...current,
        [job.id]: "Postulacion retirada.",
      }));
      setJobs((current) =>
        current.map((item) =>
          item.id === job.id ? { ...item, applicantsCount: Math.max(0, item.applicantsCount - 1) } : item,
        ),
      );
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo retirar la postulacion.");
    } finally {
      setSubmittingJobId(null);
    }
  };

  const handleWithdraw = async (job: Job) => {
    setWithdrawTarget(job);
  };

  const filteredJobs = jobs
    .map((job) => {
      const coordinate = getJobCoordinate(job);
      const distanceKm = coordinate ? calculateDistanceKm(location, coordinate) : null;

      return {
        job,
        distanceKm,
      };
    })
    .filter(({ job }) => {
      const matchesCategory = categoryFilter === "Todas" || job.category === categoryFilter;
      return matchesCategory;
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

  if (loading) {
    return <Text>Cargando changas...</Text>;
  }

  return (
    <>
      <Card style={styles.filterCard}>
        <View style={styles.filterBlock}>
          <Text style={styles.filterTitle}>Categoría</Text>
          <Text style={styles.filterLabel}>
            {locationLoading
              ? "Obteniendo tu ubicación..."
              : usingFallback
                ? "Orden usando ubicación de referencia."
                : "Ordenadas por cercanía a tu ubicación actual."}
          </Text>
          {locationError ? <Text style={styles.locationError}>{locationError}</Text> : null}
          <Button
            title="Ver en mapa"
            variant="secondary"
            compact
            onPress={() => navigation.navigate("JobRadar")}
          />
          <View style={styles.chips}>
            {FILTER_CATEGORIES.map((category) => (
              <Pressable
                key={category.value}
                onPress={() => setCategoryFilter(category.value)}
                style={[styles.chip, categoryFilter === category.value && styles.chipActive]}
              >
                <Text style={[styles.chipText, categoryFilter === category.value && styles.chipTextActive]}>
                  {category.label}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      </Card>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {jobs.length === 0 ? (
        <EmptyState
          title="Sin changas abiertas"
          description="Cuando haya publicaciones activas, apareceran aqui."
        />
      ) : null}
      {jobs.length > 0 && filteredJobs.length === 0 ? (
        <EmptyState
          title="Sin resultados"
          description="No hay changas que coincidan con la busqueda o los filtros."
        />
      ) : null}
      {filteredJobs.map(({ job, distanceKm }) => {
        const application = applicationsByJobId[job.id];
        const isPendingApplication = application?.status === "pending";
        const isAcceptedApplication = application?.status === "accepted";
        const clientProfile = clientProfiles[job.clientId];
        const buttonTitle = isPendingApplication
          ? submittingJobId === job.id
            ? "Retirando..."
            : "Retirar postulación"
          : isAcceptedApplication
            ? "Changa asignada"
            : submittingJobId === job.id
              ? "Enviando..."
              : "Postularme";
        const buttonVariant = isPendingApplication
          ? "dangerSoft"
          : isAcceptedApplication
            ? "disabled"
            : "primary";

        return (
          <Card key={job.id} style={styles.jobCard}>
            <View style={styles.row}>
              <Text style={styles.title}>{job.title}</Text>
              <Text style={styles.price}>{getPriceLabel(job)}</Text>
            </View>
            <Text style={styles.description}>{getShortDescription(job.description)}</Text>
            <Text style={styles.meta}>{job.categoryLabel ?? getCategoryLabel(job.category)}</Text>
            <Text style={styles.meta}>
              Ubicacion: {job.city || job.address}
              {distanceKm !== null ? ` - A ${distanceKm.toFixed(1)} km` : ""}
            </Text>
            {job.hourlyRate !== null && job.estimatedHours !== null ? (
              <Text style={styles.meta}>
                ${job.hourlyRate}/h x {job.estimatedHours} h
              </Text>
            ) : null}
            <Text style={styles.meta}>
              Solicitante: {clientProfile?.fullName || job.clientId}
            </Text>
            <Text style={styles.meta}>Reputación del solicitante: {getReputationLabel(clientProfile)}</Text>
            <Text style={styles.meta}>Creado: {getCreatedAtLabel(job.createdAt)}</Text>
            <Button
              title={buttonTitle}
              variant={buttonVariant}
              compact
              onPress={() => {
                if (isPendingApplication) {
                  handleWithdraw(job);
                  return;
                }

                void requestApplyConfirmation(job);
              }}
              disabled={
                submittingJobId === job.id ||
                isAcceptedApplication
              }
            />
            {successByJobId[job.id] ? (
              <Text style={styles.success}>{successByJobId[job.id]}</Text>
            ) : null}
          </Card>
        );
      })}
      <PremiumDialog
        visible={withdrawTarget !== null}
        title="¿Retirar postulación?"
        message="Tu solicitud dejará de aparecer para el solicitante, pero podrás volver a postularte más adelante."
        cancelLabel="Cancelar"
        confirmLabel="Retirar postulación"
        destructive
        onClose={() => setWithdrawTarget(null)}
        onConfirm={() => {
          if (withdrawTarget) {
            void executeWithdraw(withdrawTarget);
          }
        }}
      />
      <PremiumDialog
        visible={applyInfoTarget !== null}
        title="Antes de continuar"
        message={APPLY_INFO_MESSAGE}
        confirmLabel="Entendido"
        cancelLabel="Cancelar"
        visualVariant="green"
        onClose={() => setApplyInfoTarget(null)}
        onConfirm={() => {
          if (applyInfoTarget) {
            void executeApply(applyInfoTarget);
          }
        }}
      />
      <PremiumDialog
        visible={verificationDialogOpen}
        title="Perfil no verificado"
        message={verificationDialogMessage}
        confirmLabel="Completar perfil"
        cancelLabel="Cancelar"
        visualVariant="green"
        onClose={() => setVerificationDialogOpen(false)}
        onConfirm={() => navigation.navigate("WorkerVerification")}
      />
    </>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontWeight: "900",
    fontSize: 16,
    lineHeight: 21,
  },
  price: {
    color: "#FF8C00",
    fontWeight: "900",
  },
  filterTitle: {
    color: "#FFFFFF",
    fontWeight: "900",
    fontSize: 16,
  },
  filterBlock: {
    gap: spacing.xs,
  },
  filterCard: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  filterLabel: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 13,
    fontWeight: "600",
  },
  input: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderColor: "rgba(18,59,122,0.12)",
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text,
  },
  priceInput: {
    flex: 1,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  chip: {
    minWidth: 66,
    borderWidth: 1,
    borderColor: "rgba(77,124,255,0.22)",
    backgroundColor: "rgba(255,255,255,0.84)",
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 999,
    alignItems: "center",
  },
  chipActive: {
    backgroundColor: "rgba(30,94,255,0.42)",
    borderColor: "rgba(77,124,255,0.66)",
  },
  chipText: {
    color: colors.text,
    fontWeight: "600",
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
    flexShrink: 1,
    flexWrap: "wrap",
  },
  chipTextActive: {
    color: "#FFFFFF",
  },
  description: {
    ...secondaryItalic,
    color: colors.text,
    fontSize: 13,
    lineHeight: 18,
  },
  meta: {
    ...secondaryItalic,
    color: "#64748B",
    fontWeight: "700",
  },
  success: {
    color: colors.success,
    fontWeight: "600",
  },
  error: {
    color: colors.danger,
    marginBottom: spacing.sm,
  },
  locationError: {
    ...secondaryItalic,
    color: colors.primary,
    fontSize: 12,
    fontWeight: "700",
  },
  jobCard: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 7,
    borderTopWidth: 4,
    borderTopColor: colors.accent,
  },
});
