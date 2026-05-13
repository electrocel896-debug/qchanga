import { MaterialCommunityIcons } from "@expo/vector-icons";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { AppBackground } from "@/components/ui/AppBackground";
import { useAuth } from "@/hooks/useAuth";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic, typography } from "@/theme/typography";
import { SharedProfileNavigationProp } from "@/types/navigation";

export const WorkerReviewStatusScreen = () => {
  const navigation = useNavigation<SharedProfileNavigationProp>();
  const { profile } = useAuth();
  const isRejected = profile?.verificationStatus === "rejected";

  return (
    <SafeAreaView style={styles.safeArea}>
      <AppBackground />
      <View style={styles.content}>
        <View style={styles.header}>
          <View style={styles.headerTitleRow}>
            <TouchableOpacity accessibilityLabel="Volver" onPress={() => navigation.goBack()} style={styles.backButton}>
              <MaterialCommunityIcons name="chevron-left" size={30} color={colors.primary} />
            </TouchableOpacity>
            <Text style={styles.screenTitle}>Cuenta en revision</Text>
          </View>
          <Text style={styles.subtitle}>Estamos revisando tu identidad.</Text>
        </View>
        <Card>
          <Text style={styles.title}>Tu identidad esta en revision. Te avisaremos cuando sea aprobada.</Text>
          <Text style={styles.copy}>Hasta entonces no vas a poder ver changas ni postularte.</Text>
          {isRejected ? (
            <Text style={styles.error}>
              Tu verificacion fue rechazada{profile?.rejectionReason ? `: ${profile.rejectionReason}` : "."}
            </Text>
          ) : null}
          <Button title="Editar verificacion" variant="secondary" onPress={() => navigation.navigate("WorkerVerification")} />
        </Card>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    width: "100%",
    padding: spacing.md,
    gap: spacing.md,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.10)",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 8,
  },
  header: {
    width: "100%",
    gap: spacing.xs,
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  screenTitle: {
    flex: 1,
    flexShrink: 1,
    flexWrap: "wrap",
    color: colors.text,
    fontSize: typography.title,
    fontWeight: "700",
  },
  subtitle: {
    ...secondaryItalic,
    width: "100%",
    flexShrink: 1,
    flexWrap: "wrap",
    color: colors.mutedText,
    fontSize: typography.caption,
  },
  title: {
    color: colors.text,
    fontWeight: "700",
  },
  copy: {
    ...secondaryItalic,
    color: colors.mutedText,
  },
  error: {
    color: colors.danger,
    fontWeight: "600",
  },
});


