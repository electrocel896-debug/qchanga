import { StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";

import { colors } from "@/theme/colors";
import { cardFloatingMedium, glassSurface, webMediumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";

type Props = {
  title: string;
  description: string;
  icon?: keyof typeof MaterialCommunityIcons.glyphMap;
};

export const EmptyState = ({ title, description, icon = "information-outline" }: Props) => {
  return (
    <View style={[styles.container, glassSurface, webMediumShadow]}>
      <View style={styles.iconWrap}>
        <MaterialCommunityIcons name={icon} size={30} color={colors.accent} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...cardFloatingMedium,
    alignItems: "center",
    borderRadius: 30,
    padding: spacing.xl,
    gap: spacing.md,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,140,0,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,140,0,0.18)",
  },
  title: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "900",
    color: colors.primary,
    textAlign: "center",
  },
  description: {
    ...secondaryItalic,
    maxWidth: 520,
    color: "#64748B",
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "600",
    textAlign: "center",
  },
});



