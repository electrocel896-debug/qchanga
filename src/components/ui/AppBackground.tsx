import { Platform, StyleSheet, View } from "react-native";

const isWeb = Platform.OS === "web";

export const AppBackground = () => (
  <>
    <View pointerEvents="none" style={styles.backgroundWash} />
    <View pointerEvents="none" style={styles.orangeGlow} />
    <View pointerEvents="none" style={styles.violetGlow} />
    <View pointerEvents="none" style={styles.blueGlow} />
    <View pointerEvents="none" style={styles.orangeWave} />
  </>
);

const styles = StyleSheet.create({
  backgroundWash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#FFFFFF",
    opacity: 0.38,
  },
  orangeGlow: {
    position: "absolute",
    width: isWeb ? 500 : 280,
    height: isWeb ? 500 : 280,
    borderRadius: isWeb ? 250 : 140,
    backgroundColor: "rgba(255,140,0,0.22)",
    top: isWeb ? -160 : -92,
    right: isWeb ? "18%" : -88,
  },
  violetGlow: {
    position: "absolute",
    width: isWeb ? 520 : 300,
    height: isWeb ? 520 : 300,
    borderRadius: isWeb ? 260 : 150,
    backgroundColor: "rgba(91,61,245,0.20)",
    top: isWeb ? -120 : 72,
    right: isWeb ? "6%" : -130,
  },
  blueGlow: {
    position: "absolute",
    width: isWeb ? 560 : 320,
    height: isWeb ? 560 : 320,
    borderRadius: isWeb ? 280 : 160,
    backgroundColor: "rgba(37,99,255,0.14)",
    bottom: isWeb ? -220 : -140,
    left: isWeb ? "16%" : -130,
  },
  orangeWave: {
    position: "absolute",
    left: -80,
    right: -80,
    bottom: -112,
    height: 210,
    borderTopLeftRadius: 260,
    borderTopRightRadius: 260,
    backgroundColor: "rgba(255,140,0,0.08)",
  },
});
