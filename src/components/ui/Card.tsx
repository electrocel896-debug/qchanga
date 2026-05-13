import { PropsWithChildren } from "react";
import { StyleSheet, View, ViewStyle } from "react-native";

import { spacing } from "@/theme/spacing";
import {
  cardFloatingMedium,
  cardFloatingStrong,
  cardFloatingSubtle,
  glassSurface,
  webMediumShadow,
  webStrongShadow,
  webSubtleShadow,
} from "@/theme/premium";

type Props = PropsWithChildren<{
  style?: ViewStyle | ViewStyle[];
  elevation?: "strong" | "medium" | "subtle";
}>;

export const Card = ({ children, style, elevation = "strong" }: Props) => {
  return (
    <View
      style={[
        styles.card,
        elevation === "strong" && styles.strong,
        elevation === "medium" && styles.medium,
        elevation === "subtle" && styles.subtle,
        glassSurface,
        elevation === "strong" && webStrongShadow,
        elevation === "medium" && webMediumShadow,
        elevation === "subtle" && webSubtleShadow,
        style,
      ]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  strong: {
    ...cardFloatingStrong,
  },
  medium: {
    ...cardFloatingMedium,
  },
  subtle: {
    ...cardFloatingSubtle,
  },
});


