import { Modal, Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { colors } from "@/theme/colors";
import { cardFloatingStrong, glassSurface, webStrongShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";

type Props = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  visualVariant?: "default" | "green";
  onConfirm?: () => void;
  onClose: () => void;
};

export const PremiumDialog = ({
  visible,
  title,
  message,
  confirmLabel = "Aceptar",
  cancelLabel,
  destructive = false,
  visualVariant = "default",
  onConfirm,
  onClose,
}: Props) => (
  <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Pressable
        style={[glassSurface, webStrongShadow, styles.card, visualVariant === "green" && styles.warmCard]}
        onPress={(event) => event.stopPropagation()}
      >
        <View style={[styles.icon, destructive && styles.iconDanger]}>
          <Text style={[styles.iconText, destructive && styles.iconDangerText]}>{destructive ? "!" : "i"}</Text>
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.message}>{message}</Text>
        <View style={styles.actions}>
          {cancelLabel ? <Button title={cancelLabel} variant="secondary" onPress={onClose} /> : null}
          <Button
            title={confirmLabel}
            variant={destructive ? "dangerSoft" : "primary"}
            onPress={() => {
              onClose();
              onConfirm?.();
            }}
          />
        </View>
      </Pressable>
    </Pressable>
  </Modal>
);

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    padding: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(6,26,61,0.22)",
  },
  card: {
    ...cardFloatingStrong,
    width: "100%",
    maxWidth: 430,
    borderRadius: 30,
    padding: spacing.lg,
    gap: spacing.md,
    backgroundColor: "#F6E7D2",
    borderColor: "rgba(255,145,0,0.28)",
    shadowColor: "#C77718",
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 16 },
    elevation: 12,
    boxShadow: "0 20px 46px rgba(199,119,24,0.16), 0 10px 24px rgba(15,23,42,0.08), inset 0 0 42px rgba(255,255,255,0.34), inset 0 -26px 46px rgba(239,214,178,0.46)",
  },
  warmCard: {
    backgroundColor: "#F6E7D2",
    borderColor: "rgba(255,145,0,0.28)",
    shadowColor: "#C77718",
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 16 },
    elevation: 12,
    boxShadow: "0 20px 46px rgba(199,119,24,0.16), 0 10px 24px rgba(15,23,42,0.08), inset 0 0 42px rgba(255,255,255,0.34), inset 0 -26px 46px rgba(239,214,178,0.46)",
  },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,140,0,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,145,0,0.24)",
  },
  iconDanger: {
    backgroundColor: colors.dangerSoft,
    borderColor: "rgba(229,57,53,0.18)",
  },
  iconText: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: "900",
  },
  iconDangerText: {
    color: colors.danger,
  },
  title: {
    color: colors.primary,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "900",
  },
  message: {
    ...secondaryItalic,
    color: "#4B5563",
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "600",
  },
  actions: {
    gap: spacing.sm,
  },
});
