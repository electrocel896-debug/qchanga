import { Platform, Pressable, StyleSheet, Text } from "react-native";

import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";

type Props = {
  title: string;
  onPress?: () => void;
  variant?: "primary" | "secondary" | "dark" | "danger" | "dangerSoft" | "disabled";
  disabled?: boolean;
  compact?: boolean;
};

export const Button = ({ title, onPress, variant = "primary", disabled, compact = false }: Props) => {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.base,
        compact && styles.compact,
        variant === "primary" && styles.primary,
        variant === "secondary" && styles.secondary,
        variant === "dark" && styles.dark,
        variant === "danger" && styles.danger,
        variant === "dangerSoft" && styles.dangerSoft,
        variant === "disabled" && styles.disabledVariant,
        disabled && styles.disabled,
      ]}
      >
      <Text
        {...({ className: "notranslate", translate: "no" } as any)}
        accessibilityLanguage="es-AR"
        {...({ translate: "no" } as any)}
        style={[
          styles.label,
          variant === "secondary" && styles.secondaryLabel,
          variant === "dangerSoft" && styles.dangerSoftLabel,
          variant === "disabled" && styles.disabledLabel,
          compact && styles.compactLabel,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  base: {
    width: "100%",
    borderRadius: 18,
    minHeight: 58,
    paddingVertical: 16,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#FF8C00",
    shadowOpacity: 0.22,
    shadowRadius: 22,
    shadowOffset: {
      width: 0,
      height: 10,
    },
    elevation: 8,
  },
  compact: {
    minHeight: Platform.OS === "web" ? 46 : 44,
    borderRadius: 14,
    paddingVertical: Platform.OS === "web" ? 10 : 9,
    shadowRadius: 14,
    shadowOffset: {
      width: 0,
      height: 6,
    },
    elevation: 4,
  },
  primary: {
    backgroundColor: colors.accent,
    shadowColor: "#FF8C00",
    shadowOpacity: 0.34,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    ...(Platform.OS === "web"
      ? ({
          boxShadow: "0 18px 38px rgba(255, 140, 0, 0.28), 0 8px 18px rgba(15, 23, 42, 0.10)",
        } as any)
      : null),
  },
  secondary: {
    backgroundColor: "#5B3DF5",
    borderWidth: 1,
    borderColor: "rgba(91,61,245,0.30)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.32,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    ...(Platform.OS === "web"
      ? ({
          boxShadow: "0 18px 38px rgba(91, 61, 245, 0.28), 0 8px 18px rgba(15, 23, 42, 0.10)",
        } as any)
      : null),
  },
  dark: {
    backgroundColor: colors.primary,
  },
  danger: {
    backgroundColor: colors.danger,
  },
  dangerSoft: {
    backgroundColor: "rgba(229,57,53,0.08)",
    borderWidth: 1,
    borderColor: "rgba(229,57,53,0.24)",
    shadowColor: "#E53935",
    shadowOpacity: 0.08,
    shadowRadius: 18,
  },
  disabledVariant: {
    backgroundColor: colors.border,
  },
  disabled: {
    opacity: 0.75,
  },
  label: {
    width: "100%",
    flexShrink: 1,
    flexWrap: "wrap",
    color: "#FFFFFF",
    fontWeight: "700",
    fontSize: 18,
    lineHeight: 24,
    textAlign: "center",
  },
  compactLabel: {
    fontSize: 15,
    lineHeight: 20,
  },
  secondaryLabel: {
    color: "#FFFFFF",
  },
  dangerSoftLabel: {
    color: colors.danger,
  },
  disabledLabel: {
    color: colors.text,
  },
});


