import { PropsWithChildren, ReactNode } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import { SafeAreaView } from "react-native-safe-area-context";

import { NotificationBell } from "@/components/NotificationBell";
import { AppBackground } from "@/components/ui/AppBackground";
import { useAuth } from "@/hooks/useAuth";
import { colors } from "@/theme/colors";
import { cardFloatingMedium, glassSurface, premiumContainer, webGradientBackground, webMediumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic, typography } from "@/theme/typography";

type Props = PropsWithChildren<{
  title: string;
  subtitle?: string;
  mobileTitle?: string;
  mobileSubtitle?: string;
  scrollable?: boolean;
  hideRolePill?: boolean;
  backgroundColor?: string;
  headerLeft?: ReactNode;
  hideBackHeader?: boolean;
  stickyHeader?: boolean;
  contentMaxWidth?: number;
  compactMobile?: boolean;
  compactMobileOnly?: boolean;
  denseMobile?: boolean;
  legalHeaderCompactMobile?: boolean;
}>;

export const Screen = ({
  title,
  subtitle,
  mobileTitle,
  mobileSubtitle,
  scrollable = true,
  hideRolePill = false,
  backgroundColor,
  headerLeft,
  hideBackHeader = false,
  stickyHeader = false,
  contentMaxWidth,
  compactMobile = false,
  compactMobileOnly = false,
  denseMobile = false,
  legalHeaderCompactMobile = false,
  children,
}: Props) => {
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const { profile } = useAuth();
  const roleLabel = profile?.role === "admin" ? "Modo admin" : null;
  const isSmallMobileScreen = Platform.OS !== "web" && width <= 600;
  const useCompactMobile = (compactMobile || compactMobileOnly || denseMobile) && Platform.OS !== "web";
  const useDenseMobile = denseMobile && Platform.OS !== "web";
  const useCompactWeb = compactMobile && Platform.OS === "web";
  const useLegalHeaderCompactMobile = legalHeaderCompactMobile && isSmallMobileScreen;
  const displayTitle = isSmallMobileScreen && mobileTitle ? mobileTitle : title;
  const displaySubtitle = isSmallMobileScreen && mobileSubtitle ? mobileSubtitle : subtitle;
  const defaultHeaderLeft =
    headerLeft ??
    (!hideBackHeader ? (
      <TouchableOpacity
        accessibilityLabel="Volver"
        onPress={() => navigation.goBack()}
        style={[styles.backButton, useLegalHeaderCompactMobile && styles.backButtonLegalCompactMobile]}
      >
        <MaterialCommunityIcons name="chevron-left" size={useLegalHeaderCompactMobile ? 26 : 30} color={colors.primary} />
      </TouchableOpacity>
    ) : null);

  const content = (
    <View
      style={[
        styles.content,
        useCompactMobile && styles.contentCompactMobile,
        useDenseMobile && styles.contentDenseMobile,
        useCompactWeb && styles.contentCompactWeb,
        contentMaxWidth ? { maxWidth: contentMaxWidth } : undefined,
        !scrollable && styles.staticContent,
      ]}
    >
      <View
        style={[
          styles.header,
          useCompactMobile && styles.headerCompactMobile,
          useDenseMobile && styles.headerDenseMobile,
          useLegalHeaderCompactMobile && styles.headerLegalCompactMobile,
          useCompactWeb && styles.headerCompactWeb,
          stickyHeader && Platform.OS === "web" && styles.headerStickyWeb,
          glassSurface,
          webMediumShadow,
        ]}
      >
        {roleLabel && !hideRolePill ? (
          <View style={styles.rolePill}>
            <Text style={styles.roleText}>{roleLabel}</Text>
          </View>
        ) : null}
        <View style={styles.titleRow}>
          {defaultHeaderLeft ? <View style={styles.headerLeft}>{defaultHeaderLeft}</View> : null}
          <Text
            style={[
              styles.title,
              useCompactMobile && styles.titleCompactMobile,
              useDenseMobile && styles.titleDenseMobile,
              useLegalHeaderCompactMobile && styles.titleLegalCompactMobile,
              useCompactWeb && styles.titleCompactWeb,
            ]}
            numberOfLines={useLegalHeaderCompactMobile ? 2 : undefined}
          >
            {displayTitle}
          </Text>
          {profile ? <NotificationBell /> : null}
        </View>
        {displaySubtitle ? (
          <Text
            style={[
              styles.subtitle,
              useCompactMobile && styles.subtitleCompactMobile,
              useDenseMobile && styles.subtitleDenseMobile,
              useLegalHeaderCompactMobile && styles.subtitleLegalCompactMobile,
            ]}
            numberOfLines={useLegalHeaderCompactMobile ? 2 : useCompactMobile ? 1 : undefined}
          >
            {displaySubtitle}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );

  return (
    <SafeAreaView style={[styles.safeArea, webGradientBackground, getBackgroundStyle(backgroundColor)]}>
      <AppBackground />
      {scrollable ? (
        <ScrollView style={[styles.scroll, getBackgroundStyle(backgroundColor)]}>{content}</ScrollView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
};

const getBackgroundStyle = (backgroundColor?: string): ViewStyle | undefined =>
  backgroundColor ? { backgroundColor } : undefined;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  ambientTop: {
    position: "absolute",
    top: -90,
    left: -40,
    right: -40,
    height: 220,
    backgroundColor: "rgba(255,140,0,0.16)",
    transform: [{ rotate: "-5deg" }],
  },
  ambientBand: {
    position: "absolute",
    top: 90,
    left: -80,
    right: -80,
    height: 150,
    backgroundColor: "rgba(37,99,255,0.14)",
    transform: [{ rotate: "7deg" }],
  },
  ambientGlow: {
    position: "absolute",
    top: 0,
    right: 0,
    width: "45%",
    height: "52%",
    backgroundColor: "rgba(109,74,255,0.16)",
  },
  ambientViolet: {
    position: "absolute",
    bottom: 40,
    left: -40,
    width: "52%",
    height: "38%",
    backgroundColor: "rgba(255,140,0,0.12)",
  },
  scroll: {
    backgroundColor: "transparent",
  },
  content: {
    ...premiumContainer,
    padding: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  contentCompactMobile: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  contentDenseMobile: {
    paddingHorizontal: 12,
    paddingTop: 2,
    paddingBottom: spacing.xs,
    gap: 8,
  },
  contentCompactWeb: {
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  staticContent: {
    flex: 1,
  },
  header: {
    ...cardFloatingMedium,
    gap: spacing.xs,
    borderRadius: 26,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    overflow: "hidden",
  },
  headerCompactMobile: {
    borderRadius: 24,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: 2,
  },
  headerDenseMobile: {
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 0,
  },
  headerLegalCompactMobile: {
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    gap: 3,
  },
  headerCompactWeb: {
    borderRadius: 28,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.xs,
  },
  headerStickyWeb: {
    position: "sticky",
    top: 8,
    zIndex: 20,
  } as unknown as ViewStyle,
  headerLeft: {
    flexShrink: 0,
  },
  rolePill: {
    alignSelf: "flex-start",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,167,38,0.32)",
    backgroundColor: "rgba(255,140,0,0.16)",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  roleText: {
    color: "#FF8C00",
    fontSize: 12,
    fontWeight: "700",
  },
  title: {
    flex: 1,
    fontSize: typography.title + 4,
    fontWeight: "900",
    color: colors.primary,
    letterSpacing: 0,
    lineHeight: 34,
  },
  titleCompactMobile: {
    fontSize: 23,
    lineHeight: 28,
  },
  titleDenseMobile: {
    fontSize: 21,
    lineHeight: 25,
  },
  titleLegalCompactMobile: {
    fontSize: 20,
    lineHeight: 24,
  },
  titleCompactWeb: {
    fontSize: 28,
    lineHeight: 34,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  subtitle: {
    ...secondaryItalic,
    maxWidth: 720,
    fontSize: 14,
    lineHeight: 20,
    color: colors.mutedText,
    fontWeight: "600",
  },
  subtitleCompactMobile: {
    fontSize: 13,
    lineHeight: 17,
  },
  subtitleDenseMobile: {
    fontSize: 12,
    lineHeight: 15,
  },
  subtitleLegalCompactMobile: {
    fontSize: 12,
    lineHeight: 16,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.10)",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 8,
  },
  backButtonLegalCompactMobile: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
});



