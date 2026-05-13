import { useCallback, useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Screen } from "@/components/ui/Screen";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getCategoryLabel } from "@/constants/categories";
import { isJobPaymentDue } from "@/constants/job";
import { useAuth } from "@/hooks/useAuth";
import { jobService } from "@/services/jobService";
import { colors } from "@/theme/colors";
import { cinematicHero, glassSurface, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Job } from "@/types/entities";
import { ClientStackScreenProps } from "@/types/navigation";

const getHistoryStatusLabel = (job: Job) => {
  if (job.archived) {
    return "Archivada";
  }

  if (job.paymentStatus === "paid" && isJobPaymentDue(job)) {
    return "Pagada";
  }

  if (job.status === "completed" && !isJobPaymentDue(job)) {
    return "Finalizada sin pago";
  }

  if (job.status === "cancelled") {
    return "Cancelada";
  }

  return "Finalizada";
};

const getLocationLabel = (job: Job) =>
  [job.address, job.city, job.province].filter(Boolean).join(", ") || job.locationText || "Sin ubicación";

const getTotalLabel = (job: Job) => {
  if (job.finalTotal !== null) {
    return `Total final: $${job.finalTotal}`;
  }

  if (job.estimatedTotal !== null) {
    return `Total estimado: $${job.estimatedTotal}`;
  }

  return "Total sin definir";
};

const getDateLabel = (job: Job) => job.completedAt ?? job.cancelledAt ?? job.paymentConfirmedAt ?? job.createdAt;

export const ClientJobHistoryScreen = () => {
  const navigation = useNavigation<ClientStackScreenProps<"ClientJobHistory">["navigation"]>();
  const { profile } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadJobs = useCallback(async () => {
    setLoading(true);

    if (!profile?.id) {
      setJobs([]);
      setLoading(false);
      return;
    }

    try {
      setError(null);
      const nextJobs = await jobService.listJobsByClient(profile.id, {
        scope: "history",
        includeArchived: true,
      });
      setJobs(nextJobs);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo cargar el historial.");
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

  return (
    <Screen
      title="Historial de changas"
      subtitle="Una vista ordenada de tus changas finalizadas, pagadas, canceladas y archivadas."
    >
      <View style={[styles.historyHero, glassSurface, webPremiumShadow]}>
        <View style={styles.heroIcon}>
          <MaterialCommunityIcons name="history" size={28} color={colors.accent} />
        </View>
        <View style={styles.heroCopy}>
          <Text style={styles.heroEyebrow}>Actividad cerrada</Text>
          <Text style={styles.heroTitle}>{jobs.length} changas registradas</Text>
          <Text style={styles.heroText}>Seguimiento claro para revisar estados, fechas y totales sin perder contexto.</Text>
        </View>
      </View>

      {loading ? <Text style={styles.loading}>Cargando historial...</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && jobs.length === 0 ? (
        <EmptyState
          icon="clipboard-text-clock-outline"
          title="Sin historial"
          description="Cuando una changa finalice, se pague, se cancele o se archive, aparecerá acá."
        />
      ) : null}
      {jobs.map((job) => {
        const dateLabel = getDateLabel(job);

        return (
          <Pressable
            key={job.id}
            onPress={() => navigation.navigate("JobDetail", { jobId: job.id })}
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Card style={styles.historyCard}>
              <View style={styles.headerRow}>
                <View style={styles.titleBlock}>
                  <Text style={styles.category}>{job.categoryLabel ?? getCategoryLabel(job.category)}</Text>
                  <Text style={styles.title}>{job.title}</Text>
                </View>
                <StatusBadge status={getHistoryStatusLabel(job)} />
              </View>
              <View style={styles.metaGrid}>
                <View style={styles.metaPill}>
                  <MaterialCommunityIcons name="map-marker-outline" size={17} color={colors.primaryBlue} />
                  <Text style={styles.meta}>{getLocationLabel(job)}</Text>
                </View>
                <View style={styles.metaPill}>
                  <MaterialCommunityIcons name="cash-multiple" size={17} color={colors.primaryBlue} />
                  <Text style={styles.meta}>{getTotalLabel(job)}</Text>
                </View>
                {dateLabel ? (
                  <View style={styles.metaPill}>
                    <MaterialCommunityIcons name="calendar-blank-outline" size={17} color={colors.primaryBlue} />
                    <Text style={styles.meta}>{dateLabel}</Text>
                  </View>
                ) : null}
              </View>
            </Card>
          </Pressable>
        );
      })}
    </Screen>
  );
};

const styles = StyleSheet.create({
  historyHero: {
    minHeight: 128,
    borderRadius: 30,
    padding: spacing.lg,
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
    width: 64,
    height: 64,
    borderRadius: 24,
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
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "900",
  },
  heroText: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  historyCard: {
    gap: spacing.lg,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  titleBlock: {
    flex: 1,
    gap: 5,
  },
  title: {
    color: colors.text,
    fontSize: 19,
    lineHeight: 25,
    fontWeight: "900",
  },
  category: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  metaGrid: {
    gap: spacing.sm,
  },
  metaPill: {
    minHeight: 42,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.blueSoft,
    borderWidth: 1,
    borderColor: "rgba(10,46,107,0.08)",
  },
  meta: {
    ...secondaryItalic,
    flex: 1,
    color: colors.mutedText,
    fontWeight: "700",
  },
  loading: {
    color: colors.primary,
    fontWeight: "800",
  },
  error: {
    color: colors.danger,
    fontWeight: "700",
  },
  pressed: {
    opacity: 0.84,
    transform: [{ scale: 0.997 }],
  },
});



