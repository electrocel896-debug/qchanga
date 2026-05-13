import { useState } from "react";
import { StyleSheet, Text } from "react-native";

import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { colors } from "@/theme/colors";
import { secondaryItalic } from "@/theme/typography";

export const VerifyEmailScreen = () => {
  const { firebaseUser, isSubmitting, logout, resendEmailVerification, reloadFirebaseUser } = useAuth();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleResend = async () => {
    setMessage(null);
    setError(null);

    try {
      await resendEmailVerification();
      setMessage("Te enviamos otro email de verificacion.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo reenviar el email.");
    }
  };

  const handleReload = async () => {
    setMessage(null);
    setError(null);

    try {
      await reloadFirebaseUser();
      setMessage("Revisamos tu cuenta. Si ya verificaste el email, vas a entrar automaticamente.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo revisar la verificacion.");
    }
  };

  return (
    <Screen title="Verifica tu correo" subtitle="Antes de usar Q´CHANGA necesitamos confirmar tu email.">
      <Text style={styles.copy}>
        Enviamos un enlace de verificacion a {firebaseUser?.email ?? "tu correo"}. Abri ese email y confirma la
        cuenta para acceder a solicitar changas y postularte a changas.
      </Text>
      {message ? <Text style={styles.success}>{message}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Button
        title={isSubmitting ? "Enviando..." : "Reenviar email de verificacion"}
        onPress={() => void handleResend()}
        disabled={isSubmitting}
      />
      <Button
        title="Ya verifique mi correo"
        variant="secondary"
        onPress={() => void handleReload()}
        disabled={isSubmitting}
      />
      <Button
        title="Cerrar sesión"
        variant="secondary"
        onPress={() => void logout()}
        disabled={isSubmitting}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  copy: {
    ...secondaryItalic,
    color: colors.text,
    lineHeight: 22,
  },
  success: {
    color: colors.success,
    fontWeight: "600",
  },
  error: {
    color: colors.danger,
  },
});


