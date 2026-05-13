import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { useCallback } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { colors } from "@/theme/colors";
import { ClientStackScreenProps } from "@/types/navigation";

export const ClientHomeScreen = () => {
  const navigation = useNavigation<ClientStackScreenProps<"ClientHome">["navigation"]>();

  useFocusEffect(
    useCallback(() => {
      navigation.replace("MyJobs");
      return undefined;
    }, [navigation]),
  );

  return (
    <View style={styles.container}>
      <ActivityIndicator color={colors.accent} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
});
