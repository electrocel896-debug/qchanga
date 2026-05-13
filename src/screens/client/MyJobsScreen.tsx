import { useCallback, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";

import { JobCard } from "@/components/common/JobCard";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Screen } from "@/components/ui/Screen";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  canMarkJobPaid,
  getApplicationStatusLabel,
  getJobPaymentStatusLabel,
  getJobStatusLabel,
  isJobPaymentDue,
} from "@/constants/job";
import { useAuth } from "@/hooks/useAuth";
import { applicationService } from "@/services/applicationService";
import { jobService } from "@/services/jobService";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { cardFloatingMedium, cardFloatingStrong, glassSurface, webMediumShadow, webStrongShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Job, JobApplication, UserProfile } from "@/types/entities";
import { ClientStackScreenProps } from "@/types/navigation";

const ACTIVE_APPLICATION_STATUSES = ["pending", "accepted"] as const;
const HISTORY_JOB_STATUSES = ["completed", "cancelled"] as const;

type JobsViewMode = "active" | "history";

const canArchiveJob = (job: Job) =>
  HISTORY_JOB_STATUSES.includes(job.status as (typeof HISTORY_JOB_STATUSES)[number]) ||
  (job.paymentStatus === "paid" && isJobPaymentDue(job));

export const MyJobsScreen = () => {
  const navigation = useNavigation<ClientStackScreenProps<"MyJobs">["navigation"]>();
  const { profile } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [applicationsByJobId, setApplicationsByJobId] = useState<Record<string, JobApplication[]>>({});
  const [workerProfiles, setWorkerProfiles] = useState<Record<string, UserProfile | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [processingApplicationId, setProcessingApplicationId] = useState<string | null>(null);
  const [processingJobId, setProcessingJobId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<JobsViewMode>("active");

  const loadJobs = useCallback(async () => {
    setLoading(true);

    if (!profile?.id) {
      setJobs([]);
      setLoading(false);
      return;
    }

    try {
      setError(null);
      setSuccess(null);
      const nextJobs = await jobService.listJobsByClient(profile.id, { scope: viewMode });
      const applicationsEntries = await Promise.all(
        viewMode === "active" ? nextJobs.map(async (job) => {
          const applications = await applicationService.listByJob(job.id);
          return [job.id, applications] as const;
        }) : [],
      );
      const nextApplicationsByJobId = Object.fromEntries(applicationsEntries);
      const workerIds = Array.from(
        new Set(applicationsEntries.flatMap(([, applications]) => applications.map((item) => item.workerId))),
      );
      const profileEntries = await Promise.all(
        workerIds.map(async (workerId) => {
          const workerProfile = await userService.getPublicProfile(workerId);
          return [workerId, workerProfile] as const;
        }),
      );

      setJobs(nextJobs);
      setApplicationsByJobId(nextApplicationsByJobId);
      setWorkerProfiles(Object.fromEntries(profileEntries));
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudieron cargar tus changas.");
    } finally {
      setLoading(false);
    }
  }, [profile?.id, viewMode]);

  useFocusEffect(
    useCallback(() => {
      void loadJobs();
      return undefined;
    }, [loadJobs]),
  );

  const handleAcceptApplication = async (job: Job, application: JobApplication) => {
    if (!profile?.id) {
      setError("No hay una sesión activa.");
      return;
    }

    setProcessingApplicationId(application.id);
    setError(null);
    setSuccess(null);

    try {
      await applicationService.acceptApplication(job.id, application.id, profile.id);
      await loadJobs();
      setSuccess(`Changero aceptado: ${workerProfiles[application.workerId]?.fullName || application.workerId}`);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo aceptar el changero.");
    } finally {
      setProcessingApplicationId(null);
    }
  };

  const handleCompleteJob = async (job: Job) => {
    setProcessingJobId(job.id);
    setError(null);
    setSuccess(null);

    try {
      const result = await jobService.completeJob(job.id);
      await loadJobs();
      setSuccess(`La changa fue finalizada correctamente. Duración: ${result.workedMinutes} minutos. Total a pagar: $${result.finalTotal}. Base mínima: $6.000 desde los 30 minutos.`);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo finalizar la changa.");
    } finally {
      setProcessingJobId(null);
    }
  };

  const handleMarkJobPaid = async (job: Job) => {
    setProcessingJobId(job.id);
    setError(null);
    setSuccess(null);

    try {
      if (!canMarkJobPaid(job)) {
        setSuccess("Changa finalizada sin pago");
        return;
      }

      await jobService.markJobPaid(job.id);
      await loadJobs();
      setSuccess("El pago de la changa fue confirmado.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo confirmar el pago.");
    } finally {
      setProcessingJobId(null);
    }
  };

  const handleArchiveJob = async (job: Job) => {
    setProcessingJobId(job.id);
    setError(null);
    setSuccess(null);

    try {
      await jobService.archiveJob(job.id);
      await loadJobs();
      setSuccess("La changa fue archivada.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo archivar la changa.");
    } finally {
      setProcessingJobId(null);
    }
  };

  const isHistoryView = viewMode === "history";

  return (
    <Screen
      title={isHistoryView ? "Historial de changas" : "Mis changas"}
      subtitle={
        isHistoryView
          ? "Revisá changas finalizadas, pagadas o canceladas."
          : "Gestioná changas abiertas, asignadas y en curso."
      }
      contentMaxWidth={840}
      compactMobile
      denseMobile
    >
      <Button
        title={isHistoryView ? "Ver changas activas" : "Ver historial"}
        variant="secondary"
        compact
        onPress={() => setViewMode(isHistoryView ? "active" : "history")}
      />
      {loading ? <Text>Cargando changas...</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}
      {!loading && jobs.length === 0 ? (
        <EmptyState
          title={isHistoryView ? "Sin historial de changas" : "Sin changas activas"}
          description={
            isHistoryView
              ? "Las changas finalizadas, pagadas o canceladas aparecerán acá."
              : "Las changas abiertas, asignadas o en curso aparecerán en esta lista."
          }
        />
      ) : null}
      {!isHistoryView && jobs.map((job) => (
        <View key={job.id} style={styles.jobItem}>
          <Pressable onPress={() => navigation.navigate("JobDetail", { jobId: job.id })}>
            <JobCard job={job} />
          </Pressable>
          <View style={[styles.applicationsBlock, glassSurface, webMediumShadow]}>
            <Text style={styles.sectionTitle}>Postulaciones</Text>
            {(applicationsByJobId[job.id] ?? []).filter((application) =>
              ACTIVE_APPLICATION_STATUSES.includes(application.status as (typeof ACTIVE_APPLICATION_STATUSES)[number]),
            ).length === 0 ? (
              <Text style={styles.historyMeta}>Sin postulantes activos todavía.</Text>
            ) : null}
            {(applicationsByJobId[job.id] ?? [])
              .filter((application) =>
                ACTIVE_APPLICATION_STATUSES.includes(application.status as (typeof ACTIVE_APPLICATION_STATUSES)[number]),
              )
              .map((application) => {
              const workerProfile = workerProfiles[application.workerId];
              const canAccept = job.status === "open" && application.status === "pending";

              return (
                <View key={application.id} style={styles.applicationItem}>
                  <Text style={styles.historyTitle}>
                    {workerProfile?.fullName || application.workerId}
                  </Text>
                  <Text style={styles.historyMeta}>Estado: {getApplicationStatusLabel(application.status)}</Text>
                  <Text style={styles.historyMeta}>El chat se habilita al aceptar la postulación.</Text>
                  {canAccept ? (
                    <Button
                      title={
                        processingApplicationId === application.id
                          ? "Aceptando..."
                          : "Aceptar changero"
                      }
                      compact
                      onPress={() => void handleAcceptApplication(job, application)}
                      disabled={processingApplicationId !== null}
                    />
                  ) : null}
                </View>
              );
            })}
          </View>
          <Button
            title="Ver postulantes"
            variant="secondary"
            compact
            onPress={() => navigation.navigate("ViewApplicants", { jobId: job.id })}
          />
          {job.status === "in_progress" ? (
            <Button
              title={processingJobId === job.id ? "Finalizando..." : "Finalizar changa"}
              compact
              onPress={() => void handleCompleteJob(job)}
              disabled={processingJobId !== null}
            />
          ) : null}
        </View>
      ))}
      {isHistoryView && jobs.map((job) => (
        <View key={job.id} style={[styles.historyCard, glassSurface, webStrongShadow]}>
          <Pressable onPress={() => navigation.navigate("JobDetail", { jobId: job.id })}>
            <View style={styles.historyContent}>
            <View style={styles.historyHeader}>
              <Text style={styles.historyTitle}>{job.title}</Text>
              <StatusBadge status={getJobStatusLabel(job.status, job.paymentStatus, job)} />
            </View>
            <Text style={styles.historyMeta}>Fecha: {job.completedAt ?? job.createdAt ?? "Sin fecha"}</Text>
            <Text style={styles.historyMeta}>
              Duración: {job.workedMinutes !== null ? `${job.workedMinutes} minutos` : "Sin registrar"}
            </Text>
            <Text style={styles.historyMeta}>Total final: ${job.finalTotal ?? 0}</Text>
            <Text style={styles.historyMeta}>Estado de pago: {getJobPaymentStatusLabel(job)}</Text>
            </View>
          </Pressable>
            {canMarkJobPaid(job) ? (
              <Button
                title={processingJobId === job.id ? "Confirmando..." : "Marcar como pagado"}
                compact
                onPress={() => void handleMarkJobPaid(job)}
                disabled={processingJobId !== null}
              />
            ) : null}
            {canArchiveJob(job) ? (
              <Button
                title={processingJobId === job.id ? "Archivando..." : "Archivar"}
                variant="secondary"
                compact
                onPress={() => void handleArchiveJob(job)}
                disabled={processingJobId !== null}
              />
            ) : null}
        </View>
      ))}
    </Screen>
  );
};

const styles = StyleSheet.create({
  jobItem: {
    gap: Platform.OS === "web" ? 7 : 6,
  },
  error: {
    color: colors.danger,
    marginBottom: spacing.sm,
  },
  success: {
    color: colors.success,
    fontWeight: "600",
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
  },
  historyCard: {
    ...cardFloatingStrong,
    gap: 7,
    borderRadius: 12,
    paddingHorizontal: Platform.OS === "web" ? 14 : 12,
    paddingVertical: Platform.OS === "web" ? 12 : 10,
  },
  historyContent: {
    gap: spacing.xs,
  },
  historyTitle: {
    flex: 1,
    color: colors.text,
    fontWeight: "800",
  },
  historyHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  historyMeta: {
    ...secondaryItalic,
    color: colors.mutedText,
  },
  applicationsBlock: {
    ...cardFloatingMedium,
    gap: 7,
    borderRadius: 14,
    paddingHorizontal: Platform.OS === "web" ? 14 : 12,
    paddingVertical: Platform.OS === "web" ? 12 : 10,
  },
  applicationItem: {
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 7,
  },
});



