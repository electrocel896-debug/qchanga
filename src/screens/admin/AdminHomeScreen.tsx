import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Screen } from "@/components/ui/Screen";
import { getJobPaymentStatusLabel, getJobStatusLabel, getReportStatusLabel } from "@/constants/job";
import { useAuth } from "@/hooks/useAuth";
import { AdminDashboard, adminService } from "@/services/adminService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { AdminStackScreenProps } from "@/types/navigation";

type Props = AdminStackScreenProps<"AdminHome">;

export const AdminHomeScreen = ({ navigation }: Props) => {
  const { profile, logout } = useAuth();
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (profile?.role !== "admin") {
      setError("No tienes permisos para ver el panel admin.");
      setDashboard(null);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setSuccess(null);

    try {
      const nextDashboard = await adminService.getDashboard();
      setDashboard(nextDashboard);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo cargar el panel admin.");
    } finally {
      setLoading(false);
    }
  }, [profile?.role]);

  const handleReportStatus = async (
    reportId: string,
    status: "reviewed" | "resolved",
  ) => {
    setProcessingId(reportId);
    setError(null);
    setSuccess(null);

    try {
      await adminService.updateReportStatus(reportId, status);
      await loadDashboard();
      setSuccess(`Reporte marcado como ${getReportStatusLabel(status)}.`);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo actualizar el reporte.");
    } finally {
      setProcessingId(null);
    }
  };

  const handleBlockUser = async (userId: string) => {
    setProcessingId(userId);
    setError(null);
    setSuccess(null);

    try {
      await adminService.blockUser(userId);
      await loadDashboard();
      setSuccess(`Usuario bloqueado: ${userId}`);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo bloquear el usuario.");
    } finally {
      setProcessingId(null);
    }
  };

  useFocusEffect(
    useCallback(() => {
      void loadDashboard();
      return undefined;
    }, [loadDashboard]),
  );

  return (
    <Screen title="Panel admin" subtitle="Métricas y actividad reciente de Q´CHANGA.">
      <Button title="Actualizar" variant="secondary" onPress={() => void loadDashboard()} disabled={loading} />
      <Button
        title="Revisar verificaciones"
        variant="secondary"
        onPress={() => navigation.navigate("AdminWorkerVerifications")}
        disabled={loading}
      />
      {loading ? <Text>Cargando metricas...</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}

      {dashboard ? (
        <>
          <View style={styles.metricsGrid}>
            <MetricCard label="Usuarios" value={dashboard.metrics.usersCount} />
            <MetricCard label="Changas" value={dashboard.metrics.jobsCount} />
            <MetricCard label="Abiertos" value={dashboard.metrics.openJobsCount} />
            <MetricCard label="Asignados" value={dashboard.metrics.assignedJobsCount} />
            <MetricCard label="Finalizados" value={dashboard.metrics.completedJobsCount} />
            <MetricCard label="Pagos confirmados" value={dashboard.metrics.paidPaymentsCount} />
            <MetricCard label="Pagos pendientes" value={dashboard.metrics.pendingPaymentsCount} />
          </View>

          <Text style={styles.sectionTitle}>Reportes abiertos</Text>
          {dashboard.openReports.length === 0 ? (
            <EmptyState title="Sin reportes abiertos" description="Los reportes nuevos van a aparecer aca." />
          ) : null}
          {dashboard.openReports.map((report) => (
            <Card key={report.id}>
              <Text style={styles.itemTitle}>Reporte {report.type}</Text>
              <DetailRow label="Destino" value={report.targetId} />
              <DetailRow label="Reportado por" value={report.reporterId} />
              <DetailRow label="Motivo" value={report.reason} />
              <DetailRow label="Detalles" value={report.details || "Sin detalles"} />
              <DetailRow label="Estado" value={getReportStatusLabel(report.status)} />
              <DetailRow label="Fecha" value={report.createdAt ?? "Sin fecha"} />
              <View style={styles.actions}>
                <Button
                  title="Revisado"
                  variant="secondary"
                  onPress={() => void handleReportStatus(report.id, "reviewed")}
                  disabled={processingId !== null}
                />
                <Button
                  title="Resuelto"
                  variant="secondary"
                  onPress={() => void handleReportStatus(report.id, "resolved")}
                  disabled={processingId !== null}
                />
                {report.type === "user" ? (
                  <Button
                    title={processingId === report.targetId ? "Bloqueando..." : "Bloquear usuario reportado"}
                    variant="danger"
                    onPress={() => void handleBlockUser(report.targetId)}
                    disabled={processingId !== null}
                  />
                ) : null}
              </View>
            </Card>
          ))}

          <Text style={styles.sectionTitle}>Changas recientes</Text>
          {dashboard.recentJobs.length === 0 ? (
            <EmptyState title="Sin changas" description="Todavia no hay changas publicadas." />
          ) : null}
          {dashboard.recentJobs.map((job) => (
            <Pressable
              key={job.id}
              onPress={() => navigation.navigate("AdminJobDetail", { jobId: job.id })}
            >
              <Card>
                <Text style={styles.itemTitle}>{job.title}</Text>
                <DetailRow label="Estado" value={getJobStatusLabel(job.status, job.paymentStatus, job)} />
                <DetailRow label="Solicitante" value={job.clientId} />
                <DetailRow label="Changero" value={job.selectedWorkerId ?? "Sin asignar"} />
                <DetailRow label="Pago" value={getJobPaymentStatusLabel(job)} />
                <DetailRow label="Creado" value={job.createdAt ?? "Sin fecha"} />
              </Card>
            </Pressable>
          ))}

          <Text style={styles.sectionTitle}>Usuarios recientes</Text>
          {dashboard.recentUsers.length === 0 ? (
            <EmptyState title="Sin usuarios" description="Todavia no hay usuarios registrados." />
          ) : null}
          {dashboard.recentUsers.map((user) => (
            <Card key={user.id}>
              <Text style={styles.itemTitle}>{user.fullName || user.email || user.id}</Text>
              <DetailRow label="Rol" value={user.role ?? "Sin rol"} />
              <DetailRow label="Bloqueado" value={user.blocked ? "Si" : "No"} />
              <DetailRow label="Email" value={user.email} />
              <DetailRow label="Creado" value={user.createdAt ?? "Sin fecha"} />
              {!user.blocked ? (
                <Button
                  title={processingId === user.id ? "Bloqueando..." : "Bloquear usuario"}
                  variant="danger"
                  onPress={() => void handleBlockUser(user.id)}
                  disabled={processingId !== null}
                />
              ) : null}
            </Card>
          ))}
        </>
      ) : null}

      <Button title="Cerrar sesión" variant="secondary" onPress={() => void logout()} />
    </Screen>
  );
};

const MetricCard = ({ label, value }: { label: string; value: number }) => (
  <View style={styles.metricCard}>
    <Text style={styles.metricValue}>{value}</Text>
    <Text style={styles.metricLabel}>{label}</Text>
  </View>
);

const DetailRow = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.row}>
    <Text style={styles.rowLabel}>{label}</Text>
    <Text style={styles.rowValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  metricCard: {
    width: "48%",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    backgroundColor: colors.surface,
    gap: spacing.xs,
  },
  metricValue: {
    color: colors.text,
    fontSize: 22,
    fontWeight: "700",
  },
  metricLabel: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontWeight: "600",
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "700",
  },
  itemTitle: {
    color: colors.text,
    fontWeight: "700",
  },
  row: {
    gap: spacing.xs,
  },
  rowLabel: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 13,
  },
  rowValue: {
    color: colors.text,
    fontWeight: "500",
  },
  error: {
    color: colors.danger,
  },
  success: {
    color: colors.success,
    fontWeight: "600",
  },
  actions: {
    gap: spacing.sm,
  },
});



