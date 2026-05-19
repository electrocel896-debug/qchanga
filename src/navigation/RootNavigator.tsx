import { ActivityIndicator, View } from "react-native";

import { AdminNavigator } from "@/navigation/AdminNavigator";
import { AppModeNavigator } from "@/navigation/AppModeNavigator";
import { AuthNavigator } from "@/navigation/AuthNavigator";
import { TermsScreen } from "@/screens/auth/TermsScreen";
import { VerifyEmailScreen } from "@/screens/auth/VerifyEmailScreen";
import { WorkerVerificationScreen } from "@/screens/WorkerVerificationScreen";
import { useAuth } from "@/hooks/useAuth";
import { colors } from "@/theme/colors";

void WorkerVerificationScreen;

export const RootNavigator = () => {
  const { isInitializing, firebaseUser, profile, hasRequestedAppEntry, registrationPendingVerification } = useAuth();

  if (registrationPendingVerification) {
    return <AuthNavigator initialRouteName="Register" />;
  }

  if (!hasRequestedAppEntry) {
    return <AuthNavigator />;
  }

  if (isInitializing) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  if (!firebaseUser) {
    return <AuthNavigator />;
  }

  if (!firebaseUser.emailVerified) {
    return <VerifyEmailScreen />;
  }

  if (!profile) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  if (profile.termsAccepted !== true || profile.privacyAccepted !== true) {
    return <TermsScreen />;
  }

  if (profile?.role === "admin") {
    return <AdminNavigator />;
  }

  return <AppModeNavigator />;
};
