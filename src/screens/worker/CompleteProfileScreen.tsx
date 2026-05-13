import { useNavigation } from "@react-navigation/native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { AppBackground } from "@/components/ui/AppBackground";
import { colors } from "@/theme/colors";
import { premiumFormContainer, webGradientBackground, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic, typography } from "@/theme/typography";
import { WorkerCompleteProfileNavigationProp } from "@/types/navigation";

const checklistItems = [
  { icon: "card-account-details-outline", label: "DNI" },
  { icon: "calendar-check-outline", label: "Fecha de nacimiento" },
  { icon: "camera-outline", label: "Frente y dorso del DNI" },
  { icon: "face-recognition", label: "Selfie de verificacion" },
  { icon: "shield-check-outline", label: "Consentimiento de revision" },
] as const;

export const CompleteProfileScreen = () => {
  const navigation = useNavigation<WorkerCompleteProfileNavigationProp>();
  const insets = useSafeAreaInsets();
  const isMobile = Platform.OS !== "web";
  const scrollInsets = isMobile
    ? {
        paddingTop: Math.max(insets.top + 32, Platform.OS === "ios" ? 72 : 64),
        paddingBottom: Math.max(insets.bottom + 32, 48),
      }
    : {
        paddingTop: 48,
        paddingBottom: 48,
      };

  return (
    <SafeAreaView style={[styles.safeArea, webGradientBackground]}>
      <AppBackground />
      <ScrollView
        contentContainerStyle={[styles.scrollContent, scrollInsets]}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
      >
        <View style={styles.content}>
          <View style={[styles.hero, webPremiumShadow]}>
            <View style={styles.heroTitleRow}>
              <TouchableOpacity
                accessibilityLabel="Volver"
                onPress={() => {
                  if (navigation.canGoBack()) {
                    navigation.goBack();
                  }
                }}
                style={styles.backButton}
              >
                <MaterialCommunityIcons name="chevron-left" size={30} color={colors.primary} />
              </TouchableOpacity>
              <View style={styles.heroIcon}>
                <MaterialCommunityIcons name="account-check-outline" size={34} color="#FFFFFF" />
              </View>
              <View style={styles.heroTitleSpacer} />
            </View>
            <Text style={styles.screenTitle}>Perfil incompleto</Text>
            <Text style={styles.subtitle}>
              Completa tus datos para activar tu perfil changero y acceder a más changas con mayor confianza en Q´CHANGA.
            </Text>
          </View>
          <Card style={styles.checklistCard}>
            <Text style={styles.title}>Debes completar tu perfil para poder usar la app</Text>
            <Text style={styles.copy}>
              Carga la informacion necesaria para enviar tu cuenta a revision. El proceso mantiene tu perfil mas seguro y profesional.
            </Text>
            <View style={styles.checklist}>
              {checklistItems.map((item) => (
                <View key={item.label} style={styles.checkItem}>
                  <View style={styles.checkIcon}>
                    <MaterialCommunityIcons name={item.icon} size={18} color={colors.accent} />
                  </View>
                  <Text style={styles.checkText}>{item.label}</Text>
                  <MaterialCommunityIcons name="check-circle" size={18} color={colors.success} />
                </View>
              ))}
            </View>
            <Button title="Completar perfil" compact onPress={() => navigation.navigate("WorkerVerification")} />
          </Card>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    paddingVertical: 0,
  },
  content: {
    ...premiumFormContainer,
    maxWidth: 620,
    paddingHorizontal: spacing.md,
    paddingVertical: 0,
    gap: spacing.sm,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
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
  hero: {
    borderRadius: 22,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    gap: 4,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.90)",
    backgroundColor: "rgba(255,255,255,0.88)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.26,
    shadowRadius: 38,
    shadowOffset: { width: 0, height: 18 },
    elevation: 14,
    overflow: "hidden",
  },
  heroTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  heroTitleSpacer: {
    width: 40,
    height: 40,
  },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.violetSoft,
    shadowColor: colors.violetSoft,
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: {
      width: 0,
      height: 10,
    },
  },
  screenTitle: {
    color: colors.primary,
    fontSize: typography.title + 1,
    fontWeight: "900",
    lineHeight: 32,
  },
  subtitle: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: typography.body - 2,
    lineHeight: 18,
    fontWeight: "600",
  },
  checklistCard: {
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  title: {
    color: colors.text,
    fontSize: typography.subtitle - 1,
    fontWeight: "800",
  },
  copy: {
    color: colors.mutedText,
    fontSize: 13,
    lineHeight: 18,
  },
  checklist: {
    gap: 7,
    marginVertical: 0,
  },
  checkItem: {
    minHeight: 38,
    borderRadius: 12,
    paddingHorizontal: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: "rgba(248,250,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.08)",
  },
  checkIcon: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.orangeSoft,
  },
  checkText: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
});



