import { useCallback, useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";

import { JobWorkTimer } from "@/components/common/JobWorkTimer";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { PremiumDialog } from "@/components/ui/PremiumDialog";
import { Screen } from "@/components/ui/Screen";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getCategoryLabel } from "@/constants/categories";
import { getJobPaymentStatusLabel, getJobStatusLabel } from "@/constants/job";
import { useAuth } from "@/hooks/useAuth";
import { jobService } from "@/services/jobService";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { cinematicHero, glassSurface, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { Job, UserProfile } from "@/types/entities";
import { WorkerStackScreenProps } from "@/types/navigation";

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

const getReputationLabel = (profile?: UserProfile | null) => {
  const count = profile?.reviewsCount ?? profile?.ratingsCount ?? 0;

  if (!profile || count === 0 || typeof profile.averageRating !== "number") {
    return "Sin reseñas";
  }

  return `${profile.averageRating.toFixed(2)} / 5 (${count} reseñas)`;
};

export const MyAssignedJobsScreen = () => {
  const navigation = useNavigation<WorkerStackScreenProps<"AssignedJobs">["navigation"]>();
  const { profile } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [clientProfiles, setClientProfiles] = useState<Record<string, UserProfile | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [processingJobId, setProcessingJobId] = useState<string | null>(null);
  const [stopJobTarget, setStopJobTarget] = useState<Job | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<Job | null>(null);
  const [customStopReasonMode, setCustomStopReasonMode] = useState(false);
  const [customStopReason, setCustomStopReason] = useState("");

  const loadJobs = useCallback(async () => {
    setLoading(true);

    if (!profile?.id) {
      setJobs([]);
      setClientProfiles({});
      setLoading(false);
      return;
    }

    try {
      setError(null);
      setSuccess(null);
      const nextJobs = await jobService.listJobsBySelectedWorker(profile.id);
      const profiles = await Promise.all(
        nextJobs.map(async (job) => {
          const clientProfile = await userService.getPublicProfile(job.clientId);
          return [job.clientId, clientProfile] as const;
        }),
      );

      setJobs(nextJobs);
      setClientProfiles(Object.fromEntries(profiles));
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudieron cargar tus changas asignadas.");
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadJobs();
      return undefined;
    }, [loadJobs]),
  );

  const handleWithdrawFromAssignedJob = async (job: Job) => {
    setProcessingJobId(job.id);
    setError(null);
    setSuccess(null);

    try {
      await jobService.withdrawFromAssignedJob(job.id);
      await loadJobs();
      setSuccess("Abandonaste la changa.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo abandonar la changa.");
    } finally {
      setProcessingJobId(null);
    }
  };

  const openStopJobDialog = (job: Job) => {
    setStopJobTarget(job);
    setCustomStopReasonMode(false);
    setCustomStopReason("");
    setError(null);
    setSuccess(null);
  };

  const closeStopJobDialog = () => {
    setStopJobTarget(null);
    setCustomStopReasonMode(false);
    setCustomStopReason("");
  };

  const handleStopJob = async (reason: string) => {
    if (!stopJobTarget) {
      return;
    }

    const normalizedReason = reason.trim();

    if (!normalizedReason) {
      setError("Debes indicar un motivo para detener la changa.");
      return;
    }

    setProcessingJobId(stopJobTarget.id);
    setError(null);
    setSuccess(null);

    try {
      await jobService.stopInProgressJobByWorker(stopJobTarget.id, normalizedReason);
      closeStopJobDialog();
      await loadJobs();
      setSuccess("La changa fue detenida.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo detener la changa.");
    } finally {
      setProcessingJobId(null);
    }
  };

  const confirmWithdraw = (job: Job) => {
    setWithdrawTarget(job);
  };

  const activeJobs = jobs.filter((job) => job.status !== "completed");
  const completedJobs = jobs.filter((job) => job.status === "completed");

  return (
    <Screen title="Mis changas asignadas" subtitle="Controla tareas activas, en curso y finalizadas.">
      {loading ? <Text>Cargando changas asignadas...</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}
      {!loading && jobs.length === 0 ? (
        <EmptyState
          title="Sin changas asignadas"
          description="Cuando un solicitante te seleccione, apareceran aca tus proximas changas."
        />
      ) : null}
      {activeJobs.map((job) => {
        const clientProfile = clientProfiles[job.clientId];

        return (
          <Card key={job.id}>
            <Pressable onPress={() => navigation.navigate("WorkerJobDetail", { jobId: job.id })}>
              <Text style={styles.title}>{job.title}</Text>
              <Text style={styles.description}>{job.description}</Text>
              <Text style={styles.meta}>{job.categoryLabel ?? getCategoryLabel(job.category)}</Text>
              <Text style={styles.meta}>Ubicacion: {job.city || job.address}</Text>
              <Text style={styles.meta}>Precio: {getPriceLabel(job)}</Text>
              {job.hourlyRate !== null && job.estimatedHours !== null ? (
                <Text style={styles.meta}>
                  ${job.hourlyRate}/h x {job.estimatedHours} h
                </Text>
              ) : null}
              <Text style={styles.meta}>Solicitante: {clientProfile?.fullName || job.clientId}</Text>
              <Text style={styles.meta}>Reputación del solicitante: {getReputationLabel(clientProfile)}</Text>
              <JobWorkTimer job={job} />
              <Text style={styles.meta}>Creado: {getCreatedAtLabel(job.createdAt)}</Text>
            </Pressable>

            <View style={styles.actions}>
              {job.status === "assigned" && !job.startedAt ? (
                <Button
                  title={processingJobId === job.id ? "Abandonando..." : "Abandonar changa"}
                  variant="danger"
                  onPress={() => confirmWithdraw(job)}
                  disabled={processingJobId !== null}
                />
              ) : null}
              {job.status === "in_progress" ? (
                <Button
                  title={processingJobId === job.id ? "Deteniendo..." : "Detener changa"}
                  variant="danger"
                  onPress={() => openStopJobDialog(job)}
                  disabled={processingJobId !== null}
                />
              ) : null}
            </View>
          </Card>
        );
      })}
      {completedJobs.length > 0 ? <Text style={styles.sectionTitle}>Historial</Text> : null}
      {completedJobs.map((job) => (
        <Pressable
          key={job.id}
          onPress={() => navigation.navigate("WorkerJobDetail", { jobId: job.id })}
        >
          <Card>
            <View style={styles.historyHeader}>
              <Text style={styles.title}>{job.title}</Text>
              <StatusBadge status={getJobStatusLabel(job.status, job.paymentStatus, job)} />
            </View>
            <Text style={styles.meta}>Fecha: {getCreatedAtLabel(job.completedAt ?? job.createdAt)}</Text>
            <Text style={styles.meta}>
              Duracion: {job.workedMinutes !== null ? `${job.workedMinutes} minutos` : "Sin registrar"}
            </Text>
            <Text style={styles.meta}>Total final: ${job.finalTotal ?? 0}</Text>
            <Text style={styles.meta}>Estado de pago: {getJobPaymentStatusLabel(job)}</Text>
          </Card>
        </Pressable>
      ))}

      <Modal visible={stopJobTarget !== null} transparent animationType="fade" onRequestClose={closeStopJobDialog}>
        <Pressable style={styles.modalBackdrop} onPress={closeStopJobDialog}>
          <Pressable style={styles.modalCard} onPress={() => undefined}>
            <Text style={styles.modalTitle}>Motivo de detención</Text>
            <Text style={styles.modalText}>Elegí por qué necesitás detener la changa.</Text>

            {!customStopReasonMode ? (
              <View style={styles.reasonList}>
                {[
                  "No puedo continuar",
                  "El solicitante no responde",
                  "No era lo acordado",
                  "Emergencia",
                ].map((reason) => (
                  <Button key={reason} title={reason} variant="secondary" onPress={() => void handleStopJob(reason)} />
                ))}
                <Button
                  title="Otro"
                  variant="secondary"
                  onPress={() => setCustomStopReasonMode(true)}
                />
              </View>
            ) : (
              <View style={styles.reasonList}>
                <Input
                  label="Especificá el motivo"
                  value={customStopReason}
                  onChangeText={setCustomStopReason}
                  multiline
                />
                <Button
                  title={processingJobId === stopJobTarget?.id ? "Procesando..." : "Detener changa"}
                  onPress={() => void handleStopJob(customStopReason)}
                  disabled={processingJobId !== null}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Volver"
                  onPress={() => setCustomStopReasonMode(false)}
                  style={styles.iconSecondaryButton}
                >
                  <MaterialCommunityIcons name="chevron-left" size={30} color={colors.primary} />
                </Pressable>
              </View>
            )}

            <Button title="Cancelar" variant="secondary" onPress={closeStopJobDialog} />
          </Pressable>
        </Pressable>
      </Modal>
      <PremiumDialog
        visible={withdrawTarget !== null}
        title="Abandonar changa"
        message="Queres abandonar esta changa?"
        cancelLabel="Cancelar"
        confirmLabel="Abandonar"
        destructive
        onClose={() => setWithdrawTarget(null)}
        onConfirm={() => {
          if (withdrawTarget) {
            void handleWithdrawFromAssignedJob(withdrawTarget);
          }
        }}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  title: {
    flex: 1,
    color: colors.text,
    fontWeight: "700",
  },
  description: {
    color: colors.text,
  },
  meta: {
    color: colors.mutedText,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "800",
  },
  historyHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  actions: {
    gap: spacing.sm,
  },
  success: {
    color: colors.success,
    fontWeight: "600",
  },
  error: {
    color: colors.danger,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(6,26,61,0.22)",
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.md,
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    gap: spacing.md,
    borderRadius: 30,
    backgroundColor: "#F6E7D2",
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: "rgba(255,145,0,0.28)",
    shadowColor: "#C77718",
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: {
      width: 0,
      height: 18,
    },
    elevation: 14,
    ...cinematicHero,
    ...glassSurface,
    ...webPremiumShadow,
    boxShadow: "0 20px 46px rgba(199,119,24,0.16), 0 10px 24px rgba(15,23,42,0.08), inset 0 0 42px rgba(255,255,255,0.34), inset 0 -26px 46px rgba(239,214,178,0.46)",
  },
  modalTitle: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: "800",
  },
  modalText: {
    color: "#4B5563",
  },
  reasonList: {
    gap: spacing.sm,
  },
  iconSecondaryButton: {
    width: "100%",
    minHeight: 56,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
});




