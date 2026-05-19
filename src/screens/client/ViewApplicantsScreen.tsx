import { useCallback, useMemo, useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Platform, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";

import { ProfileAvatar } from "@/components/common/ProfileAvatar";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Screen } from "@/components/ui/Screen";
import { getApplicationStatusLabel } from "@/constants/job";
import { useAuth } from "@/hooks/useAuth";
import { applicationService } from "@/services/applicationService";
import { jobService } from "@/services/jobService";
import { reviewService } from "@/services/reviewService";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { cinematicHero, glassSurface, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Job, JobApplication, Review, UserProfile } from "@/types/entities";
import { ClientStackScreenProps } from "@/types/navigation";
import { hasVerifiedIdentityPhoto } from "@/utils/profileAvatar";
import { getFulfillmentRateLabel, getWorkerStatsFromProfile } from "@/utils/workerStats";

type Props = ClientStackScreenProps<"ViewApplicants">;

type WorkerReviewSummary = {
  averageRating: number | null;
  reviewsCount: number;
  reviews: Review[];
};

const ACTIVE_STATUSES = ["pending"] as const;

const getReputationLabel = (averageRating: number | null, reviewsCount: number) => {
  if (averageRating === null || reviewsCount === 0) {
    return "Sin reseñas todavía";
  }

  return `${averageRating.toFixed(1)} / 5 (${reviewsCount} reseñas)`;
};

const getStarsLabel = (averageRating: number | null) => {
  if (averageRating === null) {
    return "?????";
  }

  const roundedRating = Math.round(averageRating);
  return `${"?".repeat(roundedRating)}${"?".repeat(Math.max(0, 5 - roundedRating))}`;
};

export const ViewApplicantsScreen = ({ route, navigation }: Props) => {
  const { profile } = useAuth();
  const [job, setJob] = useState<Job | null>(null);
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [workerProfiles, setWorkerProfiles] = useState<Record<string, UserProfile | null>>({});
  const [workerReviews, setWorkerReviews] = useState<Record<string, WorkerReviewSummary>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadApplications = useCallback(async () => {
    setLoading(true);

    try {
      setError(null);
      const [nextJob, nextApplications] = await Promise.all([
        jobService.getJob(route.params.jobId),
        applicationService.listByJob(route.params.jobId),
      ]);

      if (!nextJob || nextJob.clientId !== profile?.id) {
        setError("No tienes permisos para ver postulantes de esta changa.");
        setJob(null);
        setApplications([]);
        setWorkerProfiles({});
        setWorkerReviews({});
        return;
      }

      console.log("[QCHANGA:applicants] jobState", {
        jobId: nextJob.id,
        status: nextJob.status,
        selectedWorkerId: nextJob.selectedWorkerId,
        activeApplicantsCount: nextApplications.filter((application) =>
          ACTIVE_STATUSES.includes(application.status as (typeof ACTIVE_STATUSES)[number]),
        ).length,
        applications: nextApplications.map((application) => ({
          id: application.id,
          workerId: application.workerId,
          status: application.status,
        })),
      });

      const [profiles, reviewSummaries] = await Promise.all([
        Promise.all(
          nextApplications.map(async (application) => {
            const workerProfile = await userService.getPublicProfile(application.workerId);
            return [application.workerId, workerProfile] as const;
          }),
        ),
        Promise.all(
          nextApplications.map(async (application) => {
            const summary = await reviewService.getSummary(application.workerId);
            return [application.workerId, summary] as const;
          }),
        ),
      ]);

      setJob(nextJob);
      setApplications(nextApplications);
      setWorkerProfiles(Object.fromEntries(profiles));
      setWorkerReviews(Object.fromEntries(reviewSummaries));
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudieron cargar los postulantes.");
    } finally {
      setLoading(false);
    }
  }, [profile?.id, route.params.jobId]);

  useFocusEffect(
    useCallback(() => {
      void loadApplications();
      return undefined;
    }, [loadApplications]),
  );

  const activeApplications = useMemo(
    () => applications.filter((application) => ACTIVE_STATUSES.includes(application.status as "pending")),
    [applications],
  );
  const historyApplications = useMemo(
    () => applications.filter((application) => !ACTIVE_STATUSES.includes(application.status as "pending")),
    [applications],
  );

  const handleSelect = async (application: JobApplication) => {
    if (!profile?.id) {
      setError("No hay una sesión activa.");
      return;
    }

    if (!job || job.status === "assigned" || job.selectedWorkerId) {
      setError("Esta changa ya fue asignada o no permite seleccionar otro postulante.");
      return;
    }

    if (application.status !== "pending") {
      setError("Solo puedes seleccionar postulaciones pendientes.");
      return;
    }

    setProcessingId(application.id);
    setError(null);
    setSuccess(null);

    try {
      await applicationService.acceptApplication(route.params.jobId, application.id, profile.id);
      await loadApplications();
      setSuccess(`Postulante seleccionado: ${workerProfiles[application.workerId]?.fullName || "Changero"}`);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo seleccionar la postulacion.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleSkip = async (application: JobApplication) => {
    if (application.status !== "pending") {
      setError("Solo puedes omitir postulaciones pendientes.");
      return;
    }

    setProcessingId(application.id);
    setError(null);
    setSuccess(null);

    try {
      await applicationService.skipApplication(application.id);
      await loadApplications();
      setSuccess("Postulante omitido.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo omitir el postulante.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleRestore = async (application: JobApplication) => {
    if (application.status !== "skipped") {
      return;
    }

    setProcessingId(application.id);
    setError(null);
    setSuccess(null);

    try {
      await applicationService.restoreApplication(application.id);
      await loadApplications();
      setSuccess("Postulante restaurado.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo restaurar el postulante.");
    } finally {
      setProcessingId(null);
    }
  };

  const renderApplicationCard = (application: JobApplication, showActions: boolean) => {
    const workerProfile = workerProfiles[application.workerId];
    const reviewSummary = workerReviews[application.workerId];
    const profileRating = typeof workerProfile?.averageRating === "number" ? workerProfile.averageRating : null;
    const profileReviewsCount = workerProfile?.reviewsCount ?? workerProfile?.ratingsCount ?? 0;
    const averageRating = reviewSummary?.averageRating ?? profileRating;
    const reviewsCount = reviewSummary?.reviewsCount ?? profileReviewsCount;
    const jobBlocksSelection = Boolean(job?.selectedWorkerId) || job?.status === "assigned";
    const canSelect = !jobBlocksSelection && application.status === "pending";
    const workerName = workerProfile?.fullName || "Changero";
    const workerBio = workerProfile?.bio?.trim() || "Sin descripcion cargada";
    const verifiedPhoto = hasVerifiedIdentityPhoto(workerProfile);
    const workerStats = getWorkerStatsFromProfile(workerProfile);
    const publicRatingLabel =
      averageRating !== null && reviewsCount > 0 ? `${averageRating.toFixed(1)} / 5` : "Sin calificar";

    return (
      <Card key={application.id} style={styles.applicantCard}>
        <View style={styles.workerHeader}>
          <ProfileAvatar profile={workerProfile} name={workerName} size={Platform.OS === "web" ? 52 : 48} />
          <View style={styles.workerInfo}>
            <Text style={styles.workerLabel}>{workerName}</Text>
            {verifiedPhoto ? <Text style={styles.verifiedPhotoLabel}>Foto verificada por identidad</Text> : null}
            <View style={styles.reputationRow}>
              <View style={styles.starsRow}>
                {["1", "2", "3", "4", "5"].map((item, index) => {
                  const active = averageRating !== null && index < Math.round(averageRating);
                  return (
                    <MaterialCommunityIcons
                      key={item}
                      name={active ? "star" : "star-outline"}
                      size={18}
                      color={active ? colors.accent : "rgba(10,46,107,0.28)"}
                    />
                  );
                })}
              </View>
              <Text style={styles.meta}>{getReputationLabel(averageRating, reviewsCount).replace(" / 5", "")}</Text>
            </View>
          </View>
          <View style={styles.workerSignal}>
            <MaterialCommunityIcons name="account-check-outline" size={22} color={colors.primaryBlue} />
          </View>
        </View>

        <View style={styles.publicDetails}>
          <Text style={styles.detailLabel}>Experiencia</Text>
          <Text style={styles.message}>{workerBio}</Text>
        </View>

        <View style={styles.workerStatsGrid}>
          <WorkerStatCard label="Calificación" value={publicRatingLabel} />
          <WorkerStatCard label="Completadas" value={String(workerStats.completedJobsCount)} />
          <WorkerStatCard label="Cumplimiento" value={getFulfillmentRateLabel(workerStats.fulfillmentRate)} />
        </View>

        {reviewSummary?.reviews.length ? (
          <View style={styles.reviewsBlock}>
            <Text style={styles.reviewsTitle}>Ultimas 3 reseñas</Text>
            {reviewSummary.reviews.map((review) => (
              <View key={review.id} style={styles.reviewItem}>
                <Text style={styles.meta}>{review.rating} / 5</Text>
                <Text style={styles.message}>{review.comment || "Sin comentario"}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.meta}>Sin reseñas todavía</Text>
        )}

        <View style={styles.applicationMetaGrid}>
          <View style={styles.statusPill}>
            <Text style={styles.status}>Estado: {getApplicationStatusLabel(application.status)}</Text>
          </View>
        </View>
        {application.status === "withdrawn" ? <Text style={styles.meta}>Postulación retirada</Text> : null}
        <Text style={styles.meta}>El chat se habilita cuando selecciones a este postulante.</Text>
        {showActions ? (
          <View style={styles.actions}>
            <Button
              title={processingId === application.id ? "Seleccionando..." : "Seleccionar"}
              compact
              onPress={() => void handleSelect(application)}
              disabled={processingId !== null || !canSelect}
            />
            <Button
              title={processingId === application.id ? "Omitiendo..." : "Omitir"}
              variant="secondary"
              compact
              onPress={() => void handleSkip(application)}
              disabled={processingId !== null || !canSelect}
            />
          </View>
        ) : application.status === "skipped" ? (
          <View style={styles.actions}>
            <Button
              title={processingId === application.id ? "Restaurando..." : "Volver a considerar"}
              variant="secondary"
              compact
              onPress={() => void handleRestore(application)}
              disabled={processingId !== null}
            />
          </View>
        ) : null}
      </Card>
    );
  };

  const hasAnyApplications = applications.length > 0;

  return (
    <Screen
      title="Postulantes"
      subtitle="Revisá perfiles, reputación y señales clave antes de asignar tu changa."
      hideRolePill
      contentMaxWidth={820}
      compactMobile
      denseMobile
    >
      <View style={[styles.applicantsHero, glassSurface, webPremiumShadow]}>
        <View style={styles.heroIcon}>
          <MaterialCommunityIcons name="account-search-outline" size={30} color={colors.accent} />
        </View>
        <View style={styles.heroCopy}>
          <Text style={styles.heroEyebrow}>Selección inteligente</Text>
          <Text style={styles.heroTitle}>{activeApplications.length} postulantes activos</Text>
          <Text style={styles.heroText}>Compará perfiles y reseñas con una vista clara antes de elegir changero.</Text>
        </View>
      </View>

      {loading ? <Text style={styles.loading}>Cargando postulaciones...</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}
      {!loading && !hasAnyApplications ? (
        <EmptyState
          icon="account-clock-outline"
          title="Sin postulaciones"
          description="Todavía no hay changeros postulados para esta changa. Cuando aparezcan candidatos, vas a verlos ordenados acá."
        />
      ) : null}

      {activeApplications.length > 0 ? <Text style={styles.sectionTitle}>Postulantes activos</Text> : null}
      {activeApplications.map((application) => renderApplicationCard(application, true))}

      {historyApplications.length > 0 ? <Text style={styles.sectionTitle}>Postulaciones anteriores</Text> : null}
      {historyApplications.map((application) => renderApplicationCard(application, false))}

    </Screen>
  );
};

const WorkerStatCard = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.workerStatCard}>
    <Text style={styles.workerStatLabel}>{label}</Text>
    <Text style={styles.workerStatValue} numberOfLines={2}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  applicantsHero: {
    minHeight: Platform.OS === "web" ? 104 : 82,
    borderRadius: Platform.OS === "web" ? 22 : 18,
    padding: Platform.OS === "web" ? 16 : 12,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: "rgba(255,255,255,0.88)",
    ...cinematicHero,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.90)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.26,
    shadowRadius: 38,
    shadowOffset: {
      width: 0,
      height: 18,
    },
    elevation: 14,
  },
  heroIcon: {
    width: Platform.OS === "web" ? 50 : 42,
    height: Platform.OS === "web" ? 50 : 42,
    borderRadius: Platform.OS === "web" ? 18 : 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.orangeSoft,
    borderWidth: 1,
    borderColor: "rgba(255,140,0,0.20)",
  },
  heroCopy: {
    flex: 1,
    gap: 3,
  },
  heroEyebrow: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  heroTitle: {
    color: colors.primary,
    fontSize: Platform.OS === "web" ? 20 : 18,
    lineHeight: Platform.OS === "web" ? 25 : 22,
    fontWeight: "900",
  },
  heroText: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  applicantCard: {
    paddingHorizontal: Platform.OS === "web" ? 16 : 14,
    paddingVertical: Platform.OS === "web" ? 14 : 12,
    gap: Platform.OS === "web" ? 10 : 8,
    borderTopWidth: 4,
    borderTopColor: colors.primaryBlue,
  },
  workerHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  avatarCircle: {
    width: Platform.OS === "web" ? 52 : 48,
    height: Platform.OS === "web" ? 52 : 48,
    borderRadius: Platform.OS === "web" ? 18 : 16,
    backgroundColor: colors.blueSoft,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: "#0B1F44",
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 8,
  },
  avatarText: {
    color: colors.primaryBlue,
    fontSize: Platform.OS === "web" ? 18 : 17,
    fontWeight: "900",
    textAlign: "center",
  },
  workerInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  workerLabel: {
    color: colors.text,
    fontWeight: "900",
    fontSize: Platform.OS === "web" ? 18 : 17,
    lineHeight: Platform.OS === "web" ? 22 : 21,
  },
  verifiedPhotoLabel: {
    color: colors.primaryBlue,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
  },
  workerSignal: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.blueSoft,
    borderWidth: 1,
    borderColor: "rgba(10,46,107,0.10)",
  },
  reputationRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  publicDetails: {
    gap: 3,
    borderRadius: 14,
    padding: Platform.OS === "web" ? 10 : 9,
    backgroundColor: "rgba(234,242,255,0.68)",
    borderWidth: 1,
    borderColor: "rgba(10,46,107,0.08)",
  },
  workerStatsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  workerStatCard: {
    flex: 1,
    minWidth: Platform.OS === "web" ? 132 : 118,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 3,
    backgroundColor: "rgba(248,250,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(10,46,107,0.08)",
  },
  workerStatLabel: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 11,
    fontWeight: "800",
  },
  workerStatValue: {
    color: colors.primary,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "900",
  },
  detailLabel: {
    color: colors.mutedText,
    fontSize: 13,
    fontWeight: "600",
  },
  detailValue: {
    color: colors.text,
    fontWeight: "600",
  },
  status: {
    color: colors.primaryBlue,
    fontSize: 12,
    fontWeight: "900",
  },
  meta: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontWeight: "700",
  },
  message: {
    ...secondaryItalic,
    color: colors.text,
    fontWeight: "600",
    fontSize: 13,
    lineHeight: 18,
  },
  actions: {
    gap: 7,
  },
  reputationBlock: {
    gap: spacing.xs,
  },
  stars: {
    color: colors.accent,
    fontSize: 18,
    letterSpacing: 1,
  },
  starsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  reviewsBlock: {
    gap: 7,
    borderRadius: 14,
    padding: Platform.OS === "web" ? 10 : 9,
    backgroundColor: "rgba(255,243,224,0.62)",
    borderWidth: 1,
    borderColor: "rgba(255,140,0,0.12)",
  },
  reviewsTitle: {
    color: colors.text,
    fontWeight: "700",
  },
  reviewItem: {
    gap: spacing.xs,
  },
  applicationMetaGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.orangeSoft,
    borderWidth: 1,
    borderColor: "rgba(255,140,0,0.18)",
  },
  ratePill: {
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    backgroundColor: colors.blueSoft,
    borderWidth: 1,
    borderColor: "rgba(10,46,107,0.10)",
  },
  messageBox: {
    gap: spacing.xs,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: "900",
  },
  loading: {
    color: colors.primary,
    fontWeight: "800",
  },
  success: {
    color: colors.success,
    fontWeight: "800",
  },
  error: {
    color: colors.danger,
    fontWeight: "800",
  },
});





