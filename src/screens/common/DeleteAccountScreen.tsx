import { useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PremiumDialog } from "@/components/ui/PremiumDialog";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";

const deleteReasonOptions = [
  "Ya no uso la app",
  "No encontre changas",
  "Tuve un problema con otro usuario",
  "No me siento conforme con el servicio",
  "Me preocupa la privacidad de mis datos",
  "Otro motivo",
];

export const DeleteAccountScreen = () => {
  const { logout } = useAuth();
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteReasonDetail, setDeleteReasonDetail] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteAccount = async () => {
    if (!deleteReason || isDeleting) {
      return;
    }

    setIsDeleting(true);

    try {
      await userService.markCurrentAccountDeleted({
        deleteReason,
        deleteReasonDetail: deleteReason === "Otro motivo" ? deleteReasonDetail : null,
      });
      await logout();
    } catch {
      setFeedback("No pudimos eliminar la cuenta. Intenta nuevamente o contacta a soporte.");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Screen title="Eliminar cuenta" subtitle="Q´CHANGA" compactMobile>
      <Card elevation="medium">
        <View style={styles.headerIcon}>
          <MaterialCommunityIcons name="account-remove-outline" size={26} color={colors.danger} />
        </View>
        <Text style={styles.title}>Antes de continuar</Text>
        <Text style={styles.text}>
          La cuenta se desactiva y se cierra la sesion. Algunos datos pueden conservarse temporalmente por seguridad,
          auditoria, prevencion de fraude o requerimientos legales.
        </Text>
      </Card>

      <Card elevation="medium">
        <Text style={styles.sectionTitle}>Motivo</Text>
        <View style={styles.reasonList}>
          {deleteReasonOptions.map((reason) => {
            const selected = deleteReason === reason;

            return (
              <Button
                key={reason}
                title={reason}
                variant={selected ? "primary" : "secondary"}
                compact
                onPress={() => setDeleteReason(reason)}
              />
            );
          })}
        </View>
        {deleteReason === "Otro motivo" ? (
          <TextInput
            value={deleteReasonDetail}
            onChangeText={setDeleteReasonDetail}
            placeholder="Contanos brevemente el motivo"
            multiline
            style={styles.input}
          />
        ) : null}
      </Card>

      <Button
        title={isDeleting ? "Eliminando..." : "Continuar"}
        variant="dangerSoft"
        disabled={!deleteReason || isDeleting}
        onPress={() => setConfirmOpen(true)}
      />

      <PremiumDialog
        visible={confirmOpen}
        title="Confirmar eliminacion"
        message="Esta accion desactiva tu cuenta de Q´CHANGA y cierra tu sesion."
        confirmLabel="Eliminar cuenta"
        cancelLabel="Cancelar"
        destructive
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => void handleDeleteAccount()}
      />
      <PremiumDialog
        visible={feedback !== null}
        title="No pudimos completar la accion"
        message={feedback ?? ""}
        confirmLabel="Entendido"
        onClose={() => setFeedback(null)}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  headerIcon: {
    width: 48,
    height: 48,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: "rgba(229,57,53,0.18)",
  },
  title: {
    color: colors.primary,
    fontSize: 20,
    fontWeight: "900",
  },
  text: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "600",
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: "900",
  },
  reasonList: {
    gap: spacing.sm,
  },
  input: {
    minHeight: 92,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.text,
    textAlignVertical: "top",
  },
});
