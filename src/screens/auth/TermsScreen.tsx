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

const TERMS_VERSION = "v1.0";
const TERMS_STORAGE_KEY = "QUE_CHANGA_APP_TERMS_ACCEPTANCE";

const sections = [
  {
    title: "Responsabilidad del usuario",
    intro: "Q´CHANGA NO SE RESPONSABILIZA POR EL USO INDEBIDO O MAL USO DE LA PLATAFORMA.",
    body: "El usuario es el único responsable de todas las acciones realizadas dentro de la aplicación, incluyendo:",
    items: [
      "Publicación de changas",
      "Postulación a changas",
      "Acuerdos entre usuarios",
      "Pagos y formas de pago",
      "Conducta dentro de la plataforma",
    ],
  },
  {
    title: "Naturaleza del servicio",
    intro: "Q´CHANGA es una plataforma digital cuya finalidad es conectar personas que necesitan realizar una changa con personas dispuestas a realizarla.",
    body: "Q´CHANGA:",
    items: [
      "NO participa en acuerdos entre usuarios",
      "NO garantiza resultados, calidad ni cumplimiento de ninguna changa",
      "NO interviene en conflictos entre partes",
      "NO es empleador ni contratista",
      "Todas las relaciones son directamente entre los usuarios",
    ],
  },
  {
    title: "Tarifas y cálculo de costos",
    intro: "Q´CHANGA puede sugerir o calcular valores estimados, incluyendo tarifa por hora de changa y total estimado de la changa.",
    body: "Estos valores son:",
    items: [
      "Orientativos y automáticos",
      "No obligatorios",
      "No constituyen contrato ni garantía de pago",
      "El valor final de la changa y sus condiciones son responsabilidad exclusiva de los usuarios",
    ],
  },
  {
    title: "Modificaciones de la app",
    intro: "Q´CHANGA se reserva el derecho de modificar funciones, cambiar condiciones de uso, ajustar cálculos o tarifas y actualizar políticas en cualquier momento, sin necesidad de aviso previo.",
    body: "El uso continuo de Q´CHANGA implica la aceptación de dichos cambios.",
  },
  {
    title: "Datos personales y verificación",
    intro: "Para utilizar ciertas funciones de Q´CHANGA, el usuario puede ser requerido a proporcionar Documento Nacional de Identidad (DNI), fotografías del DNI, fotografía tipo selfie y datos personales.",
    body: "Estos datos son utilizados con fines de verificación de identidad, seguridad de la plataforma y prevención de fraude.",
  },
  {
    title: "Seguridad de la información",
    intro: "Q´CHANGA implementa medidas razonables de seguridad para proteger los datos.",
    body: "Sin embargo, el usuario entiende que ningún sistema es completamente seguro y puede existir riesgo de accesos no autorizados. Q´CHANGA NO SE RESPONSABILIZA por daños derivados de hackeos, filtraciones o accesos indebidos fuera de su control razonable.",
  },
  {
    title: "Limitación de responsabilidad",
    intro: "Q´CHANGA no será responsable por:",
    items: [
      "Incumplimientos entre usuarios en una changa",
      "Estafas o engaños",
      "Daños, pérdidas o perjuicios",
      "Problemas en pagos",
      "Calidad o resultado de una changa",
      "El usuario acepta utilizar Q´CHANGA bajo su propio riesgo",
    ],
  },
  {
    title: "Cuenta de usuario",
    items: [
      "Cada cuenta es personal, única e intransferible",
      "El usuario es responsable de su acceso",
      "Toda actividad realizada será considerada propia",
    ],
  },
  {
    title: "Uso prohibido",
    intro: "Está prohibido:",
    items: [
      "Usar Q´CHANGA para actividades ilegales",
      "Proporcionar información falsa",
      "Suplantar identidad",
      "Realizar fraudes",
      "Q´CHANGA podrá suspender o eliminar cuentas sin previo aviso",
    ],
  },
  {
    title: "Aceptación",
    intro: "El uso de Q´CHANGA implica que el usuario ha leído, ha comprendido y acepta estos términos.",
  },
  {
    title: "Declaración final",
    intro: "Q´CHANGA es únicamente una plataforma de conexión entre personas para la realización de changas. Q´CHANGA NO es responsable por las acciones, acuerdos o resultados derivados del uso de la aplicación.",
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
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const handleScroll = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isCloseToBottom(nativeEvent)) {
      setReachedEnd(true);
    }
  };

  const handleContinue = async () => {
    if (!acceptedTerms) {
      return;
    }

    setIsSaving(true);
    setSaveError(null);

    const termsAcceptedAt = new Date().toISOString();
    const acceptance = {
      termsAccepted: true,
      termsAcceptedAt,
      termsVersion: TERMS_VERSION,
    };

    try {
      if (fromRegister) {
        await AsyncStorage.setItem(TERMS_STORAGE_KEY, JSON.stringify(acceptance));
        navigation.navigate("Register", { termsAccepted: true });
        return;
      }

      if (profile?.id) {
        await userService.acceptTerms(profile.id, TERMS_VERSION);
        await refreshProfile(profile.id);
        return;
      }

      await AsyncStorage.setItem(TERMS_STORAGE_KEY, JSON.stringify(acceptance));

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
    <Screen title="Términos y condiciones de uso" subtitle="Q´CHANGA" scrollable={false}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        onScroll={handleScroll}
        scrollEventThrottle={16}
      >
        {sections.map((section) => (
          <Card key={section.title}>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{section.title}</Text>
              {section.intro ? <Text style={styles.text}>{section.intro}</Text> : null}
              {section.body ? <Text style={styles.text}>{section.body}</Text> : null}
              {section.items?.map((item) => (
                <Text key={item} style={styles.item}>
                  • {item}
                </Text>
              ))}
            </View>
          </Card>
        ))}

        <Card>
          <View style={styles.acceptanceSection}>
            {!reachedEnd ? (
              <Text style={styles.helperText}>Leé los términos completos para poder aceptarlos.</Text>
            ) : null}
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: acceptedTerms, disabled: !reachedEnd }}
              disabled={!reachedEnd}
              onPress={() => setAcceptedTerms((current) => !current)}
              style={[styles.checkboxRow, !reachedEnd && styles.disabledRow]}
            >
              <View style={[styles.checkbox, acceptedTerms && styles.checkboxChecked]}>
                {acceptedTerms ? <Text style={styles.checkboxMark}>X</Text> : null}
              </View>
              <Text style={styles.checkboxText}>Leí y acepto los Términos y Condiciones de Q´CHANGA</Text>
            </Pressable>
            {saveError ? <Text style={styles.errorText}>{saveError}</Text> : null}
            <Button
              title={isSaving ? "Guardando..." : "Continuar"}
              onPress={() => void handleContinue()}
              disabled={!acceptedTerms || isSaving}
            />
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
    gap: spacing.sm,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  text: {
    color: colors.text,
    lineHeight: 21,
  },
  item: {
    color: colors.mutedText,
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
});



