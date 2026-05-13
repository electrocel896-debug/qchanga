import { useCallback, useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";

import { JobImages } from "@/components/common/JobImages";
import { JobWorkTimer } from "@/components/common/JobWorkTimer";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PremiumDialog } from "@/components/ui/PremiumDialog";
import { Screen } from "@/components/ui/Screen";
import { getCategoryLabel } from "@/constants/categories";
import {
  canMarkJobPaid,
  getJobPaidAtLabel,
  getJobPaymentStatusLabel,
  getPaymentMethodLabel,
  isCompletedWithoutPayment,
  isJobPaymentDue,
} from "@/constants/job";
import { useAuth } from "@/hooks/useAuth";
import { jobService } from "@/services/jobService";
import { ratingService } from "@/services/ratingService";
import { colors } from "@/theme/colors";
import { cinematicHero, glassSurface, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Job, Review } from "@/types/entities";
import { ClientStackScreenProps } from "@/types/navigation";

type Props = ClientStackScreenProps<"JobDetail">;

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

export const ClientJobDetailScreen = ({ route, navigation }: Props) => {
  const { width } = useWindowDimensions();
  const { profile } = useAuth();
  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const [existingWorkerRating, setExistingWorkerRating] = useState<Review | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    message: string;
    onConfirm: () => void;
    destructive?: boolean;
  } | null>(null);

  const loadJob = useCallback(async () => {
    setLoading(true);

    try {
      setError(null);
      const nextJob = await jobService.getJob(route.params.jobId);

      if (!nextJob || nextJob.clientId !== profile?.id) {
        setError("No tienes permisos para ver esta changa.");
        setJob(null);
        setExistingWorkerRating(null);
        return;
      }

      setJob(nextJob);
      const workerId = getWorkerIdFromJob(nextJob);
      if (workerId && canRateCompletedJob(nextJob) && profile?.id) {
        const rating = await ratingService.getByJobAndReviewer(
          nextJob.id,
          profile.id,
          workerId,
        );
        setExistingWorkerRating(rating);
      } else {
        setExistingWorkerRating(null);
      }
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo cargar la changa.");
    } finally {
      setLoading(false);
    }
  }, [profile?.id, route.params.jobId]);

  useFocusEffect(
    useCallback(() => {
      void loadJob();
      return undefined;
    }, [loadJob]),
  );

  const handleStartJob = async () => {
    if (!profile?.id || !job) {
      setError("No hay una sesión válida para iniciar la changa.");
      return;
    }

    setIsUpdatingStatus(true);
    setError(null);
    setSuccess(null);

    try {
      await jobService.startJob(job.id);
      await loadJob();
      setSuccess("La changa fue iniciada correctamente.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo iniciar la changa.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleCompleteJob = async () => {
    if (!profile?.id || !job) {
      setError("No hay una sesión válida para finalizar la changa.");
      return;
    }

    setIsUpdatingStatus(true);
    setError(null);
    setSuccess(null);

    try {
      await jobService.completeJob(job.id);
      await loadJob();
      setSuccess("La changa fue finalizada correctamente.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo finalizar la changa.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleCancelJob = async () => {
    if (!profile?.id || !job) {
      setError("No hay una sesión válida para cancelar la changa.");
      return;
    }

    setIsUpdatingStatus(true);
    setError(null);
    setSuccess(null);

    try {
      await jobService.cancelJob(job.id);
      await loadJob();
      setSuccess("La changa fue cancelada correctamente.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo cancelar la changa.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleReactivateJob = async () => {
    if (!profile?.id || !job) {
      setError("No hay una sesión válida para reactivar la changa.");
      return;
    }

    setIsUpdatingStatus(true);
    setError(null);
    setSuccess(null);

    try {
      await jobService.reactivateJob(job.id);
      await loadJob();
      setSuccess("La changa volvio a estar activa.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo reactivar la changa.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleMarkJobPaid = async () => {
    if (!profile?.id || !job) {
      setError("No hay una sesión válida para confirmar el pago.");
      return;
    }

    setIsUpdatingStatus(true);
    setError(null);
    setSuccess(null);

    try {
      if (!canMarkJobPaid(job)) {
        setSuccess("Changa finalizada sin pago");
        return;
      }

      await jobService.markJobPaid(job.id);
      await loadJob();
      setSuccess("El pago de la changa fue confirmado.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo confirmar el pago.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleDeleteJob = async () => {
    if (!profile?.id || !job) {
      setError("No hay una sesión válida para eliminar la changa.");
      return;
    }

    setIsUpdatingStatus(true);
    setError(null);
    setSuccess(null);

    try {
      await jobService.deleteJob(job.id);
      navigation.navigate("MyJobs");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo eliminar la changa.");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const confirmAction = (message: string, onConfirm: () => void) => {
    setConfirmDialog({
      message,
      onConfirm,
      destructive: message.toLowerCase().includes("cancelar") || message.toLowerCase().includes("eliminar"),
    });
  };

  const canDeleteJob =
    job?.status === "open" &&
    (job?.applicantsCount ?? 0) === 0 &&
    job?.selectedWorkerId === null &&
    job?.startedAt === null;
  const canOpenChat =
    Boolean(job?.selectedWorkerId) &&
    (job?.status === "assigned" || job?.status === "in_progress");
  const shouldShowPaymentInfo = job ? !["assigned", "in_progress"].includes(job.status) : false;
  const completedWithoutPayment = job ? isCompletedWithoutPayment(job) : false;
  const canConfirmPayment = job ? canMarkJobPaid(job) : false;
  const isCompletedAndPaid = job?.status === "completed" && job.paymentStatus === "paid" && isJobPaymentDue(job);
  const workerId = job ? getWorkerIdFromJob(job) : null;
  const canRateWorker = Boolean(job && workerId && canRateCompletedJob(job));
  const useTwoColumnInfo = Platform.OS === "web" && width >= 860;

  return (
    <>
    <Screen
      title="Detalle de la changa"
      subtitle="Informaci de la changa publicada."
      contentMaxWidth={760}
      compactMobile
      denseMobile
    >
      {loading ? <Text>Cargando detalle...</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}
      {job ? (
        <>
          <View style={[styles.detailHero, glassSurface, webPremiumShadow]}>
            <View style={styles.heroIcon}>
              <MaterialCommunityIcons name="briefcase-check-outline" size={30} color={colors.accent} />
            </View>
            <View style={styles.heroCopy}>
              <Text style={styles.heroEyebrow}>Changa publicada</Text>
              <Text style={styles.heroTitle}>{job.title}</Text>
              <Text style={styles.heroText}>{job.categoryLabel ?? getCategoryLabel(job.category)}</Text>
            </View>
          </View>

          <Card style={[styles.compactCard, styles.detailCard]}>
            <Text style={styles.title}>{job.title}</Text>
            <Text style={styles.category}>{job.categoryLabel ?? getCategoryLabel(job.category)}</Text>
            <JobImages images={job.images} />
            <Text style={styles.description}>{job.description}</Text>
            <View style={styles.infoGrid}>
              <DetailRow label="Direccion" value={job.address} twoColumns={useTwoColumnInfo} />
              <DetailRow label="Ciudad" value={job.city} twoColumns={useTwoColumnInfo} />
              <DetailRow
                label="Horas estimadas"
                value={job.estimatedHours !== null ? String(job.estimatedHours) : "Sin definir"}
                twoColumns={useTwoColumnInfo}
              />
              <DetailRow
                label="Tarifa por hora"
                value={job.hourlyRate !== null ? `$${job.hourlyRate}` : "Sin definir"}
                twoColumns={useTwoColumnInfo}
              />
              <DetailRow
                label="Total estimado"
                value={job.estimatedTotal !== null ? `$${job.estimatedTotal}` : "Sin definir"}
                twoColumns={useTwoColumnInfo}
              />
              <DetailRow
                label="Precio fijo"
                value={job.fixedPrice !== null ? `$${job.fixedPrice}` : "Sin definir"}
                twoColumns={useTwoColumnInfo}
              />
              <DetailRow label="Forma de pago" value={getPaymentMethodLabel(job.paymentMethod)} twoColumns={useTwoColumnInfo} />
              {shouldShowPaymentInfo ? (
                <>
                  <DetailRow label="Estado de pago" value={getJobPaymentStatusLabel(job)} twoColumns={useTwoColumnInfo} />
                  <DetailRow label="Preferencia de pago" value={job.paymentPreferenceId ?? "Sin iniciar"} twoColumns={useTwoColumnInfo} />
                  <DetailRow label="Pagado" value={getJobPaidAtLabel(job)} twoColumns={useTwoColumnInfo} />
                </>
              ) : null}
              <DetailRow label="Fecha programada" value={job.scheduledDate} twoColumns={useTwoColumnInfo} />
            </View>
            {["in_progress", "completed"].includes(job.status) ? <JobWorkTimer job={job} /> : null}
            <View style={styles.infoGrid}>
              <DetailRow
                label="Changero seleccionado"
                value={job.selectedWorkerId ? "Asignado" : "Sin asignar"}
                twoColumns={useTwoColumnInfo}
              />
              <DetailRow label="Postulantes" value={String(job.applicantsCount)} twoColumns={useTwoColumnInfo} />
              <DetailRow label="Creado" value={job.createdAt ?? "Sin fecha"} twoColumns={useTwoColumnInfo} />
            </View>
            {isCompletedAndPaid ? <Text style={styles.success}>Changa finalizada y pagada</Text> : null}
            {job.status === "completed" ? (
              <Text style={styles.success}>La changa fue finalizada correctamente.</Text>
            ) : null}
          </Card>

          {job.status === "completed" ? (
            <Card style={[styles.compactCard, styles.summaryCard]}>
              <Text style={styles.summaryTitle}>Changa finalizada</Text>
              <View style={styles.infoGrid}>
                <DetailRow
                  label="Duracion"
                  value={job.workedMinutes !== null ? `${job.workedMinutes} minutos` : "Sin registrar"}
                  twoColumns={useTwoColumnInfo}
                />
                <DetailRow label="Total a pagar" value={`$${job.finalTotal ?? 0}`} twoColumns={useTwoColumnInfo} />
              </View>
              <Text style={styles.info}>Base minima: $6.000 desde los 30 minutos.</Text>
              {completedWithoutPayment ? (
                <>
                  <Text style={styles.infoStrong}>Changa finalizada sin pago</Text>
                  <Text style={styles.info}>La changa duró menos de 30 minutos, por eso no corresponde pago.</Text>
                </>
              ) : null}
              {job.paymentStatus === "paid" && isJobPaymentDue(job) ? (
                <Text style={styles.success}>El pago de la changa fue confirmado</Text>
              ) : null}
            </Card>
          ) : null}

          {job.status === "open" ? (
            <View style={styles.actionStack}>
              <PremiumActionButton
                label="Ver postulantes"
                tone="primary"
                onPress={() => navigation.navigate("ViewApplicants", { jobId: job.id })}
              />
              <PremiumActionButton
                label={isUpdatingStatus ? "Cancelando..." : "Cancelar changa"}
                tone="cancel"
                onPress={() => confirmAction("¿Querés cancelar esta changa?", () => void handleCancelJob())}
                disabled={isUpdatingStatus}
              />
            </View>
          ) : null}

          {job.status === "assigned" ? (
            <View style={styles.actionStack}>
              <Button
                title={isUpdatingStatus ? "Iniciando..." : "Iniciar changa"}
                compact
                onPress={() => void handleStartJob()}
                disabled={isUpdatingStatus}
              />
              {canOpenChat ? (
                <Button
                  title="Enviar mensaje"
                  variant="secondary"
                  compact
                  onPress={() => navigation.navigate("JobChat", { jobId: job.id })}
                />
              ) : null}
              <PremiumActionButton
                label="Ver postulantes"
                tone="primary"
                onPress={() => navigation.navigate("ViewApplicants", { jobId: job.id })}
              />
              <PremiumActionButton
                label={isUpdatingStatus ? "Cancelando..." : "Cancelar changa"}
                tone="cancel"
                onPress={() => confirmAction("¿Querés cancelar esta changa?", () => void handleCancelJob())}
                disabled={isUpdatingStatus}
              />
            </View>
          ) : null}

          {job.status === "in_progress" ? (
            <>
              <Button
                title={isUpdatingStatus ? "Procesando..." : "Finalizar changa"}
                onPress={() => confirmAction("¿Querés finalizar esta changa?", () => void handleCompleteJob())}
                disabled={isUpdatingStatus}
              />
              {canOpenChat ? (
                <Button
                  title="Enviar mensaje"
                  variant="secondary"
                  onPress={() => navigation.navigate("JobChat", { jobId: job.id })}
                />
              ) : null}
            </>
          ) : null}

          {canConfirmPayment ? (
            <Button
              title={isUpdatingStatus ? "Procesando..." : "Pagar changa"}
              onPress={() => confirmAction("¿Confirmás el pago de esta changa?", () => void handleMarkJobPaid())}
              disabled={isUpdatingStatus}
            />
          ) : null}

          {canRateWorker && existingWorkerRating ? (
            <Text style={styles.info}>Ya calificaste esta changa</Text>
          ) : null}

          {canRateWorker && workerId && !existingWorkerRating ? (
            <Button
              title="Calificar"
              onPress={() => navigation.navigate("RateWorker", {
                jobId: job.id,
                workerId,
              })}
            />
          ) : null}

          {job.status === "cancelled" ? (
            <Button
              title={isUpdatingStatus ? "Reactivando..." : "Volver a activar changa"}
              onPress={() => void handleReactivateJob()}
              disabled={isUpdatingStatus}
            />
          ) : null}

          {canDeleteJob ? (
            <PremiumActionButton
              label={isUpdatingStatus ? "Eliminando..." : "Eliminar changa"}
              tone="delete"
              onPress={() => confirmAction("¿Querés eliminar esta changa?", () => void handleDeleteJob())}
              disabled={isUpdatingStatus}
            />
          ) : null}
        </>
      ) : null}
    </Screen>
    <PremiumDialog
      visible={confirmDialog !== null}
      title="Confirmar accion"
      message={confirmDialog?.message ?? ""}
      cancelLabel="Cancelar"
      confirmLabel="Confirmar"
      destructive={confirmDialog?.destructive}
      onClose={() => setConfirmDialog(null)}
      onConfirm={() => confirmDialog?.onConfirm()}
    />
    </>
  );
};

const DetailRow = ({ label, value, twoColumns = false }: { label: string; value: string; twoColumns?: boolean }) => {
  return (
    <View style={[styles.row, twoColumns && styles.rowTwoColumns]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
};

const PremiumActionButton = ({
  label,
  tone,
  onPress,
  disabled,
}: {
  label: string;
  tone: "primary" | "cancel" | "delete";
  onPress: () => void;
  disabled?: boolean;
}) => (
  <Pressable
    accessibilityRole="button"
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [
      styles.premiumActionButton,
      tone === "primary" && styles.premiumPrimaryButton,
      tone === "cancel" && styles.premiumCancelButton,
      tone === "delete" && styles.premiumDeleteButton,
      pressed && styles.premiumActionPressed,
      disabled && styles.premiumActionDisabled,
    ]}
  >
    <Text style={[styles.premiumActionText, tone === "delete" && styles.premiumDeleteText]}>{label}</Text>
  </Pressable>
);

const styles = StyleSheet.create({
  detailHero: {
    minHeight: Platform.OS === "web" ? 96 : 76,
    borderRadius: Platform.OS === "web" ? 22 : 18,
    padding: Platform.OS === "web" ? 16 : 11,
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
    borderTopColor: colors.accent,
  },
  summaryCard: {
    backgroundColor: colors.cream,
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
  summaryTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  infoGrid: {
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Platform.OS === "web" ? spacing.sm : 6,
  },
  row: {
    width: "100%",
    minHeight: Platform.OS === "web" ? 46 : 0,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
    borderRadius: Platform.OS === "web" ? 12 : 10,
    paddingVertical: Platform.OS === "web" ? 7 : 6,
    paddingHorizontal: Platform.OS === "web" ? 12 : 10,
    backgroundColor: "rgba(77,124,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(77,124,255,0.20)",
  },
  rowTwoColumns: {
    width: "auto",
    flexBasis: "48.5%",
    flexGrow: 1,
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
  info: {
    color: colors.mutedText,
    fontWeight: "600",
    fontSize: 13,
  },
  infoStrong: {
    color: colors.text,
    fontWeight: "800",
    fontSize: 13,
  },
  actionStack: {
    width: "100%",
    maxWidth: Platform.OS === "web" ? 360 : undefined,
    alignSelf: "center",
    gap: 8,
    marginTop: Platform.OS === "web" ? 4 : 1,
  },
  premiumActionButton: {
    width: "100%",
    maxWidth: Platform.OS === "web" ? 360 : undefined,
    alignSelf: "center",
    minHeight: Platform.OS === "web" ? 38 : 44,
    borderRadius: 11,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === "web" ? 7 : 9,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  premiumPrimaryButton: {
    backgroundColor: "#FF8C00",
    borderColor: "rgba(255,140,0,0.34)",
    shadowColor: "#FF8C00",
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 2,
    boxShadow: "0 7px 16px rgba(255,140,0,0.14), inset 0 1px 0 rgba(255,255,255,0.26), inset 0 -12px 22px rgba(255,176,46,0.16)",
  },
  premiumCancelButton: {
    backgroundColor: "#D95A5A",
    borderColor: "rgba(217,75,75,0.34)",
    shadowColor: "#D94B4B",
    shadowOpacity: 0.1,
    shadowRadius: 9,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
    boxShadow: "0 6px 15px rgba(217,75,75,0.14), inset 0 1px 0 rgba(255,255,255,0.18)",
  },
  premiumDeleteButton: {
    backgroundColor: "rgba(220,40,40,0.08)",
    borderWidth: 1.25,
    borderColor: "rgba(220,40,40,0.42)",
    shadowColor: "#DC2828",
    shadowOpacity: 0.03,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  premiumActionText: {
    width: "100%",
    color: "#FFFFFF",
    fontSize: Platform.OS === "web" ? 13 : 14,
    lineHeight: Platform.OS === "web" ? 18 : 19,
    fontWeight: "800",
    textAlign: "center",
  },
  premiumDeleteText: {
    color: "#9F1D1D",
  },
  premiumActionPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.996 }],
  },
  premiumActionDisabled: {
    opacity: 0.68,
  },
});




