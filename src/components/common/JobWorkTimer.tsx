import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import {
  calculateJobTotal,
  calculateWorkedMinutes,
  getElapsedTimeLabel,
  getJobStatusLabel,
} from "@/constants/job";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { Job } from "@/types/entities";

type Props = {
  job: Job;
};

export const JobWorkTimer = ({ job }: Props) => {
  const [now, setNow] = useState(() => new Date());
  const shouldTick = job.status === "in_progress" && Boolean(job.startedAt);

  useEffect(() => {
    if (!shouldTick) {
      return undefined;
    }

    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, [shouldTick]);

  const summary = useMemo(() => {
    const endedAt = job.completedAt ?? now;
    const workedMinutes =
      job.status === "completed" && job.workedMinutes !== null
        ? job.workedMinutes
        : calculateWorkedMinutes(job.startedAt, endedAt);
    const total =
      job.status === "completed" && job.finalTotal !== null
        ? job.finalTotal
        : calculateJobTotal(job.hourlyRate, workedMinutes);

    return {
      elapsed: getElapsedTimeLabel(job.startedAt, endedAt),
      workedMinutes,
      total,
    };
  }, [job.completedAt, job.finalTotal, job.hourlyRate, job.startedAt, job.status, job.workedMinutes, now]);

  return (
    <View style={styles.container}>
      <Text style={styles.status}>Estado: {getJobStatusLabel(job.status, job.paymentStatus, job)}</Text>
      {job.startedAt ? (
        <>
          <Text style={styles.item}>Duración: {summary.elapsed}</Text>
          {job.status === "completed" ? (
            <Text style={styles.item}>Total final: ${summary.total}</Text>
          ) : (
            <Text style={styles.item}>Total acumulado estimado: ${summary.total}</Text>
          )}
          <Text style={styles.note}>Base mínima: $6.000 desde los 30 minutos.</Text>
        </>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing.md,
    backgroundColor: colors.background,
  },
  status: {
    color: colors.primary,
    fontWeight: "700",
  },
  item: {
    color: colors.text,
    fontWeight: "500",
  },
  note: {
    color: colors.mutedText,
    fontSize: 12,
    fontWeight: "600",
  },
});



