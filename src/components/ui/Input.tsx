import { KeyboardTypeOptions, StyleSheet, Text, TextInput, View } from "react-native";

import { colors } from "@/theme/colors";
import { cardFloatingSubtle, glassSurface, webSubtleShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";

type Props = {
  label: string;
  value?: string;
  onChangeText?: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  error?: string;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  inverse?: boolean;
  compact?: boolean;
};

export const Input = ({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  error,
  multiline,
  keyboardType,
  inverse = false,
  compact = false,
}: Props) => {
  return (
    <View style={[styles.wrapper, compact && styles.wrapperCompact]}>
      <Text style={[styles.label, compact && styles.labelCompact, inverse && styles.labelInverse]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        secureTextEntry={secureTextEntry}
        multiline={multiline}
        keyboardType={keyboardType}
        placeholderTextColor={inverse ? "rgba(7,26,70,0.42)" : "rgba(7,26,70,0.42)"}
        style={[
          styles.input,
          compact && styles.inputCompact,
          glassSurface,
          webSubtleShadow,
          inverse && styles.inputInverse,
          multiline && styles.multiline,
          multiline && compact && styles.multilineCompact,
        ]}
      />
      {error ? <Text style={[styles.error, inverse && styles.errorInverse]}>{error}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    gap: spacing.xs,
  },
  wrapperCompact: {
    gap: 3,
  },
  label: {
    color: colors.text,
    fontWeight: "800",
  },
  labelCompact: {
    fontSize: 13,
    lineHeight: 17,
  },
  labelInverse: {
    color: colors.surface,
  },
  input: {
    ...cardFloatingSubtle,
    borderRadius: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text,
  },
  inputCompact: {
    minHeight: 40,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 14,
  },
  inputInverse: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderColor: "rgba(18,59,122,0.12)",
    color: colors.text,
  },
  multiline: {
    minHeight: 110,
    textAlignVertical: "top",
  },
  multilineCompact: {
    minHeight: 74,
  },
  error: {
    color: colors.danger,
  },
  errorInverse: {
    color: "#FFB4B4",
  },
});


