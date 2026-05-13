import { useCallback, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { NavigationProp, ParamListBase, useFocusEffect, useNavigation } from "@react-navigation/native";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Screen } from "@/components/ui/Screen";
import { getApplicationStatusLabel } from "@/constants/job";
import { useAuth } from "@/hooks/useAuth";
import { applicationService } from "@/services/applicationService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { JobApplication } from "@/types/entities";

export const MyApplicationsScreen = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { profile } = useAuth();
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadApplications = useCallback(async () => {
    setLoading(true);

    if (!profile?.id) {
      setApplications([]);
      setLoading(false);
      return;
    }

    try {
      setError(null);
      const nextApplications = await applicationService.listByWorker(profile.id);
      setApplications(nextApplications);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudieron cargar tus postulaciones.");
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadApplications();
      return undefined;
    }, [loadApplications]),
  );

  return (
    <Screen title="Mis postulaciones" subtitle="Hace seguimiento del estado de cada postulacion." contentMaxWidth={760} compactMobile denseMobile>
      {loading ? <Text>Cargando postulaciones...</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && applications.length === 0 ? (
        <EmptyState
          title="Sin postulaciones"
          description="Cuando te postules a una changa, aparecera en esta lista."
        />
      ) : null}
      {applications.map((application) => (
        <Pressable
          key={application.id}
          onPress={() => navigation.navigate("WorkerJobDetail", { jobId: application.jobId })}
        >
          <Card style={styles.applicationCard}>
            <Text style={styles.title}>Changa: {application.jobId}</Text>
            <Text style={styles.status}>Estado: {getApplicationStatusLabel(application.status)}</Text>
            <Text style={styles.meta}>El chat se habilita si el solicitante acepta tu postulación.</Text>
            <View>
              <Text style={styles.meta}>Creada: {application.createdAt ?? "Sin fecha"}</Text>
            </View>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
};

const styles = StyleSheet.create({
  title: {
    color: colors.text,
    fontSize: Platform.OS === "web" ? 16 : 15,
    lineHeight: Platform.OS === "web" ? 21 : 20,
    fontWeight: "800",
  },
  status: {
    color: colors.primary,
    fontWeight: "600",
  },
  meta: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 13,
    lineHeight: 18,
  },
  message: {
    ...secondaryItalic,
    color: colors.text,
  },
  error: {
    color: colors.danger,
    marginBottom: spacing.sm,
  },
  applicationCard: {
    paddingHorizontal: Platform.OS === "web" ? 16 : 14,
    paddingVertical: Platform.OS === "web" ? 12 : 11,
    gap: 7,
  },
});



