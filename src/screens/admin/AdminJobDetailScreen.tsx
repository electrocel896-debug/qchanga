import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { JobImages } from "@/components/common/JobImages";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { getCategoryLabel } from "@/constants/categories";
import { getJobPaidAtLabel, getJobPaymentStatusLabel, getJobStatusLabel } from "@/constants/job";
import { useAuth } from "@/hooks/useAuth";
import { jobService } from "@/services/jobService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Job } from "@/types/entities";
import { AdminStackScreenProps } from "@/types/navigation";

type Props = AdminStackScreenProps<"AdminJobDetail">;

export const AdminJobDetailScreen = ({ route }: Props) => {
  const { profile } = useAuth();
  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const loadJob = async () => {
      if (profile?.role !== "admin") {
        setError("No tienes permisos para ver esta changa.");
        setLoading(false);
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const nextJob = await jobService.getJob(route.params.jobId);
        setJob(nextJob);
      } catch (nextError) {
        setError(nextError instanceof Error ? nextError.message : "No se pudo cargar la changa.");
      } finally {
        setLoading(false);
      }
    };

    void loadJob();
  }, [profile?.role, route.params.jobId]);

  return (
    <Screen title="Detalle admin" subtitle="Vista administrativa de la changa.">
      {loading ? <Text>Cargando changa...</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {job ? (
        <Card>
          <Text style={styles.title}>{job.title}</Text>
          <Text style={styles.category}>{job.categoryLabel ?? getCategoryLabel(job.category)}</Text>
          <JobImages images={job.images} />
          <Text style={styles.description}>{job.description}</Text>
          <DetailRow label="ID de changa" value={job.id} />
          <DetailRow label="Estado" value={getJobStatusLabel(job.status, job.paymentStatus, job)} />
          <DetailRow label="Solicitante" value={job.clientId} />
          <DetailRow label="Changero seleccionado" value={job.selectedWorkerId ?? "Sin asignar"} />
          <DetailRow label="Postulantes" value={String(job.applicantsCount)} />
          <DetailRow label="Pago" value={getJobPaymentStatusLabel(job)} />
          <DetailRow label="Preferencia de pago" value={job.paymentPreferenceId ?? "Sin iniciar"} />
          <DetailRow label="Pagado" value={getJobPaidAtLabel(job)} />
          <DetailRow label="Direccion" value={job.address} />
          <DetailRow label="Ciudad" value={job.city} />
          <DetailRow label="Precio fijo" value={job.fixedPrice !== null ? `$${job.fixedPrice}` : "Sin definir"} />
          <DetailRow label="Creado" value={job.createdAt ?? "Sin fecha"} />
          <DetailRow label="Actualizado" value={job.updatedAt ?? "Sin fecha"} />
        </Card>
      ) : null}
    </Screen>
  );
};

const DetailRow = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.row}>
    <Text style={styles.rowLabel}>{label}</Text>
    <Text style={styles.rowValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  title: {
    color: colors.text,
    fontWeight: "700",
    fontSize: 20,
  },
  category: {
    color: colors.primary,
    fontWeight: "600",
  },
  description: {
    ...secondaryItalic,
    color: colors.text,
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
});



