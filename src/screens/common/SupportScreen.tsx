import { useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { NavigationProp, ParamListBase, useNavigation } from "@react-navigation/native";
import { Modal, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PremiumDialog } from "@/components/ui/PremiumDialog";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { reportService } from "@/services/reportService";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { cinematicHero, glassSurface, premiumFormContainer, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { SharedSupportNavigationProp } from "@/types/navigation";

const SUPPORT_OPTIONS: Array<{
  routeName: "SupportHelpSuggestions" | "SupportReports";
  title: string;
  description: string;
}> = [
  {
    routeName: "SupportHelpSuggestions",
    title: "Ayuda y sugerencias",
    description: "Consultas, dudas o ideas para mejorar Q´CHANGA.",
  },
  {
    routeName: "SupportReports",
    title: "Denunciar un problema",
    description: "Problemas con usuarios, changas, pagos o la app.",
  },
];

const findAppModeNavigation = (navigation: NavigationProp<ParamListBase>) => {
  let parentNavigation = navigation.getParent();

  while (parentNavigation) {
    const routeNames = parentNavigation.getState().routeNames;

    if (routeNames.includes("ClientFlow") || routeNames.includes("WorkerFlow")) {
      return parentNavigation;
    }

    parentNavigation = parentNavigation.getParent();
  }

  return undefined;
};

const deleteReasonOptions = [
  "Ya no uso la app",
  "No encontré changas",
  "Tuve un problema con otro usuario",
  "No me siento conforme con el servicio",
  "Me preocupa la privacidad de mis datos",
  "Otro motivo",
];

const statusLabels = {
  pending: "Pendiente",
  resolved: "Resuelto",
  rejected: "Rechazado",
};

export const SupportScreen = () => {
  const navigation = useNavigation<SharedSupportNavigationProp>();
  const { logout } = useAuth();
  const [isDeleteReasonOpen, setIsDeleteReasonOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteReasonDetail, setDeleteReasonDetail] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [feedbackDialog, setFeedbackDialog] = useState<string | null>(null);

  const openDeleteAccount = () => {
    setDeleteReason("");
    setDeleteReasonDetail("");
    setIsDeleteConfirmOpen(false);
    setIsDeleteReasonOpen(true);
  };

  const handleContinueDelete = () => {
    if (!deleteReason) {
      return;
    }

    setIsDeleteReasonOpen(false);
    setIsDeleteConfirmOpen(true);
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deleteReason) {
      return;
    }

    setIsDeletingAccount(true);

    try {
      await userService.markCurrentAccountDeleted({
        deleteReason,
        deleteReasonDetail: deleteReason === "Otro motivo" ? deleteReasonDetail : null,
      });
      setIsDeleteConfirmOpen(false);
      await logout();
    } catch (error) {
      console.error("[QCHANGA:account:delete:failed]", error);
      setFeedbackDialog("No se pudo eliminar la cuenta. Intenta nuevamente.");
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const navigateToModeSelection = () => {
    const appModeNavigation = findAppModeNavigation(navigation);

    appModeNavigation?.reset({
      index: 0,
      routes: [{ name: "ModeSelection" }],
    });
  };

  return (
    <Screen
      title="Soporte"
      subtitle="Estamos para ayudarte con tu cuenta, tus changas y cualquier problema dentro de Q´CHANGA."
      hideRolePill
    >
      <View style={styles.navigationRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ir al inicio"
          onPress={navigateToModeSelection}
          style={styles.navigationTextButton}
        >
          <Text style={styles.navigationText}>Inicio</Text>
        </Pressable>
      </View>
      <Card style={styles.supportPanel}>
        <Text style={styles.sectionTitle}>Elegir una opción</Text>
        <View style={styles.optionList}>
          {SUPPORT_OPTIONS.map((option) => (
            <Pressable
              key={option.routeName}
              onPress={() => navigation.navigate(option.routeName)}
              style={({ pressed }) => [styles.option, pressed && styles.pressed]}
            >
              <View style={styles.optionIcon}>
                <MaterialCommunityIcons
                  name={option.routeName === "SupportReports" ? "alert-circle-outline" : "lightbulb-outline"}
                  size={22}
                  color={colors.accent}
                />
              </View>
              <View style={styles.optionCopy}>
                <Text style={styles.optionTitle}>{option.title}</Text>
                <Text style={styles.optionDescription}>{option.description}</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={24} color={colors.mutedText} />
            </Pressable>
          ))}
          <Pressable onPress={openDeleteAccount} style={({ pressed }) => [styles.option, styles.dangerOption, pressed && styles.pressed]}>
            <View style={[styles.optionIcon, styles.dangerOptionIcon]}>
              <MaterialCommunityIcons name="trash-can-outline" size={21} color="rgba(100,116,139,0.72)" />
            </View>
            <View style={styles.optionCopy}>
              <Text style={[styles.optionTitle, styles.dangerOptionTitle]}>Eliminar cuenta</Text>
              <Text style={[styles.optionDescription, styles.dangerOptionTitle]}>
                Desactivá tu cuenta y conservá solo la información necesaria de seguridad.
              </Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={24} color="rgba(100,116,139,0.72)" />
          </Pressable>
        </View>
      </Card>

      <Modal transparent visible={isDeleteReasonOpen} animationType="fade" onRequestClose={() => setIsDeleteReasonOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setIsDeleteReasonOpen(false)}>
          <Pressable style={styles.modalCard} onPress={(event) => event.stopPropagation()}>
            <Text style={styles.deleteModalTitle}>Eliminar cuenta</Text>
            <Text style={styles.deleteModalText}>Antes de continuar, contanos por qué querés eliminar tu cuenta.</Text>
            <View style={styles.deleteReasonsList}>
              {deleteReasonOptions.map((reason) => {
                const selected = deleteReason === reason;

                return (
                  <Pressable
                    key={reason}
                    accessibilityRole="button"
                    onPress={() => setDeleteReason(reason)}
                    style={[styles.deleteReasonOption, selected && styles.deleteReasonOptionSelected]}
                  >
                    <Text style={[styles.deleteReasonText, selected && styles.deleteReasonTextSelected]}>{reason}</Text>
                  </Pressable>
                );
              })}
            </View>
            {deleteReason === "Otro motivo" ? (
              <TextInput
                value={deleteReasonDetail}
                onChangeText={setDeleteReasonDetail}
                multiline
                style={[styles.input, styles.deleteReasonInput]}
              />
            ) : null}
            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsDeleteReasonOpen(false)}
                style={styles.modalSecondaryButton}
              >
                <Text style={styles.modalSecondaryButtonText}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={handleContinueDelete}
                disabled={!deleteReason}
                style={[styles.modalPrimaryButton, !deleteReason && styles.disabledButton]}
              >
                <Text style={styles.modalPrimaryButtonText}>Continuar</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal transparent visible={isDeleteConfirmOpen} animationType="fade" onRequestClose={() => setIsDeleteConfirmOpen(false)}>
        <Pressable style={styles.modalBackdrop} onPress={() => setIsDeleteConfirmOpen(false)}>
          <Pressable style={styles.modalCard} onPress={(event) => event.stopPropagation()}>
            <Text style={styles.deleteModalTitle}>Confirmar eliminación</Text>
            <Text style={styles.deleteModalText}>
              Tu cuenta será desactivada. Tu reputación, calificaciones e historial necesario para seguridad de la
              comunidad podrán conservarse.
            </Text>
            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setIsDeleteConfirmOpen(false);
                  setIsDeleteReasonOpen(true);
                }}
                disabled={isDeletingAccount}
                style={styles.modalSecondaryButton}
              >
                <MaterialCommunityIcons name="chevron-left" size={28} color={colors.primary} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleConfirmDeleteAccount()}
                disabled={isDeletingAccount}
                style={styles.deleteConfirmButton}
              >
                <Text style={styles.deleteConfirmButtonText}>Eliminar cuenta</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
      <PremiumDialog
        visible={feedbackDialog !== null}
        title="No pudimos completar la accion"
        message={feedbackDialog ?? ""}
        confirmLabel="Entendido"
        onClose={() => setFeedbackDialog(null)}
      />
    </Screen>
  );
};

export const SupportHelpSuggestionsScreen = () => {
  const navigation = useNavigation();
  const { profile } = useAuth();
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!profile?.id) {
      setError("Necesitás iniciar sesión para enviar un mensaje.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      const reportInput = {
        type: "support" as const,
        targetId: "app",
        reporterId: profile.id,
        reason: "Ayuda y sugerencias",
        details: message,
      };

      console.log("SupportHelpSuggestionsScreen:submit", reportInput);

      const reportRef = await reportService.createReport(reportInput);

      console.log("SupportHelpSuggestionsScreen:created", {
        collection: "reports",
        reportId: reportRef.id,
      });

      setMessage("");
      setSuccess("Mensaje enviado. Queda pendiente de revisión.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo enviar el mensaje.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Screen
      title="Ayuda y sugerencias"
      subtitle="Mandanos tu consulta o idea para que podamos revisarla y responderte."
      hideRolePill
      contentMaxWidth={860}
    >
      <Card style={styles.formCard}>
        <Text style={styles.sectionTitle}>Ayuda y sugerencias</Text>
        <Text style={styles.helperText}>Cuanto más claro sea el detalle, más rápido podremos revisar el caso.</Text>
        <Text style={styles.inputLabel}>Mensaje</Text>
        <TextInput
          value={message}
          onChangeText={setMessage}
          placeholder="Escribí tu mensaje con el mayor detalle posible"
          placeholderTextColor={colors.mutedText}
          multiline
          style={[styles.input, styles.multiline]}
        />
        {success ? (
          <>
            <Text style={styles.success}>{success}</Text>
            <SupportRow label="Estado" value={statusLabels.pending} />
          </>
        ) : null}
        {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
          title={isSubmitting ? "Enviando..." : "Enviar mensaje"}
          compact
          onPress={() => void handleSubmit()}
          disabled={isSubmitting}
        />
      </Card>
    </Screen>
  );
};

export const SupportReportsScreen = () => {
  const navigation = useNavigation();
  const { profile } = useAuth();
  const [relatedUserId, setRelatedUserId] = useState("");
  const [relatedJobId, setRelatedJobId] = useState("");
  const [reportReason, setReportReason] = useState("");
  const [reportDetails, setReportDetails] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSuccess, setReportSuccess] = useState<string | null>(null);

  const handleCreateReport = async () => {
    if (!profile?.id) {
      setReportError("Necesitás iniciar sesión para enviar un problema.");
      return;
    }

    setReportSubmitting(true);
    setReportError(null);
    setReportSuccess(null);

    try {
      const reportInput = {
        type: "report" as const,
        targetId: "app",
        reporterId: profile.id,
        relatedUserId,
        relatedJobId,
        reason: reportReason,
        details: reportDetails,
      };

      console.log("SupportReportsScreen:submit", reportInput);

      const reportRef = await reportService.createReport(reportInput);

      console.log("SupportReportsScreen:created", {
        collection: "reports",
        reportId: reportRef.id,
      });

      setReportReason("");
      setReportDetails("");
      setRelatedUserId("");
      setRelatedJobId("");
      setReportSuccess("Problema enviado. Queda pendiente de revisión.");
    } catch (nextError) {
      setReportError(nextError instanceof Error ? nextError.message : "No se pudo enviar el problema.");
    } finally {
      setReportSubmitting(false);
    }
  };

  return (
    <Screen
      title="Denunciar un problema"
      subtitle="Contanos qué ocurrió para que podamos revisar la situación y ayudarte."
      contentMaxWidth={860}
    >
      <Card style={styles.formCard}>
        <Text style={styles.sectionTitle}>Denunciar un problema</Text>
        <Text style={styles.helperText}>Cuanto más claro sea el detalle, más rápido podremos revisar el caso.</Text>
        <Text style={styles.inputLabel}>Usuario relacionado</Text>
        <TextInput
          value={relatedUserId}
          onChangeText={setRelatedUserId}
          placeholder="Nombre, email o ID si lo tenés"
          placeholderTextColor={colors.mutedText}
          style={styles.input}
        />
        <Text style={styles.inputLabel}>Changa relacionada</Text>
        <TextInput
          value={relatedJobId}
          onChangeText={setRelatedJobId}
          placeholder="Título o ID de la changa"
          placeholderTextColor={colors.mutedText}
          style={styles.input}
        />
        <Text style={styles.inputLabel}>Motivo</Text>
        <TextInput
          value={reportReason}
          onChangeText={setReportReason}
          placeholder="Ej: problema con pago, trato inadecuado, incumplimiento"
          placeholderTextColor={colors.mutedText}
          style={styles.input}
        />
        <Text style={styles.inputLabel}>Detalles</Text>
        <TextInput
          value={reportDetails}
          onChangeText={setReportDetails}
          placeholder="Describí qué pasó, cuándo ocurrió y qué necesitás que revisemos"
          placeholderTextColor={colors.mutedText}
          multiline
          style={[styles.input, styles.multiline]}
        />
        {reportSuccess ? (
          <>
            <Text style={styles.success}>{reportSuccess}</Text>
            <SupportRow label="Estado" value={statusLabels.pending} />
          </>
        ) : null}
        {reportError ? <Text style={styles.error}>{reportError}</Text> : null}
        <Button
          title={reportSubmitting ? "Enviando..." : "Enviar problema"}
          compact
          onPress={() => void handleCreateReport()}
          disabled={reportSubmitting}
        />
      </Card>
    </Screen>
  );
};

const SupportRow = ({ label, value }: { label: string; value: string }) => {
  const isPending = value === statusLabels.pending;

  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      {isPending ? (
        <View style={styles.statusBadge}>
          <Text style={styles.statusBadgeText}>{value}</Text>
        </View>
      ) : (
        <Text style={styles.rowValue}>{value}</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  navigationRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  navigationTextButton: {
    paddingVertical: 4,
    paddingRight: 12,
  },
  navigationText: {
    color: "#64748B",
    fontSize: 16,
    fontWeight: "500",
    lineHeight: 22,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.10)",
    marginBottom: 12,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#123B7A",
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 8,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "800",
    marginBottom: spacing.sm,
  },
  supportPanel: {
    backgroundColor: "rgba(255,255,255,0.88)",
    borderColor: "rgba(255,255,255,0.90)",
    borderTopWidth: 4,
    borderTopColor: colors.accent,
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.26,
    shadowRadius: 38,
    shadowOffset: { width: 0, height: 12 },
    elevation: 14,
  },
  helperText: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 14,
    lineHeight: 21,
    marginBottom: spacing.sm,
  },
  meta: {
    ...secondaryItalic,
    color: colors.mutedText,
  },
  optionList: {
    gap: 12,
  },
  option: {
    minHeight: 78,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.90)",
    backgroundColor: "rgba(255,255,255,0.86)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.26,
    shadowRadius: 38,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
    ...webPremiumShadow,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.995 }],
  },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,140,0,0.16)",
  },
  optionCopy: {
    flex: 1,
    gap: 3,
  },
  optionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "800",
    lineHeight: 22,
  },
  optionDescription: {
    ...secondaryItalic,
    color: "#64748B",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  dangerOption: {
    backgroundColor: "rgba(255,255,255,0.54)",
    borderColor: "rgba(100,116,139,0.14)",
    shadowOpacity: 0.02,
    shadowRadius: 8,
  },
  dangerOptionIcon: {
    backgroundColor: "rgba(100,116,139,0.08)",
  },
  dangerOptionTitle: {
    color: "#475569",
  },
  row: {
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  rowLabel: {
    color: colors.mutedText,
    fontSize: 13,
  },
  rowValue: {
    color: colors.text,
    fontWeight: "700",
  },
  statusBadge: {
    alignSelf: "flex-start",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colors.orangeSoft,
    borderWidth: 1,
    borderColor: "rgba(255,140,0,0.22)",
  },
  statusBadgeText: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: "900",
    textTransform: "uppercase",
  },
  formCard: {
    ...premiumFormContainer,
    paddingHorizontal: Platform.OS === "web" ? 18 : 14,
    paddingVertical: Platform.OS === "web" ? 16 : 14,
    gap: 8,
    borderTopWidth: 4,
    borderTopColor: colors.accent,
    backgroundColor: "rgba(255,255,255,0.90)",
    borderColor: "rgba(18,59,122,0.10)",
  },
  inputLabel: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 3,
  },
  input: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderColor: "rgba(18,59,122,0.12)",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "web" ? 8 : 9,
    marginBottom: 8,
    color: colors.text,
    fontWeight: "600",
  },
  multiline: {
    minHeight: Platform.OS === "web" ? 82 : 96,
    textAlignVertical: "top",
  },
  success: {
    color: colors.success,
    fontWeight: "600",
  },
  error: {
    color: colors.danger,
  },
  modalBackdrop: {
    flex: 1,
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(6,26,61,0.22)",
  },
  modalCard: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 30,
    padding: 22,
    backgroundColor: "#F6E7D2",
    borderWidth: 1,
    borderColor: "rgba(255,145,0,0.28)",
    gap: 14,
    shadowColor: "#C77718",
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: {
      width: 0,
      height: 18,
    },
    elevation: 14,
    ...cinematicHero,
    ...glassSurface,
    ...webPremiumShadow,
    boxShadow: "0 20px 46px rgba(199,119,24,0.16), 0 10px 24px rgba(15,23,42,0.08), inset 0 0 42px rgba(255,255,255,0.34), inset 0 -26px 46px rgba(239,214,178,0.46)",
  },
  deleteModalTitle: {
    color: colors.primary,
    fontSize: 20,
    fontWeight: "800",
    lineHeight: 26,
  },
  deleteModalText: {
    ...secondaryItalic,
    color: "#4B5563",
    lineHeight: 21,
  },
  deleteReasonsList: {
    gap: 8,
  },
  deleteReasonOption: {
    minHeight: 40,
    borderRadius: 12,
    paddingHorizontal: 12,
    alignItems: "flex-start",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.12)",
  },
  deleteReasonOptionSelected: {
    borderColor: "#FF4D4D",
    backgroundColor: "rgba(229,57,53,0.16)",
  },
  deleteReasonText: {
    color: colors.text,
    fontWeight: "600",
  },
  deleteReasonTextSelected: {
    color: colors.danger,
  },
  deleteReasonInput: {
    minHeight: 86,
    textAlignVertical: "top",
    paddingVertical: 10,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
  modalSecondaryButton: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(91,61,245,0.24)",
  },
  modalSecondaryButtonText: {
    color: "#64748B",
    fontWeight: "800",
  },
  modalPrimaryButton: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
  },
  modalPrimaryButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  deleteConfirmButton: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.danger,
  },
  deleteConfirmButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  disabledButton: {
    opacity: 0.5,
  },
});




