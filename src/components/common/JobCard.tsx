import { Platform, StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getCategoryLabel } from "@/constants/categories";
import { getJobStatusLabel } from "@/constants/job";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Job } from "@/types/entities";

type Props = {
  job: Job;
};

export const JobCard = ({ job }: Props) => {
  const locationLabel = [job.address, job.city].filter(Boolean).join(", ");
  const pricingLabel =
    job.estimatedTotal !== null
      ? `Total estimado: $${job.estimatedTotal}`
      : job.fixedPrice !== null
      ? `Precio fijo: $${job.fixedPrice}`
      : job.hourlyRate !== null
        ? `Por hora: $${job.hourlyRate}`
        : "Precio a coordinar";

  return (
    <Card elevation="strong" style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.title}>{job.title}</Text>
        <StatusBadge status={getJobStatusLabel(job.status, job.paymentStatus, job)} />
      </View>
      <Text style={styles.meta}>{job.categoryLabel ?? getCategoryLabel(job.category)}</Text>
      <View style={styles.metaGrid}>
        {locationLabel ? <Text style={styles.metaSecondary}>Ubicación: {locationLabel}</Text> : null}
        <Text style={styles.metaSecondary}>{job.city} | {job.paymentMethod}</Text>
        <Text style={styles.metaSecondary}>{pricingLabel}</Text>
      </View>
      {job.hourlyRate !== null && job.estimatedHours !== null ? (
        <Text style={styles.metaSecondary}>
          ${job.hourlyRate}/h x {job.estimatedHours} h
        </Text>
      ) : null}
      <Text style={styles.description}>{job.description}</Text>
    </Card>
  );
};

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: Platform.OS === "web" ? 16 : 14,
    paddingVertical: Platform.OS === "web" ? 14 : 12,
    gap: Platform.OS === "web" ? 8 : 7,
    borderTopWidth: 4,
    borderTopColor: colors.accent,
    borderColor: "rgba(255,140,0,0.28)",
    shadowColor: "#FF8C00",
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
  },
  title: {
    flex: 1,
    fontWeight: "900",
    color: colors.text,
    fontSize: Platform.OS === "web" ? 17 : 16,
    lineHeight: Platform.OS === "web" ? 22 : 21,
  },
  meta: {
    color: "#FF8C00",
    fontWeight: "900",
    textTransform: "uppercase",
  },
  metaGrid: {
    gap: 4,
  },
  metaSecondary: {
    ...secondaryItalic,
    color: "#64748B",
    fontWeight: "700",
  },
  description: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 13,
    lineHeight: 18,
  },
});



