import AsyncStorage from "@react-native-async-storage/async-storage";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useState } from "react";
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { AuthStackParamList } from "@/types/navigation";

const TERMS_VERSION = "1.1";
const PRIVACY_VERSION = "1.0";
const LEGAL_STORAGE_KEY = "Q´CHANGA_APP_LEGAL_ACCEPTANCE";

const termsSections = [
  {
    title: "Naturaleza de la plataforma",
    intro:
      "Q´CHANGA es una plataforma digital destinada a conectar personas que necesitan resolver changas con personas dispuestas a realizarlas.",
    body:
      "Q´CHANGA actúa únicamente como intermediaria tecnológica entre usuarios. No es empleador, no crea relación laboral, no dirige la prestación del servicio y no garantiza resultados, pagos ni disponibilidad.",
  },
  {
    title: "Responsabilidad del usuario",
    intro:
      "Cada usuario es responsable por la información que publica, las postulaciones que realiza, los acuerdos que celebra, su conducta dentro de la app y el cumplimiento de lo pactado con otros usuarios.",
    body:
      "Los valores, horarios, formas de pago y condiciones particulares de cada changa son responsabilidad exclusiva de solicitantes y changadores.",
  },
  {
    title: "Conducta, moderación y uso prohibido",
    intro:
      "Está prohibido acosar, discriminar, amenazar, publicar contenido sexual o ilegal, realizar fraude, spam, engaños, suplantar identidad o intentar vulnerar la plataforma.",
    body:
      "Q´CHANGA puede moderar publicaciones, perfiles, reportes y chats de forma manual o automática, y podrá limitar, suspender o eliminar cuentas ante conductas sospechosas o abusivas.",
  },
  {
    title: "Pagos, costos y futuras funciones",
    intro:
      "La app puede mostrar importes estimados o referencias de tarifa solo con fines orientativos. El acuerdo final de cada changa corresponde a los usuarios.",
    body:
      "Q´CHANGA podrá incorporar pagos digitales, comisiones, cargos de servicio o integraciones financieras en futuras versiones, con condiciones adicionales cuando corresponda.",
  },
  {
    title: "Cuenta, seguridad y eliminación",
    intro:
      "Cada cuenta es personal e intransferible. El usuario debe mantener datos veraces y actualizados, y cuidar el acceso a su cuenta.",
    body:
      "El usuario puede solicitar la eliminación de su cuenta. Algunos datos podrán conservarse temporalmente por motivos legales, antifraude, seguridad, auditoría o prevención de abuso.",
  },
];

const privacySections = [
  {
    title: "Datos recopilados",
    intro:
      "Q´CHANGA puede recopilar nombre y apellido, teléfono, email, ubicación aproximada o GPS, DNI, selfie o fotografía de verificación, fotos cargadas, mensajes y chats, datos técnicos del dispositivo, notificaciones y registros de actividad.",
  },
  {
    title: "Finalidad del uso de datos",
    intro:
      "Los datos se utilizan para operar la plataforma, verificar identidad, prevenir fraude, mejorar la seguridad, moderar contenido, brindar soporte técnico y mejorar el servicio.",
  },
  {
    title: "Verificación de identidad",
    intro:
      "El DNI y la selfie se utilizan únicamente para validación, seguridad y prevención de fraude. Q´CHANGA puede usar sistemas automáticos y proveedores externos de verificación, y rechazar verificaciones sospechosas.",
  },
  {
    title: "Ubicación, chats y conservación",
    intro:
      "La ubicación puede usarse para mostrar changas cercanas y no se publica públicamente de forma abierta. Los chats pueden ser moderados automáticamente. Algunos datos pueden conservarse temporalmente por seguridad, auditoría, prevención de fraude o requerimientos legales.",
  },
  {
    title: "Eliminación de cuenta y datos",
    intro:
      "El usuario podrá solicitar la eliminación de su cuenta y datos desde la configuración de perfil o mediante soporte oficial de Q´CHANGA.",
  },
  {
    title: "Seguridad, menores y cambios",
    intro:
      "Q´CHANGA implementa medidas razonables de seguridad, aunque ningún sistema es completamente invulnerable. La plataforma no está orientada a menores de edad y la Política de Privacidad podrá actualizarse en futuras versiones.",
  },
];

const isCloseToBottom = ({ layoutMeasurement, contentOffset, contentSize }: NativeScrollEvent) => {
  const paddingToBottom = 20;
  return layoutMeasurement.height + contentOffset.y >= contentSize.height - paddingToBottom;
};

type Props = {
  route?: {
    params?: AuthStackParamList["Terms"];
  };
};

export const TermsScreen = ({ route }: Props) => {
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
  const { profile, refreshProfile } = useAuth();
  const fromRegister = route?.params?.fromRegister === true;
  const [reachedEnd, setReachedEnd] = useState(false);
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isCloseToBottom(nativeEvent)) {
      setReachedEnd(true);
    }
  };

  const handleContinue = async () => {
    if (!reachedEnd || !acceptedLegal) {
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    const legalAcceptedAt = new Date().toISOString();
    const acceptance = {
      termsAccepted: true,
      privacyAccepted: true,
      legalAcceptedAt,
      termsAcceptedAt: legalAcceptedAt,
      privacyAcceptedAt: legalAcceptedAt,
      termsVersion: TERMS_VERSION,
      privacyVersion: PRIVACY_VERSION,
    };

    try {
      if (fromRegister) {
        await AsyncStorage.setItem(LEGAL_STORAGE_KEY, JSON.stringify(acceptance));
        navigation.navigate("Register", { legalAccepted: true, legalAcceptedAt });
        return;
      }

      if (profile?.id) {
        await userService.acceptTerms(profile.id, TERMS_VERSION, PRIVACY_VERSION);
        await refreshProfile(profile.id);
        return;
      }

      await AsyncStorage.setItem(LEGAL_STORAGE_KEY, JSON.stringify(acceptance));

      if (navigation.canGoBack()) {
        navigation.goBack();
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "No se pudo guardar la aceptación.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Screen
      title="Condiciones legales de Q´CHANGA"
      subtitle="Términos y Privacidad"
      mobileTitle="Condiciones legales"
      mobileSubtitle="Q´CHANGA  Términos y Privacidad"
      scrollable={false}
      legalHeaderCompactMobile
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        <Text style={styles.updatedAtText}>Última actualización: Mayo 2026</Text>

        <Card>
          <View style={styles.section}>
            <Text style={styles.groupTitle}>Términos y Condiciones</Text>
            {termsSections.map((section) => (
              <View key={section.title} style={styles.legalBlock}>
                <Text style={styles.sectionTitle}>{section.title}</Text>
                <Text style={styles.text}>{section.intro}</Text>
                {section.body ? <Text style={styles.text}>{section.body}</Text> : null}
              </View>
            ))}
          </View>
        </Card>

        <Card>
          <View style={styles.section}>
            <Text style={styles.groupTitle}>Política de Privacidad</Text>
            {privacySections.map((section) => (
              <View key={section.title} style={styles.legalBlock}>
                <Text style={styles.sectionTitle}>{section.title}</Text>
                <Text style={styles.text}>{section.intro}</Text>
              </View>
            ))}
          </View>
        </Card>

        <Card>
          <View style={styles.acceptanceSection}>
            {!reachedEnd ? (
              <Text style={styles.helperText}>Leé las condiciones legales completas para poder aceptarlas.</Text>
            ) : null}
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: acceptedLegal, disabled: !reachedEnd }}
              disabled={!reachedEnd}
              onPress={() => setAcceptedLegal((current) => !current)}
              style={[styles.checkboxRow, !reachedEnd && styles.disabledRow]}
            >
              <View style={[styles.checkbox, acceptedLegal && styles.checkboxChecked]}>
                {acceptedLegal ? <Text style={styles.checkboxMark}>X</Text> : null}
              </View>
              <Text style={styles.checkboxText}>
                Declaro haber leído y aceptado las Condiciones Legales, Términos y Política de Privacidad de Q´CHANGA
              </Text>
            </Pressable>
            {saveError ? <Text style={styles.errorText}>{saveError}</Text> : null}
            <Button
              title={isSaving ? "Guardando..." : "Acepto y continuar"}
              onPress={() => void handleContinue()}
              disabled={!reachedEnd || !acceptedLegal || isSaving}
            />
            <Text style={styles.legalVersionText}>Versión legal v1.1</Text>
          </View>
        </Card>
      </ScrollView>
    </Screen>
  );
};

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: spacing.md,
    paddingBottom: spacing.xl,
  },
  section: {
    gap: spacing.md,
  },
  updatedAtText: {
    color: colors.mutedText,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  groupTitle: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  legalBlock: {
    gap: spacing.xs,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: "800",
  },
  text: {
    color: colors.text,
    lineHeight: 21,
  },
  acceptanceSection: {
    gap: spacing.md,
  },
  helperText: {
    color: colors.mutedText,
    fontWeight: "600",
  },
  checkboxRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  disabledRow: {
    opacity: 0.55,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  checkboxChecked: {
    backgroundColor: colors.primary,
  },
  checkboxMark: {
    color: colors.surface,
    fontSize: 14,
    fontWeight: "900",
  },
  checkboxText: {
    flex: 1,
    color: colors.text,
    fontWeight: "700",
    lineHeight: 20,
  },
  errorText: {
    color: colors.danger,
    fontWeight: "600",
  },
  legalVersionText: {
    color: colors.mutedText,
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
});
