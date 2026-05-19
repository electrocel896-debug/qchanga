import { useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { KeyboardTypeOptions, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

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
  passwordVisible?: boolean;
  onTogglePasswordVisible?: () => void;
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
  passwordVisible,
  onTogglePasswordVisible,
}: Props) => {
  const [internalPasswordVisible, setInternalPasswordVisible] = useState(false);
  const hasPasswordToggle = secureTextEntry !== undefined;
  const isPasswordVisible = passwordVisible ?? internalPasswordVisible;
  const togglePasswordVisibility = () => {
    if (onTogglePasswordVisible) {
      onTogglePasswordVisible();
      return;
    }

    setInternalPasswordVisible((current) => !current);
  };
  const resolvedSecureTextEntry = hasPasswordToggle ? !isPasswordVisible : secureTextEntry;

  return (
    <View style={[styles.wrapper, compact && styles.wrapperCompact]}>
      <Text style={[styles.label, compact && styles.labelCompact, inverse && styles.labelInverse]}>{label}</Text>
      {hasPasswordToggle ? (
        <View
          style={[
            styles.passwordShell,
            compact && styles.inputCompact,
            glassSurface,
            webSubtleShadow,
            inverse && styles.inputInverse,
          ]}
        >
          <TextInput
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            secureTextEntry={resolvedSecureTextEntry}
            keyboardType={keyboardType}
            autoCapitalize="none"
            autoCorrect={false}
            placeholderTextColor={inverse ? "rgba(7,26,70,0.42)" : "rgba(7,26,70,0.42)"}
            style={[styles.passwordInput, compact && styles.passwordInputCompact]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isPasswordVisible ? "Ocultar contraseña" : "Ver contraseña"}
            hitSlop={8}
            onPress={togglePasswordVisibility}
            style={styles.passwordToggle}
          >
            <MaterialCommunityIcons
              name={isPasswordVisible ? "eye-off-outline" : "eye-outline"}
              size={22}
              color={inverse ? colors.primary : colors.primary}
            />
          </Pressable>
        </View>
      ) : (
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          secureTextEntry={resolvedSecureTextEntry}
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
      )}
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
  passwordShell: {
    ...cardFloatingSubtle,
    minHeight: 50,
    borderRadius: 16,
    paddingLeft: spacing.md,
    paddingRight: 10,
    flexDirection: "row",
    alignItems: "center",
    color: colors.text,
  },
  passwordInput: {
    flex: 1,
    minHeight: 50,
    paddingVertical: spacing.md,
    color: colors.text,
  },
  passwordInputCompact: {
    minHeight: 40,
    paddingVertical: 8,
    fontSize: 14,
  },
  passwordToggle: {
    width: 40,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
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


