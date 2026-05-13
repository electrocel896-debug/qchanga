import { Image, ScrollView, StyleSheet, Text, View } from "react-native";

import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";

type Props = {
  images?: string[];
};

export const JobImages = ({ images }: Props) => {
  const visibleImages = images?.filter(Boolean) ?? [];

  if (visibleImages.length === 0) {
    return null;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Imagenes</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.list}>
        {visibleImages.map((uri) => (
          <Image key={uri} source={{ uri }} style={styles.image} />
        ))}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  title: {
    color: colors.text,
    fontWeight: "700",
  },
  list: {
    gap: spacing.sm,
  },
  image: {
    width: 160,
    height: 120,
    borderRadius: 8,
    backgroundColor: colors.border,
  },
});


