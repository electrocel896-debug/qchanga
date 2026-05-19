import { useNavigation } from "@react-navigation/native";
import { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { OpenJobsList } from "@/screens/worker/OpenJobsList";
import { jobService } from "@/services/jobService";
import { colors } from "@/theme/colors";
import { webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Job } from "@/types/entities";
import { WorkerStackScreenProps } from "@/types/navigation";

const CURRENT_JOB_STATUSES = ["in_progress", "assigned"] as const;

const getCurrentJob = (jobs: Job[]) => {
  for (const status of CURRENT_JOB_STATUSES) {
    const match = jobs.find((job) => job.status === status);

    if (match) {
      return match;
    }
  }

  return null;
};

export const WorkerHomeScreen = () => {
  const navigation = useNavigation<WorkerStackScreenProps<"WorkerHome">["navigation"]>();
  const { profile } = useAuth();
  const [currentJobs, setCurrentJobs] = useState<Job[]>([]);

  const loadCurrentJobs = useCallback(async () => {
    if (!profile?.id) {
      setCurrentJobs([]);
      return;
    }

    try {
      const nextJobs = await jobService.listJobsBySelectedWorker(profile.id);
      setCurrentJobs(nextJobs);
    } catch {
      setCurrentJobs([]);
    }
  }, [profile?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadCurrentJobs();
      return undefined;
    }, [loadCurrentJobs]),
  );

  const currentJob = getCurrentJob(currentJobs);

  return (
    <Screen
      title="Inicio changero"
      subtitle="Resumen de oportunidades para postularte."
      contentMaxWidth={860}
      compactMobile
      denseMobile
    >
      {currentJob ? (
        <Card style={styles.currentJobCard}>
          <Text style={styles.cardEyebrow}>Changa actual</Text>
          <Text style={styles.currentTitle}>{currentJob.title}</Text>
          <Button
            title="Ver detalle"
            variant="secondary"
            compact
            onPress={() => navigation.navigate("WorkerJobDetail", { jobId: currentJob.id })}
          />
        </Card>
      ) : null}
      <View style={styles.actionGrid}>
        <Card style={styles.actionCard}>
          <Text style={styles.cardEyebrow}>Mis changas</Text>
          <Text style={styles.actionTitle}>Actuales e historial</Text>
          <Text style={styles.actionText}>Revisá asignadas, en curso, finalizadas y pagadas.</Text>
          <Button title="Ver mis changas" variant="secondary" compact onPress={() => navigation.navigate("AssignedJobs")} />
        </Card>
        <Card style={styles.actionCard}>
          <Text style={styles.cardEyebrow}>Postulaciones</Text>
          <Text style={styles.actionTitle}>Seguimiento</Text>
          <Text style={styles.actionText}>Revisá el estado de cada postulación enviada.</Text>
          <Button title="Ver mis postulaciones" variant="secondary" compact onPress={() => navigation.navigate("MyApplications")} />
        </Card>
        <Card style={styles.actionCard}>
          <Text style={styles.cardEyebrow}>Radar</Text>
          <Text style={styles.actionTitle}>Cerca tuyo</Text>
          <Text style={styles.actionText}>Explorá oportunidades disponibles por ubicación.</Text>
          <Button title="Abrir radar" variant="secondary" compact onPress={() => navigation.navigate("JobRadar")} />
        </Card>
      </View>
      <OpenJobsList />
    </Screen>
  );
};

const styles = StyleSheet.create({
  actionGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  actionCard: {
    flex: 1,
    minWidth: 250,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
    borderTopWidth: 4,
    borderTopColor: colors.violetSoft,
  },
  currentJobCard: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
    borderTopWidth: 4,
    borderTopColor: colors.accent,
  },
  cardEyebrow: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  currentTitle: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: "900",
  },
  actionTitle: {
    color: colors.primary,
    fontSize: 17,
    fontWeight: "900",
  },
  actionText: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
});



