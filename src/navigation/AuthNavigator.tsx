import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { LoginScreen } from "@/screens/auth/LoginScreen";
import { PrivacyScreen } from "@/screens/auth/PrivacyScreen";
import { RegisterScreen } from "@/screens/auth/RegisterScreen";
import SplashScreen from "@/screens/auth/SplashScreen";
import { TermsScreen } from "@/screens/auth/TermsScreen";
import { AuthStackParamList } from "@/types/navigation";

const Stack = createNativeStackNavigator<AuthStackParamList>();

type Props = {
  initialRouteName?: keyof AuthStackParamList;
};

export const AuthNavigator = ({ initialRouteName = "Splash" }: Props) => {
  return (
    <Stack.Navigator initialRouteName={initialRouteName} screenOptions={{ headerBackVisible: false, headerLeft: () => null }}>
      <Stack.Screen
        name="Splash"
        component={SplashScreen}
        options={{
          headerShown: false,
          headerBackVisible: false,
          headerTitle: "",
          gestureEnabled: false,
        }}
      />
      <Stack.Screen
        name="Login"
        component={LoginScreen}
        options={{
          headerShown: false,
          headerBackVisible: false,
          headerTitle: "",
          gestureEnabled: false,
        }}
      />
      <Stack.Screen name="Register" component={RegisterScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Terms" component={TermsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="Privacy" component={PrivacyScreen} options={{ headerShown: false }} />
    </Stack.Navigator>
  );
};
