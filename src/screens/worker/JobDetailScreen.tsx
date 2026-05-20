import { useCallback, useEffect, useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui/Card";
import { JobImages } from "@/components/common/JobImages";
import { JobWorkTimer } from "@/components/common/JobWorkTimer";
import { Screen } from "@/components/ui/Screen";
import { Button } from "@/components/ui/Button";
import { PremiumDialog } from "@/components/ui/PremiumDialog";
import { appConfig } from "@/config/env";
import { getCategoryLabel } from "@/constants/categories";
import {
  getApplicationStatusLabel,
  getJobPaidAtLabel,
  getJobPaymentStatusLabel,
  getPaymentMethodLabel,
  isCompletedWithoutPayment,
  isJobPaymentDue,
} from "@/constants/job";
import { useAuth } from "@/hooks/useAuth";
import { applicationService } from "@/services/applicationService";
import { jobService } from "@/services/jobService";
import { ratingService } from "@/services/ratingService";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { cinematicHero, glassSurface, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Job, JobApplication, Review, UserProfile } from "@/types/entities";
import { WorkerStackScreenProps } from "@/types/navigation";

type Props = WorkerStackScreenProps<"WorkerJobDetail">;

const getReputationLabel = (profile?: UserProfile | null) => {
  const count = profile?.reviewsCount ?? profile?.ratingsCount ?? 0;

  if (!profile || count === 0 || typeof profile.averageRating !== "number") {
    return "Sin reseñas";
  }

  return `${profile.averageRating.toFixed(2)} / 5 (${count} reseñas)`;
};

const getWorkerIdFromJob = (job: Job) => {
  const jobData = job as Job & {
    workerId?: string | null;
    assignedWorkerId?: string | null;
    acceptedWorkerId?: string | null;
    activeWorkerId?: string | null;
    worker?: { id?: string | null } | null;
  };

  return (
    job.selectedWorkerId ||
    jobData.workerId ||
    jobData.assignedWorkerId ||
    jobData.acceptedWorkerId ||
    jobData.activeWorkerId ||
    jobData.worker?.id ||
    null
  );
};

const canRateCompletedJob = (job: Job) =>
  job.status === "completed" ||
  Boolean(job.completedAt) ||
  (job.paymentStatus === "paid" && isJobPaymentDue(job));

const REAPPLY_APPLICATION_STATUSES = ["withdrawn", "rejected", "cancelled", "completed", "skipped"];
const CHAT_APPLICATION_STATUSES = ["accepted", "assigned", "in_progress", "completed", "cancelled"];
const APPLY_INFO_MESSAGE =
  "Si el solicitante acepta tu postulacion, se habilitara un chat privado para coordinar la changa.\n\nEl solicitante podra iniciar y finalizar la changa desde la app para registrar el tiempo y calcular un valor estimado recomendado por Q´CHANGA.\n\nTambien podras finalizar la changa desde tu aplicacion cuando finalice o si decidis retirarte.";

export const WorkerJobDetailScreen = ({ route, navigation }: Props) => {
  const { profile, refreshProfile } = useAuth();
  const [job, setJob] = useState<Job | null>(null);
  const [application, setApplication] = useState<JobApplication | null>(null);
  const [clientProfile, setClientProfile] = useState<UserProfile | null>(null);
  const [existingClientRating, setExistingClientRating] = useState<Review | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [withdrawDialogOpen, setWithdrawDialogOpen] = useState(false);
  const [dismissAssignedDialogOpen, setDismissAssignedDialogOpen] = useState(false);
  const [verificationDialogOpen, setVerificationDialogOpen] = useState(false);
  const [applyInfoDialogOpen, setApplyInfoDialogOpen] = useState(false);
  const canApplyToJobs =
    appConfig.devBypassVerification ||
    (profile?.verificationStatus === "approved" && profile.canWork && profile.isIdentityVerified);
  const verificationDialogMessage =
    "Para postularte a una changa necesitás completar tu perfil y enviar tu verificación. Te vamos a pedir DNI, fecha de nacimiento, fotos del DNI, una selfie y tu consentimiento de revisión.";
  const isAssignedToCurrentWorker = Boolean(job && profile?.id && getWorkerIdFromJob(job) === profile.id);
  const hasChatApplicationAccess = Boolean(
    application &&
      profile?.id &&
      application.workerId === profile.id &&
      CHAT_APPLICATION_STATUSES.includes(application.status),
  );
  const canDismissAssignedJob = Boolean(
    job && isAssignedToCurrentWorker && job.status === "assigned" && !job.startedAt,
  );

  useEffect(() => {
    void loadJob();
  }, [profile?.id, route.params.jobId]);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const reloadedProfile = profile?.id ? await refreshProfile(profile.id).catch(() => null) : null;

        console.log("[QCHANGA:workerJobDetail] profile refreshed on focus", {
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
      })();

      return undefined;
    }, [profile?.id]),
  );

  const loadJob = async () => {
    setLoading(true);

    try {
      setSubmitError(null);
      const [nextJob, nextApplication] = await Promise.all([
        jobService.getJob(route.params.jobId),
        profile?.id
          ? applicationService.getByJobAndWorker(route.params.jobId, profile.id)
          : Promise.resolve(null),
      ]);

      const workerId = nextJob ? getWorkerIdFromJob(nextJob) : null;
      const isApplicationParticipant =
        Boolean(nextApplication && profile?.id && nextApplication.workerId === profile.id);
      const canReadJob =
        nextJob &&
        (nextJob.status === "open" || workerId === profile?.id || isApplicationParticipant);

      if (!canReadJob) {
        setSubmitError("No tienes permisos para ver esta changa.");
        setJob(null);
        setApplication(null);
        setClientProfile(null);
        setExistingClientRating(null);
        return;
      }

      const nextClientProfile = await userService.getPublicProfile(nextJob.clientId);
      setJob(nextJob);
      setApplication(nextApplication);
      setClientProfile(nextClientProfile);
      if (profile?.id && canRateCompletedJob(nextJob)) {
        const rating = await ratingService.getByJobAndReviewer(
          nextJob.id,
          profile.id,
          nextJob.clientId,
        );
        setExistingClientRating(rating);
      } else {
        setExistingClientRating(null);
      }

    } catch (nextError) {
      setSubmitError(nextError instanceof Error ? nextError.message : "No se pudo cargar la changa.");
    } finally {
      setLoading(false);
    }
  };

  const requestApplyConfirmation = async () => {
    if (!profile?.id) {
      setSubmitError("No hay una sesiÃ³n activa.");
      return;
    }

    if (profile.blocked) {
      setSubmitError("Tu cuenta esta bloqueada y no puede postularse.");
      return;
    }

    const refreshedProfile = await refreshProfile(profile.id).catch((error) => {
      console.log("[QCHANGA:workerJobDetail] apply profile refresh failed", {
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

    console.log("[QCHANGA:workerJobDetail] apply validation after profile refresh", {
      uid: profile.id,
      verificationStatus: effectiveProfile.verificationStatus ?? null,
      kycStatus: effectiveProfile.kycStatus ?? null,
      isIdentityVerified: effectiveProfile.isIdentityVerified,
      canWork: effectiveProfile.canWork,
      canApplyNow,
    });

    if (!canApplyNow) {
      console.log("[QCHANGA:workerJobDetail] apply blocked: profile not approved", {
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

    if (!job || job.status !== "open") {
      setSubmitError("La changa ya no esta disponible para postularse.");
      return;
    }

    setApplyInfoDialogOpen(true);
  };

  const onSubmit = async () => {
    if (!profile?.id) {
      setSubmitError("No hay una sesión activa.");
      return;
    }

    if (profile.blocked) {
      setSubmitError("Tu cuenta esta bloqueada y no puede postularse.");
      return;
    }

    const refreshedProfile = await refreshProfile(profile.id).catch((error) => {
      console.log("[QCHANGA:workerJobDetail] submit profile refresh failed", {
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

    console.log("[QCHANGA:workerJobDetail] submit validation after profile refresh", {
      uid: profile.id,
      verificationStatus: effectiveProfile.verificationStatus ?? null,
      kycStatus: effectiveProfile.kycStatus ?? null,
      isIdentityVerified: effectiveProfile.isIdentityVerified,
      canWork: effectiveProfile.canWork,
      canApplyNow,
    });

    if (!canApplyNow) {
      console.log("[QCHANGA:workerJobDetail] submit blocked: profile not approved", {
        uid: profile.id,
        verificationStatus: effectiveProfile.verificationStatus ?? null,
        kycStatus: effectiveProfile.kycStatus ?? null,
        isIdentityVerified: effectiveProfile.isIdentityVerified,
        canWork: effectiveProfile.canWork,
      });
      setVerificationDialogOpen(true);
      return;
    }

    if (!job || job.status !== "open") {
      setSubmitError("La changa ya no esta disponible para postularse.");
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);

    try {
      await applicationService.applyToJob({
        jobId: job.id,
        workerId: effectiveProfile.id,
      });

      const nextApplication = await applicationService.getByJobAndWorker(job.id, effectiveProfile.id);
      setApplication(nextApplication);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo enviar la postulacion.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const onWithdraw = async () => {
    if (!profile?.id || !job || application?.status !== "pending") {
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);

    try {
      await applicationService.withdrawApplication(job.id, profile.id);
      const nextApplication = await applicationService.getByJobAndWorker(job.id, profile.id);
      setApplication(nextApplication);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo retirar la postulacion.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const onDismissAssignedJob = async () => {
    if (!job || !canDismissAssignedJob) {
      return;
    }

    setSubmitError(null);
    setIsSubmitting(true);

    try {
      await jobService.withdrawFromAssignedJob(job.id);
      setDismissAssignedDialogOpen(false);
      await loadJob();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo desestimar la changa.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
    <Screen
      title="Detalle de la changa"
      subtitle="Visualiza requisitos y envia tu postulacion."
      contentMaxWidth={760}
      compactMobile
      denseMobile
    >
      {loading ? <Text>Cargando detalle...</Text> : null}
      {submitError ? <Text style={styles.error}>{submitError}</Text> : null}
      {job ? (
        <>
          <View style={[styles.detailHero, glassSurface, webPremiumShadow]}>
            <View style={styles.heroIcon}>
              <MaterialCommunityIcons name="radar" size={30} color={colors.accent} />
            </View>
            <View style={styles.heroCopy}>
              <Text style={styles.heroEyebrow}>Oportunidad disponible</Text>
              <Text style={styles.heroTitle}>{job.title}</Text>
              <Text style={styles.heroText}>{job.categoryLabel ?? getCategoryLabel(job.category)}</Text>
            </View>
          </View>

          <Card style={[styles.compactCard, styles.detailCard]}>
            <Text style={styles.title}>{job.title}</Text>
            <Text style={styles.category}>{job.categoryLabel ?? getCategoryLabel(job.category)}</Text>
            <JobImages images={job.images} />
            <Text style={styles.description}>{job.description}</Text>
            <DetailRow label="Direccion" value={job.address} />
            <DetailRow label="Ciudad" value={job.city} />
            <DetailRow
              label="Horas estimadas"
              value={job.estimatedHours !== null ? String(job.estimatedHours) : "Sin definir"}
            />
            <DetailRow
              label="Tarifa por hora"
              value={job.hourlyRate !== null ? `$${job.hourlyRate}` : "Sin definir"}
            />
            <DetailRow
              label="Total estimado"
              value={job.estimatedTotal !== null ? `$${job.estimatedTotal}` : "Sin definir"}
            />
            <DetailRow
              label="Precio fijo"
              value={job.fixedPrice !== null ? `$${job.fixedPrice}` : "Sin definir"}
            />
            <DetailRow label="Forma de pago" value={getPaymentMethodLabel(job.paymentMethod)} />
            <DetailRow label="Estado de pago" value={getJobPaymentStatusLabel(job)} />
            <DetailRow label="Pagado" value={getJobPaidAtLabel(job)} />
            <DetailRow label="Fecha programada" value={job.scheduledDate} />
            <JobWorkTimer job={job} />
            <DetailRow label="Solicitante" value={clientProfile?.fullName || job.clientId} />
            <DetailRow label="Reputación del solicitante" value={getReputationLabel(clientProfile)} />
            {job.status === "completed" ? (
              <Text style={styles.success}>La changa fue finalizada correctamente.</Text>
            ) : null}
          </Card>

          {job.status === "completed" ? (
            <Card style={[styles.compactCard, styles.summaryCard]}>
              <Text style={styles.summaryTitle}>Changa finalizada</Text>
              <DetailRow
                label="Duración"
                value={
                  job.workedMinutes !== null
                    ? `${job.workedMinutes} minutos`
                    : "Sin registrar"
                }
              />
              <DetailRow label="Total a cobrar" value={`$${job.finalTotal ?? 0}`} />
              <DetailRow label="Estado de pago" value={getJobPaymentStatusLabel(job)} />
              {isCompletedWithoutPayment(job) ? (
                <>
                  <Text style={styles.metaStrong}>Changa finalizada sin pago</Text>
                  <Text style={styles.meta}>La changa duró menos de 30 minutos, por eso no corresponde pago.</Text>
                </>
              ) : null}
            </Card>
          ) : null}

          {application && !REAPPLY_APPLICATION_STATUSES.includes(application.status) ? (
            <Card style={styles.compactCard}>
              <Text style={styles.sectionTitle}>Tu postulacion</Text>
              <DetailRow label="Estado" value={getApplicationStatusLabel(application.status)} />
              <Text style={styles.meta}>La comunicación se habilita cuando el solicitante acepta tu postulación.</Text>
              {application.status === "pending" ? (
                <>
                  <View style={styles.pendingNotice}>
                    <Text style={styles.pendingTitle}>Postulación pendiente</Text>
                    <Text style={styles.pendingText}>
                      El solicitante todavía no aceptó tu postulación. Podés retirarla sin perder el historial.
                    </Text>
                  </View>
                  <Pressable
                    disabled={isSubmitting}
                    onPress={() => setWithdrawDialogOpen(true)}
                    style={({ pressed }) => [
                      styles.withdrawButton,
                      pressed && styles.withdrawButtonPressed,
                      isSubmitting && styles.withdrawButtonDisabled,
                    ]}
                  >
                    <Text style={styles.withdrawButtonText}>
                      {isSubmitting ? "Retirando..." : "Retirar postulación"}
                    </Text>
                  </Pressable>
                </>
              ) : null}
            </Card>
          ) : job.status === "open" ? (
            <Card style={styles.compactCard}>
              <Text style={styles.sectionTitle}>Postularme</Text>
              {application?.status === "withdrawn" ? (
                <DetailRow label="Estado anterior" value={getApplicationStatusLabel(application.status)} />
              ) : null}
              <Text style={styles.meta}>Enviá tu postulación. Si el solicitante te acepta, se habilita el chat para coordinar.</Text>
              <Button
                title={isSubmitting ? "Enviando..." : "Enviar postulacion"}
                onPress={() => void requestApplyConfirmation()}
                disabled={isSubmitting}
              />
            </Card>
          ) : null}

          {canDismissAssignedJob ? (
            <Card style={styles.dismissCard}>
              <View style={styles.dismissNotice}>
                <Text style={styles.dismissTitle}>Desestimar changa</Text>
                <Text style={styles.dismissText}>
                  Liberate de esta changa y volve a postularte.
                </Text>
              </View>
              <Pressable
                disabled={isSubmitting}
                onPress={() => setDismissAssignedDialogOpen(true)}
                style={({ pressed }) => [
                  styles.withdrawButton,
                  pressed && styles.withdrawButtonPressed,
                  isSubmitting && styles.withdrawButtonDisabled,
                ]}
              >
                <Text style={styles.withdrawButtonText}>
                  {isSubmitting ? "Desestimando..." : "Desestimar changa"}
                </Text>
              </Pressable>
            </Card>
          ) : null}

          {(getWorkerIdFromJob(job) === profile?.id || hasChatApplicationAccess) ? (
            <Button
              title="Abrir chat"
              onPress={() => navigation.navigate("JobChat", { jobId: job.id })}
            />
          ) : null}

          {getWorkerIdFromJob(job) === profile?.id && canRateCompletedJob(job) && existingClientRating ? (
            <Text style={styles.meta}>Ya calificaste esta changa</Text>
          ) : null}

          {getWorkerIdFromJob(job) === profile?.id && canRateCompletedJob(job) && !existingClientRating ? (
            <Button
              title="Calificar solicitante"
              onPress={() => navigation.navigate("RateClient", {
                jobId: job.id,
                clientId: job.clientId,
              })}
            />
          ) : null}
        </>
      ) : null}
    </Screen>
    <PremiumDialog
      visible={applyInfoDialogOpen}
      title="Antes de continuar"
      message={APPLY_INFO_MESSAGE}
      confirmLabel="Entendido"
      cancelLabel="Cancelar"
      visualVariant="green"
      onClose={() => setApplyInfoDialogOpen(false)}
      onConfirm={() => void onSubmit()}
    />
    <PremiumDialog
      visible={withdrawDialogOpen}
      title="¿Retirar postulación?"
      message="Tu solicitud dejará de aparecer para el solicitante, pero podrás volver a postularte más adelante."
      cancelLabel="Cancelar"
      confirmLabel="Retirar postulación"
      destructive
      onClose={() => setWithdrawDialogOpen(false)}
      onConfirm={() => void onWithdraw()}
    />
    <PremiumDialog
      visible={dismissAssignedDialogOpen}
      title="¿Desestimar changa?"
      message="Vas a liberarte de esta changa y podrás postularte a otras oportunidades. El solicitante será notificado."
      cancelLabel="Cancelar"
      confirmLabel="Desestimar changa"
      destructive
      onClose={() => setDismissAssignedDialogOpen(false)}
      onConfirm={() => void onDismissAssignedJob()}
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

const DetailRow = ({ label, value }: { label: string; value: string }) => {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  detailHero: {
    minHeight: Platform.OS === "web" ? 112 : 82,
    borderRadius: Platform.OS === "web" ? 26 : 18,
    padding: Platform.OS === "web" ? spacing.lg : 12,
    flexDirection: "row",
    alignItems: "center",
    gap: Platform.OS === "web" ? spacing.md : spacing.sm,
    backgroundColor: "rgba(255,255,255,0.88)",
    ...cinematicHero,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.90)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.26,
    shadowRadius: 38,
    shadowOffset: {
      width: 0,
      height: 22,
    },
    elevation: 14,
  },
  heroIcon: {
    width: Platform.OS === "web" ? 54 : 42,
    height: Platform.OS === "web" ? 54 : 42,
    borderRadius: Platform.OS === "web" ? 18 : 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,140,0,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,167,38,0.26)",
  },
  heroCopy: {
    flex: 1,
    gap: 4,
  },
  heroEyebrow: {
    color: "#FF8C00",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  heroTitle: {
    color: colors.primary,
    fontSize: Platform.OS === "web" ? 22 : 19,
    lineHeight: Platform.OS === "web" ? 27 : 23,
    fontWeight: "900",
  },
  heroText: {
    ...secondaryItalic,
    color: "rgba(7,26,70,0.62)",
    fontSize: Platform.OS === "web" ? 14 : 13,
    fontWeight: "700",
  },
  compactCard: {
    paddingVertical: Platform.OS === "web" ? spacing.md : 10,
    paddingHorizontal: Platform.OS === "web" ? spacing.md : 12,
    gap: Platform.OS === "web" ? spacing.sm : 8,
  },
  detailCard: {
    borderTopWidth: 4,
    borderTopColor: colors.primaryBlue,
  },
  summaryCard: {
    borderTopWidth: 4,
    borderTopColor: colors.accent,
  },
  title: {
    color: colors.text,
    fontWeight: "900",
    fontSize: Platform.OS === "web" ? 19 : 18,
    lineHeight: Platform.OS === "web" ? 24 : 22,
  },
  category: {
    color: colors.accent,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  description: {
    ...secondaryItalic,
    color: colors.text,
    fontSize: Platform.OS === "web" ? 14 : 13,
    lineHeight: Platform.OS === "web" ? 20 : 18,
  },
  sectionTitle: {
    color: colors.text,
    fontWeight: "700",
  },
  summaryTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  row: {
    minHeight: Platform.OS === "web" ? 58 : 0,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
    borderRadius: Platform.OS === "web" ? 12 : 10,
    paddingVertical: Platform.OS === "web" ? spacing.sm : 7,
    paddingHorizontal: Platform.OS === "web" ? spacing.md : 10,
    backgroundColor: "rgba(77,124,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(77,124,255,0.20)",
  },
  rowLabel: {
    ...secondaryItalic,
    color: colors.mutedText,
    flexShrink: 0,
    maxWidth: "42%",
    fontSize: Platform.OS === "web" ? 12 : 11,
  },
  rowValue: {
    flex: 1,
    color: colors.text,
    fontWeight: "800",
    fontSize: Platform.OS === "web" ? 14 : 13,
    lineHeight: Platform.OS === "web" ? 19 : 17,
    textAlign: "right",
  },
  error: {
    color: colors.danger,
  },
  success: {
    color: colors.success,
    fontWeight: "600",
  },
  meta: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontWeight: "600",
  },
  metaStrong: {
    color: colors.text,
    fontWeight: "800",
  },
  pendingNotice: {
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: "rgba(255,140,0,0.22)",
    backgroundColor: "rgba(255,140,0,0.10)",
    borderRadius: 18,
    padding: spacing.md,
  },
  pendingTitle: {
    color: colors.accent,
    fontWeight: "900",
  },
  pendingText: {
    color: colors.text,
    fontWeight: "600",
    lineHeight: 20,
  },
  dismissCard: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: "rgba(229,57,53,0.14)",
  },
  dismissNotice: {
    gap: 2,
    borderWidth: 1,
    borderColor: "rgba(229,57,53,0.13)",
    backgroundColor: "rgba(229,57,53,0.045)",
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  dismissTitle: {
    color: "rgba(146,32,30,0.86)",
    fontSize: 14,
    fontWeight: "800",
  },
  dismissText: {
    color: "rgba(6,26,61,0.68)",
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 17,
  },
  withdrawButton: {
    width: "100%",
    minHeight: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    backgroundColor: "rgba(229,57,53,0.065)",
    borderWidth: 1,
    borderColor: "rgba(229,57,53,0.18)",
    shadowColor: "#E53935",
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: {
      width: 0,
      height: 6,
    },
    elevation: 3,
  },
  withdrawButtonPressed: {
    transform: [{ scale: 0.99 }],
    backgroundColor: "rgba(229,57,53,0.10)",
  },
  withdrawButtonDisabled: {
    opacity: 0.72,
  },
  withdrawButtonText: {
    width: "100%",
    flexShrink: 1,
    color: "rgba(146,32,30,0.88)",
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "800",
    textAlign: "center",
  },
});





