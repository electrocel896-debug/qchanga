import { Platform, ViewStyle } from "react-native";

import { colors } from "@/theme/colors";

export const webGradientBackground = Platform.select({
  web: {
    backgroundImage:
      "radial-gradient(circle at 78% 12%, rgba(109,74,255,0.30), transparent 24%), radial-gradient(circle at 7% 76%, rgba(255,140,0,0.22), transparent 28%), radial-gradient(circle at 88% 84%, rgba(37,99,255,0.20), transparent 30%), linear-gradient(135deg, #FFFFFF 0%, #F8FAFF 42%, #EEF3FF 100%)",
  } as ViewStyle,
  default: {},
});

export const premiumContainer: ViewStyle = {
  maxWidth: 1040,
  width: "100%",
  alignSelf: "center",
};

export const premiumFormContainer: ViewStyle = {
  maxWidth: 860,
  width: "100%",
  alignSelf: "center",
};

export const cardFloating: ViewStyle = {
  backgroundColor: "rgba(255,255,255,0.86)",
  borderRadius: 26,
  borderWidth: 1,
  borderColor: "rgba(255,255,255,0.90)",
  shadowColor: "#5B3DF5",
  shadowOpacity: 0.26,
  shadowRadius: 38,
  shadowOffset: {
    width: 0,
    height: 18,
  },
  elevation: 14,
};

export const cardFloatingStrong: ViewStyle = {
  ...cardFloating,
  backgroundColor: "rgba(255,255,255,0.92)",
  borderWidth: 1.5,
  borderColor: "rgba(91,61,245,0.34)",
  shadowColor: "#5B3DF5",
  shadowOpacity: 0.38,
  shadowRadius: 56,
  shadowOffset: {
    width: 0,
    height: 26,
  },
  elevation: 22,
};

export const cardFloatingMedium: ViewStyle = {
  ...cardFloating,
  backgroundColor: "rgba(255,255,255,0.88)",
  borderColor: "rgba(255,255,255,0.92)",
  shadowOpacity: 0.26,
  shadowRadius: 38,
  shadowOffset: {
    width: 0,
    height: 16,
  },
  elevation: 12,
};

export const cardFloatingSubtle: ViewStyle = {
  backgroundColor: "rgba(255,255,255,0.84)",
  borderRadius: 18,
  borderWidth: 1,
  borderColor: "rgba(18,59,122,0.12)",
  shadowColor: "#5B3DF5",
  shadowOpacity: 0.14,
  shadowRadius: 22,
  shadowOffset: {
    width: 0,
    height: 8,
  },
  elevation: 5,
};

export const cardPremium: ViewStyle = {
  ...cardFloatingStrong,
  borderRadius: 28,
};

export const webPremiumShadow = Platform.select({
  web: {
    boxShadow:
      "0 26px 64px rgba(91, 61, 245, 0.24), 0 12px 28px rgba(15, 23, 42, 0.13), 0 0 46px rgba(91, 61, 245, 0.10)",
  } as ViewStyle,
  default: {},
});

export const webStrongShadow = Platform.select({
  web: {
    boxShadow:
      "0 34px 90px rgba(91, 61, 245, 0.30), 0 16px 38px rgba(15, 23, 42, 0.18), 0 0 56px rgba(255, 140, 0, 0.10)",
    filter: "drop-shadow(0 18px 26px rgba(91, 61, 245, 0.14))",
  } as ViewStyle,
  default: {},
});

export const webMediumShadow = Platform.select({
  web: {
    boxShadow:
      "0 22px 55px rgba(91, 61, 245, 0.22), 0 10px 24px rgba(15, 23, 42, 0.13)",
  } as ViewStyle,
  default: {},
});

export const webSubtleShadow = Platform.select({
  web: {
    boxShadow:
      "0 12px 28px rgba(91, 61, 245, 0.12), 0 5px 14px rgba(15, 23, 42, 0.08)",
  } as ViewStyle,
  default: {},
});

export const glassSurface = Platform.select({
  web: {
    backdropFilter: "blur(16px)",
  } as ViewStyle,
  default: {},
});

export const cinematicHero = Platform.select({
  web: {
    backgroundImage:
      "radial-gradient(circle at 88% 18%, rgba(109,74,255,0.35) 0%, rgba(109,74,255,0.00) 32%), radial-gradient(circle at 8% 90%, rgba(255,140,0,0.22) 0%, rgba(255,140,0,0.00) 30%), linear-gradient(135deg, #FFFFFF 0%, #F8FAFF 48%, #EEF3FF 100%)",
  } as ViewStyle,
  default: {},
});

export const darkGlassCard: ViewStyle = {
  backgroundColor: "rgba(255,255,255,0.90)",
  borderWidth: 1.5,
  borderColor: "rgba(91,61,245,0.26)",
  shadowColor: "#5B3DF5",
  shadowOpacity: 0.34,
  shadowRadius: 48,
  shadowOffset: {
    width: 0,
    height: 22,
  },
  elevation: 18,
};
