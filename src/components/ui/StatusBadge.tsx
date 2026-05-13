import { StyleSheet, Text, View } from "react-native";

import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";

type Props = {
  status: string;
};

export const StatusBadge = ({ status }: Props) => {
  return (
    <View style={styles.badge}>
      <Text style={styles.label}>{status}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,140,0,0.16)",
    borderRadius: 999,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 2,
    borderWidth: 1,
    borderColor: "rgba(255,167,38,0.34)",
    shadowColor: "#FF8C00",
    shadowOpacity: 0.24,
    shadowRadius: 14,
    shadowOffset: {
      width: 0,
      height: 6,
    },
  },
  label: {
    color: "#FF8C00",
    fontSize: 12,
    fontWeight: "900",
    textTransform: "capitalize",
  },
});


