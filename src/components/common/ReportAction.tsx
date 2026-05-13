import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { useAuth } from "@/hooks/useAuth";
import { reportService } from "@/services/reportService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { ReportType } from "@/types/entities";

type Props = {
  type: ReportType;
  targetId: string;
  title?: string;
};

export const ReportAction = ({ type, targetId, title = "Reportar" }: Props) => {
  const { profile } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!profile?.id) {
      setError("Necesitás iniciar sesión para reportar.");
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      await reportService.createReport({
        type,
        targetId,
        reporterId: profile.id,
        reason,
        details,
      });
      setReason("");
      setDetails("");
      setIsOpen(false);
      setSuccess("Reporte enviado.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo enviar el reporte.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Button title={title} variant="secondary" onPress={() => setIsOpen((current) => !current)} />
      {isOpen ? (
        <View style={styles.form}>
          <TextInput
            value={reason}
            onChangeText={setReason}
            placeholder="Motivo"
            style={styles.input}
          />
          <TextInput
            value={details}
            onChangeText={setDetails}
            placeholder="Detalles opcionales"
            multiline
            style={[styles.input, styles.multiline]}
          />
          <Button
            title={isSubmitting ? "Enviando..." : "Enviar reporte"}
            onPress={() => void handleSubmit()}
            disabled={isSubmitting}
          />
        </View>
      ) : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  form: {
    gap: spacing.sm,
  },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  multiline: {
    minHeight: 80,
    textAlignVertical: "top",
  },
  success: {
    color: colors.success,
    fontWeight: "600",
  },
  error: {
    color: colors.danger,
  },
});


