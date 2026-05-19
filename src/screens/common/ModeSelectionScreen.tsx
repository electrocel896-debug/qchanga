import { MaterialCommunityIcons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { CommonActions, useNavigation } from "@react-navigation/native";
import { useState } from "react";
import { Modal, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { NotificationBell } from "@/components/NotificationBell";
import { AppBackground } from "@/components/ui/AppBackground";
import { PremiumDialog } from "@/components/ui/PremiumDialog";
import { useAuth } from "@/hooks/useAuth";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { cardFloating, glassSurface, webPremiumShadow, webStrongShadow } from "@/theme/premium";
import { AppModeNavigationProp } from "@/types/navigation";
import { debugError, debugLog } from "@/utils/debug";

const noTranslateProps = { className: "notranslate", translate: "no" } as any;
const isWeb = Platform.OS === "web";
const isIOS = Platform.OS === "ios";

export const ModeSelectionScreen = () => {
  const navigation = useNavigation<AppModeNavigationProp>();
  const insets = useSafeAreaInsets();
  const { profile, firebaseUser, refreshProfile } = useAuth();
  const [showDisclaimer, setShowDisclaimer] = useState(true);
  const [showHelp, setShowHelp] = useState(false);
  const [showWorkerVerificationPrompt, setShowWorkerVerificationPrompt] = useState(false);
  const workerCanApply = profile?.verificationStatus === "approved" && profile.canWork && profile.isIdentityVerified;
  const workerVerificationMessage =
    "Para postularte a una changa necesitás completar tu perfil y enviar tu verificación. Te vamos a pedir DNI, fecha de nacimiento, fotos del DNI, una selfie y tu consentimiento de revisión.";
  const workerJobsDestination = {
    root: "WorkerFlow",
    screen: "AvailableJobs",
  } as const;

  const selectRole = async (role: "client" | "worker") => {
    if (!profile?.id) {
      return;
    }

    if (profile.role !== role) {
      await userService.updateRole(profile.id, role);
      await refreshProfile(profile.id);
    }

    if (role === "worker" && !workerCanApply) {
      setShowWorkerVerificationPrompt(true);
      return;
    }

    if (role === "client") {
      navigation.navigate("ClientFlow", { screen: "CreateJob" });
      return;
    }

    navigation.navigate("WorkerFlow", { screen: "AvailableJobs" });
  };

  const navigateToWorkerJobs = async () => {
    debugLog("modeSelection", "postularse pressed", {
      platform: Platform.OS,
      userId: profile?.id ?? null,
      currentRole: profile?.role ?? null,
      workerCanApply,
    });
    debugLog("modeSelection", "ruta destino", workerJobsDestination);

    try {
      if (!profile?.id) {
        debugLog("modeSelection", "resultado navegación", {
          status: "blocked",
          reason: "missing-profile-id",
        });
        return;
      }

      if (profile.role !== "worker") {
        await userService.updateRole(profile.id, "worker");
        await refreshProfile(profile.id);
      }

      if (!workerCanApply) {
        setShowWorkerVerificationPrompt(true);
        debugLog("modeSelection", "resultado navegación", {
          status: "blocked",
          reason: "worker-verification-required",
        });
        return;
      }

      navigation.dispatch(
        CommonActions.navigate({
          name: workerJobsDestination.root,
          params: { screen: workerJobsDestination.screen },
        }),
      );
      debugLog("modeSelection", "resultado navegación", {
        status: "dispatched",
        destination: workerJobsDestination,
      });
    } catch (error) {
      debugError("modeSelection", "resultado navegación", error, {
        status: "failed",
        destination: workerJobsDestination,
      });
    }
  };

  const navigateToProfile = () => {
    if (profile?.canHire) {
      navigation.navigate("ClientFlow", { screen: "Profile" });
      return;
    }

    navigation.navigate("WorkerFlow", { screen: "Profile" });
  };

  const navigateToMyJobs = async () => {
    if (!profile?.id) {
      return;
    }

    if (profile.role === "worker") {
      navigation.navigate("WorkerFlow", { screen: "AssignedJobs" });
      return;
    }

    if (profile.role !== "client") {
      await userService.updateRole(profile.id, "client");
      await refreshProfile(profile.id);
    }

    navigation.navigate("ClientFlow", { screen: "MyJobs" });
  };

  const profileName =
    profile && profile.id === firebaseUser?.uid && profile.fullName?.trim()
      ? profile.fullName.trim()
      : "";
  const mobileTopSpacing = Math.max(
    isIOS ? 8 : insets.top + 44,
    isIOS ? 8 : 82,
  );
  const Container = isWeb ? View : ScrollView;
  const content = (
    <View style={styles.background}>
      <AppBackground />

      <Container
        {...(isWeb
          ? { style: styles.containerWeb }
          : {
              style: styles.mobileScroll,
              contentContainerStyle: [
                styles.scrollContent,
                {
                  paddingTop: mobileTopSpacing,
                },
              ],
              keyboardShouldPersistTaps: "handled" as const,
              bounces: !isIOS,
              alwaysBounceVertical: !isIOS,
              overScrollMode: isIOS ? ("never" as const) : ("auto" as const),
              contentInsetAdjustmentBehavior: isIOS ? ("never" as const) : ("automatic" as const),
              automaticallyAdjustContentInsets: !isIOS,
              scrollIndicatorInsets: isIOS ? { top: 0 } : undefined,
            })}
      >
        <View style={[styles.shell, isWeb && styles.shellWeb, isWeb && glassSurface]}>
          <View style={[styles.header, !isWeb && styles.headerMobileDepth, glassSurface]}>
            <View style={styles.headerText}>
              <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.greeting} numberOfLines={1}>
                {profileName ? (
                  <>
                    ¡Hola, <Text style={styles.greetingName}>{profileName}!</Text>
                  </>
                ) : (
                  "¡Hola!"
                )}
              </Text>
              <View style={styles.headerRow}>
                <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.headerTitle}>
                  Elegí qué querés hacer
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Abrir ayuda"
                  onPress={() => setShowHelp(true)}
                  style={({ pressed }) => [styles.helpButton, glassSurface, pressed && styles.buttonPressed]}
                >
                  <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.helpButtonText}>
                    ?
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>

          <View style={[styles.accountCard, glassSurface, webPremiumShadow]}>
            <View style={styles.cardContent}>
              <View style={styles.cardTextContent}>
                <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.accountTitle}>
                  Q´CHANGA
                </Text>
                <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.accountCopy}>
                  Tu punto de inicio
                </Text>
                <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.accountHint}>
                  Elegí una acción para continuar
                </Text>
              </View>
              <NotificationBell />
            </View>
          </View>

          <View style={[styles.actionsGrid, isWeb && styles.actionsRowWeb]}>
            <View style={[styles.clientCard, glassSurface, isWeb && styles.actionCardWeb, isWeb && styles.clientCardWebDepth]}>
              <View style={styles.clientIcon}>
                <MaterialCommunityIcons name="bullhorn-outline" size={isWeb ? 21 : 22} color="#FFFFFF" />
              </View>
              <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.cardTitle}>
                Necesito una changa
              </Text>
              <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.cardDescription}>
                Publicá lo que necesitás resolver
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void selectRole("client")}
                style={({ pressed }) => [styles.clientButton, pressed && styles.buttonPressed]}
              >
                <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.primaryButtonText}>
                  Solicitar
                </Text>
              </Pressable>
            </View>

            <View style={[styles.workerCard, glassSurface, isWeb && styles.actionCardWeb, isWeb && styles.workerCardWebDepth]}>
              <View style={styles.workerIcon}>
                <MaterialCommunityIcons name="toolbox" size={isWeb ? 23 : 24} color="#FFFFFF" />
              </View>
              <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.cardTitle}>
                Quiero changuear
              </Text>
              <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.cardDescription}>
                Buscá changas disponibles
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void navigateToWorkerJobs()}
                style={({ pressed }) => [styles.workerButton, pressed && styles.buttonPressed]}
              >
                <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.primaryButtonText}>
                  Postularse
                </Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.quickAccessSection}>
            <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.quickAccessTitle}>
              Acceso rápido
            </Text>
            <View style={[styles.quickAccessGrid, isWeb && styles.quickAccessGridWeb]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => void navigateToMyJobs()}
                style={({ pressed }) => [
                  styles.quickAccessCard,
                  !isWeb && styles.myJobsQuickAccessCardMobile,
                  glassSurface,
                  isWeb && styles.quickAccessCardWeb,
                  pressed && styles.buttonPressed,
                ]}
              >
                <MaterialCommunityIcons name="clipboard-text-outline" size={20} color="#FF8C00" />
                <View style={styles.quickAccessTextGroup}>
                  <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.quickAccessText}>
                    Mis changas
                  </Text>
                  <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.quickAccessHint}>
                    Gestioná tus tareas
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={navigateToProfile}
                style={({ pressed }) => [
                  styles.quickAccessCard,
                  glassSurface,
                  !isWeb && styles.profileQuickAccessCardMobile,
                  isWeb && styles.quickAccessCardWeb,
                  pressed && styles.buttonPressed,
                ]}
              >
                <MaterialCommunityIcons name="account-circle-outline" size={20} color="#5B3DF5" />
                <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.quickAccessText}>
                  Perfil
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Container>

      <InfoModal visible={showHelp} onClose={() => setShowHelp(false)} />
      <PremiumDialog
        visible={showWorkerVerificationPrompt}
        title="Perfil no verificado"
        message={workerVerificationMessage}
        confirmLabel="Completar perfil"
        cancelLabel="Cancelar"
        visualVariant="green"
        onClose={() => setShowWorkerVerificationPrompt(false)}
        onConfirm={() => navigation.navigate("WorkerFlow", { screen: "WorkerVerification" })}
      />
      <DisclaimerModal visible={showDisclaimer} onClose={() => setShowDisclaimer(false)} />
    </View>
  );

  return (
    isIOS ? (
      <View {...noTranslateProps} style={styles.iosRoot}>
        <StatusBar style="dark" translucent backgroundColor="transparent" />
        <View pointerEvents="none" style={styles.iosCleanTopBackground} />
        <SafeAreaView style={styles.safeAreaTransparent}>{content}</SafeAreaView>
      </View>
    ) : (
      <SafeAreaView {...noTranslateProps} style={styles.safeArea}>{content}</SafeAreaView>
    )
  );
};

const InfoModal = ({ visible, onClose }: { visible: boolean; onClose: () => void }) => (
  <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
    <Pressable style={styles.modalBackdrop} onPress={onClose}>
      <Pressable style={[styles.modalCard, styles.helpModalCard, glassSurface]} onPress={(event) => event.stopPropagation()}>
        <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.modalTitle}>
          ¿Qué es Q´CHANGA?
        </Text>
        <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.modalText}>
          Q´CHANGA es una app para conectar personas que necesitan resolver changas con quienes están dispuestos a realizarlas.
        </Text>
        <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.modalSubtitle}>
          Cómo usarla:
        </Text>
        <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.modalText}>
          Publicás una changa y elegís quién la realiza.
        </Text>
        <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.modalSectionTitle}>
          Modo changador:
        </Text>
        <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.modalText}>
          Buscás changas disponibles y te postulás.
        </Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.modalButton, pressed && styles.buttonPressed]}>
          <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.modalButtonText}>
            Entendido
          </Text>
        </Pressable>
      </Pressable>
    </Pressable>
  </Modal>
);

const DisclaimerModal = ({ visible, onClose }: { visible: boolean; onClose: () => void }) => (
  <Modal transparent visible={visible} animationType="fade" onRequestClose={() => undefined}>
    <View style={styles.modalBackdrop}>
      <View style={[styles.modalCard, styles.disclaimerModalCard]}>
        <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.modalTitle}>
          Antes de continuar
        </Text>
        <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.modalText}>
          Q´CHANGA es una aplicación destinada a conectar personas que necesitan realizar changas con personas dispuestas a realizarlas.
          {"\n\n"}
          La app utiliza un sistema automático de tiempo para mostrar un valor sugerido de changueo según el tiempo transcurrido durante la changa.
          {"\n\n"}
          Los valores mostrados son estimativos y funcionan únicamente como referencia entre las partes.
          {"\n\n"}
          Q´CHANGA no establece obligaciones de pago entre usuarios ni participa en acuerdos particulares realizados entre las partes.
          {"\n\n"}
          Al utilizar Q´CHANGA, solicitantes y changadores aceptan los términos y condiciones de uso de la plataforma.
        </Text>
        <Pressable accessibilityRole="button" onPress={onClose} style={({ pressed }) => [styles.modalButton, pressed && styles.buttonPressed]}>
          <Text {...noTranslateProps} accessibilityLanguage="es-AR" style={styles.modalButtonText}>
            Aceptar y continuar
          </Text>
        </Pressable>
      </View>
    </View>
  </Modal>
);

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#F8FAFF",
  },
  safeAreaTransparent: {
    flex: 1,
    backgroundColor: "transparent",
  },
  iosRoot: {
    flex: 1,
    backgroundColor: "#F8FAFF",
  },
  iosCleanTopBackground: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#F8FAFF",
  },
  background: {
    flex: 1,
    minHeight: "100%",
    backgroundColor: "#F8FAFF",
    overflow: "hidden",
  },
  backgroundWash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#FFFFFF",
    opacity: 0.38,
  },
  orangeGlowTop: {
    position: "absolute",
    width: isWeb ? 500 : 280,
    height: isWeb ? 500 : 280,
    borderRadius: isWeb ? 250 : 140,
    backgroundColor: "rgba(255,140,0,0.22)",
    top: isWeb ? -160 : -92,
    right: isWeb ? "18%" : -88,
  },
  violetGlowTop: {
    position: "absolute",
    width: isWeb ? 520 : 300,
    height: isWeb ? 520 : 300,
    borderRadius: isWeb ? 260 : 150,
    backgroundColor: "rgba(91,61,245,0.20)",
    top: isWeb ? -120 : 72,
    right: isWeb ? "6%" : -130,
  },
  blueGlowBottom: {
    position: "absolute",
    width: isWeb ? 560 : 320,
    height: isWeb ? 560 : 320,
    borderRadius: isWeb ? 280 : 160,
    backgroundColor: "rgba(37,99,255,0.14)",
    bottom: isWeb ? -220 : -140,
    left: isWeb ? "16%" : -130,
  },
  orangeWave: {
    position: "absolute",
    left: -80,
    right: -80,
    bottom: -112,
    height: 210,
    borderTopLeftRadius: 260,
    borderTopRightRadius: 260,
    backgroundColor: "rgba(255,140,0,0.08)",
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  mobileScroll: {
    flex: 1,
    backgroundColor: "transparent",
  },
  containerWeb: {
    flex: 1,
    minHeight: "100vh" as unknown as number,
    justifyContent: "center",
    paddingVertical: 18,
    paddingHorizontal: 24,
  },
  shell: {
    width: "100%",
    maxWidth: 430,
    alignSelf: "center",
    paddingHorizontal: 12,
    gap: 10,
  },
  shellWeb: {
    maxWidth: 860,
    borderRadius: 24,
    padding: 18,
    backgroundColor: "rgba(255,255,255,0.46)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.82)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.24,
    shadowRadius: 38,
    shadowOffset: { width: 0, height: 24 },
    elevation: 10,
  },
  header: {
    ...cardFloating,
    minHeight: isWeb ? 86 : 84,
    borderRadius: isWeb ? 22 : 20,
    paddingHorizontal: isWeb ? 18 : 14,
    paddingVertical: isWeb ? 14 : 12,
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.86)",
  },
  headerMobileDepth: {
    shadowColor: "#123B7A",
    shadowOpacity: 0.26,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 14 },
    elevation: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.94)",
  },
  headerText: {
    gap: 4,
  },
  greeting: {
    color: colors.primary,
    fontSize: isWeb ? 21 : 20,
    lineHeight: isWeb ? 26 : 24,
    fontWeight: "900",
  },
  greetingName: {
    color: "#5B3DF5",
    textShadowColor: "rgba(91,61,245,0.22)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 8,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  headerTitle: {
    flex: 1,
    color: colors.mutedText,
    fontSize: isWeb ? 16 : 15,
    lineHeight: isWeb ? 21 : 20,
    fontWeight: "800",
    fontStyle: "italic",
  },
  helpButton: {
    width: isWeb ? 40 : 44,
    height: isWeb ? 40 : 44,
    borderRadius: isWeb ? 14 : 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.82)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.90)",
    shadowColor: "#123B7A",
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
  },
  helpButtonText: {
    color: colors.primary,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "900",
  },
  accountCard: {
    ...cardFloating,
    borderRadius: isWeb ? 20 : 18,
    paddingHorizontal: isWeb ? 16 : 14,
    paddingVertical: isWeb ? 13 : 12,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.88)",
  },
  cardContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  cardTextContent: {
    flex: 1,
    gap: 2,
  },
  accountTitle: {
    color: colors.primary,
    fontSize: isWeb ? 20 : 19,
    lineHeight: 24,
    fontWeight: "900",
  },
  accountCopy: {
    color: colors.mutedText,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "800",
    fontStyle: "italic",
  },
  accountHint: {
    color: colors.mutedText,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    fontStyle: "italic",
  },
  actionsGrid: {
    gap: 10,
  },
  actionsRowWeb: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  clientCard: {
    ...cardFloating,
    flex: 1,
    minHeight: isWeb ? 170 : 156,
    borderRadius: isWeb ? 20 : 18,
    padding: isWeb ? 16 : 14,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1.5,
    borderColor: "rgba(255,140,0,0.32)",
    shadowColor: "#FF8C00",
    shadowOpacity: 0.42,
    shadowRadius: 58,
    shadowOffset: { width: 0, height: 26 },
    elevation: 22,
  },
  workerCard: {
    ...cardFloating,
    flex: 1,
    minHeight: isWeb ? 170 : 156,
    borderRadius: isWeb ? 20 : 18,
    padding: isWeb ? 16 : 14,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1.5,
    borderColor: "rgba(91,61,245,0.32)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.42,
    shadowRadius: 58,
    shadowOffset: { width: 0, height: 26 },
    elevation: 22,
  },
  actionCardWeb: {
    minHeight: 176,
  },
  clientCardWebDepth: {
    ...webStrongShadow,
    boxShadow: "0 34px 92px rgba(255, 140, 0, 0.34), 0 16px 38px rgba(15, 23, 42, 0.18), 0 0 54px rgba(255, 140, 0, 0.16)",
    filter: "drop-shadow(0 18px 26px rgba(255, 140, 0, 0.16))",
  } as any,
  workerCardWebDepth: {
    ...webStrongShadow,
    boxShadow: "0 34px 92px rgba(91, 61, 245, 0.36), 0 16px 38px rgba(15, 23, 42, 0.18), 0 0 54px rgba(91, 61, 245, 0.16)",
    filter: "drop-shadow(0 18px 26px rgba(91, 61, 245, 0.18))",
  } as any,
  clientIcon: {
    width: isWeb ? 44 : 46,
    height: isWeb ? 44 : 46,
    borderRadius: isWeb ? 15 : 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FF8C00",
    marginBottom: 10,
    shadowColor: "#FF8C00",
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  workerIcon: {
    width: isWeb ? 44 : 46,
    height: isWeb ? 44 : 46,
    borderRadius: isWeb ? 15 : 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#5B3DF5",
    marginBottom: 10,
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.26,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  cardTitle: {
    color: colors.primary,
    fontSize: isWeb ? 18 : 18,
    lineHeight: 23,
    fontWeight: "900",
  },
  cardDescription: {
    marginTop: 4,
    color: colors.mutedText,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
    fontStyle: "italic",
  },
  clientButton: {
    minHeight: isWeb ? 44 : 46,
    marginTop: 14,
    borderRadius: 14,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FF8C00",
    shadowColor: "#FF8C00",
    shadowOpacity: 0.34,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  workerButton: {
    minHeight: isWeb ? 44 : 46,
    marginTop: 14,
    borderRadius: 14,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#5B3DF5",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.34,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
  primaryButtonText: {
    width: "100%",
    flexShrink: 1,
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "900",
    textAlign: "center",
  },
  quickAccessSection: {
    gap: 6,
  },
  quickAccessGrid: {
    gap: isWeb ? 8 : 12,
  },
  quickAccessGridWeb: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  quickAccessTitle: {
    color: colors.primary,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "900",
  },
  quickAccessCard: {
    ...cardFloating,
    minHeight: isWeb ? 44 : 48,
    borderRadius: 14,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.92)",
    shadowOpacity: 0.2,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
  myJobsQuickAccessCardMobile: {
    minHeight: 58,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
    shadowOpacity: 0.24,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  profileQuickAccessCardMobile: {
    minHeight: 48,
    marginTop: 2,
  },
  quickAccessTextGroup: {
    flex: 1,
    gap: 2,
  },
  quickAccessCardWeb: {
    minWidth: 190,
    flex: 1,
  },
  quickAccessText: {
    color: colors.primary,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "900",
  },
  quickAccessHint: {
    color: colors.mutedText,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "700",
    fontStyle: "italic",
  },
  buttonPressed: {
    opacity: 0.86,
    transform: [{ scale: 0.99 }],
  },
  modalBackdrop: {
    flex: 1,
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(6,26,61,0.24)",
  },
  modalCard: {
    width: "100%",
    maxWidth: 460,
    borderRadius: 30,
    padding: 24,
    backgroundColor: "#F6E7D2",
    borderWidth: 1,
    borderColor: "rgba(255,145,0,0.28)",
    shadowColor: "#C77718",
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 18 },
    elevation: 14,
    ...webPremiumShadow,
    boxShadow: "0 20px 46px rgba(199,119,24,0.16), 0 10px 24px rgba(15,23,42,0.08), inset 0 0 42px rgba(255,255,255,0.34), inset 0 -26px 46px rgba(239,214,178,0.46)",
  },
  disclaimerModalCard: {
    backgroundColor: "#F6E7D2",
    borderColor: "rgba(255,145,0,0.28)",
    shadowColor: "#C77718",
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 18 },
    elevation: 14,
    boxShadow: "0 20px 46px rgba(199,119,24,0.16), 0 10px 24px rgba(15,23,42,0.08), inset 0 0 42px rgba(255,255,255,0.34), inset 0 -26px 46px rgba(239,214,178,0.46)",
  },
  helpModalCard: {
    backgroundColor: "#F6E7D2",
    borderColor: "rgba(255,145,0,0.28)",
    shadowColor: "#C77718",
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 18 },
    elevation: 14,
    boxShadow: "0 20px 46px rgba(199,119,24,0.16), 0 10px 24px rgba(15,23,42,0.08), inset 0 0 42px rgba(255,255,255,0.34), inset 0 -26px 46px rgba(239,214,178,0.46)",
  },
  modalTitle: {
    color: colors.primary,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "900",
  },
  modalSubtitle: {
    marginTop: 18,
    color: colors.primary,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "900",
  },
  modalSectionTitle: {
    marginTop: 12,
    color: "#5B3DF5",
    fontSize: 15,
    lineHeight: 21,
    fontWeight: "900",
  },
  modalText: {
    marginTop: 12,
    color: "#4B5563",
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "600",
  },
  modalButton: {
    minHeight: 52,
    marginTop: 24,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FF8C00",
    shadowColor: "#FF8C00",
    shadowOpacity: 0.26,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
  },
  modalButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "900",
  },
});
