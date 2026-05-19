import { useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { NavigationProp, ParamListBase, useNavigation } from "@react-navigation/native";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui/Card";
import { PremiumDialog } from "@/components/ui/PremiumDialog";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";

const APP_VERSION = "1.0.0";

type SettingsRouteName =
  | "Profile"
  | "WorkerVerification"
  | "Terms"
  | "Privacy"
  | "Support"
  | "DeleteAccount";

type SettingsItem = {
  title: string;
  subtitle: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  routeName?: SettingsRouteName;
  destructive?: boolean;
  onPress?: () => void;
};

export const SettingsScreen = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { logout, isSubmitting } = useAuth();
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const navigateSafely = (routeName: SettingsRouteName) => {
    if (!navigation.getState().routeNames.includes(routeName)) {
      setFeedback("Esta opcion no esta disponible en este modo.");
      return;
    }

    navigation.navigate(routeName);
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      setFeedback("No pudimos cerrar sesion. Intenta nuevamente.");
    }
  };

  const items: SettingsItem[] = [
    {
      title: "Mi perfil",
      subtitle: "Datos publicos, reputacion y foto verificada.",
      icon: "account-circle-outline",
      routeName: "Profile",
    },
    {
      title: "Verificacion de identidad",
      subtitle: "Validacion con DNI y selfie para operar con mas confianza.",
      icon: "shield-account-outline",
      routeName: "WorkerVerification",
    },
    {
      title: "Condiciones legales",
      subtitle: "Terminos y privacidad unificados de Q´CHANGA.",
      icon: "file-document-outline",
      routeName: "Terms",
    },
    {
      title: "Politica de privacidad",
      subtitle: "Uso de datos, seguridad, ubicacion y derechos.",
      icon: "lock-check-outline",
      routeName: "Privacy",
    },
    {
      title: "Soporte",
      subtitle: "Ayuda, consultas y reportes dentro de Q´CHANGA.",
      icon: "lifebuoy",
      routeName: "Support",
    },
    {
      title: "Eliminar cuenta",
      subtitle: "Abrir el flujo separado de baja de cuenta.",
      icon: "account-remove-outline",
      routeName: "DeleteAccount",
      destructive: true,
    },
    {
      title: "Cerrar sesion",
      subtitle: "Salir de tu cuenta en este dispositivo.",
      icon: "logout",
      destructive: true,
      onPress: () => setLogoutConfirmOpen(true),
    },
  ];

  return (
    <Screen title="Configuracion" subtitle="Ajustes de Q´CHANGA" compactMobile>
      <Card elevation="medium">
        <Text style={styles.sectionTitle}>Cuenta</Text>
        <View style={styles.list}>
          {items.map((item) => (
            <SettingsRow
              key={item.title}
              item={item}
              disabled={isSubmitting && item.title === "Cerrar sesion"}
              onPress={() => (item.onPress ? item.onPress() : item.routeName ? navigateSafely(item.routeName) : undefined)}
            />
          ))}
        </View>
      </Card>

      <Card elevation="subtle" style={styles.versionCard}>
        <View style={styles.versionIcon}>
          <MaterialCommunityIcons name="cellphone-check" size={22} color={colors.primary} />
        </View>
        <View style={styles.versionCopy}>
          <Text style={styles.versionTitle}>Version de la app</Text>
          <Text style={styles.versionText}>Q´CHANGA v{APP_VERSION}</Text>
        </View>
      </Card>

      <PremiumDialog
        visible={logoutConfirmOpen}
        title="Cerrar sesion"
        message="Vas a salir de tu cuenta de Q´CHANGA en este dispositivo."
        confirmLabel={isSubmitting ? "Cerrando..." : "Cerrar sesion"}
        cancelLabel="Cancelar"
        onClose={() => setLogoutConfirmOpen(false)}
        onConfirm={() => void handleLogout()}
      />
      <PremiumDialog
        visible={feedback !== null}
        title="No pudimos abrir esta opcion"
        message={feedback ?? ""}
        confirmLabel="Entendido"
        onClose={() => setFeedback(null)}
      />
    </Screen>
  );
};

const SettingsRow = ({
  item,
  disabled,
  onPress,
}: {
  item: SettingsItem;
  disabled?: boolean;
  onPress: () => void;
}) => (
  <Pressable
    accessibilityRole="button"
    disabled={disabled}
    onPress={onPress}
    style={({ pressed }) => [
      styles.row,
      item.destructive && styles.rowDanger,
      disabled && styles.disabled,
      pressed && styles.pressed,
    ]}
  >
    <View style={[styles.rowIcon, item.destructive && styles.rowIconDanger]}>
      <MaterialCommunityIcons name={item.icon} size={22} color={item.destructive ? colors.danger : colors.primary} />
    </View>
    <View style={styles.rowCopy}>
      <Text style={[styles.rowTitle, item.destructive && styles.rowTitleDanger]}>{item.title}</Text>
      <Text style={styles.rowSubtitle}>{item.subtitle}</Text>
    </View>
    <MaterialCommunityIcons name="chevron-right" size={24} color={colors.mutedText} />
  </Pressable>
);

const styles = StyleSheet.create({
  sectionTitle: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: "900",
  },
  list: {
    gap: spacing.sm,
  },
  row: {
    minHeight: 72,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.10)",
    backgroundColor: "rgba(255,255,255,0.74)",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  rowDanger: {
    borderColor: "rgba(229,57,53,0.16)",
    backgroundColor: "rgba(255,245,245,0.78)",
  },
  rowIcon: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,140,0,0.14)",
  },
  rowIconDanger: {
    backgroundColor: colors.dangerSoft,
  },
  rowCopy: {
    flex: 1,
    gap: 3,
  },
  rowTitle: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 19,
    fontWeight: "900",
  },
  rowTitleDanger: {
    color: colors.danger,
  },
  rowSubtitle: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.76,
  },
  disabled: {
    opacity: 0.55,
  },
  versionCard: {
    flexDirection: "row",
    alignItems: "center",
  },
  versionIcon: {
    width: 42,
    height: 42,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,140,0,0.14)",
  },
  versionCopy: {
    flex: 1,
    gap: 2,
  },
  versionTitle: {
    color: colors.text,
    fontWeight: "900",
  },
  versionText: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontWeight: "700",
  },
});
