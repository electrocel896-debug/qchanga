import { StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/ui/Card";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";

type Props = {
  title: string;
  description: string;
};

export const PlaceholderBlock = ({ title, description }: Props) => {
  return (
    <Card>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
    </Card>
  );
};

const styles = StyleSheet.create({
  title: {
    fontWeight: "700",
    color: colors.text,
  },
  description: {
    ...secondaryItalic,
    color: colors.mutedText,
    lineHeight: 20,
  },
  container: {
    gap: spacing.sm,
  },
});



