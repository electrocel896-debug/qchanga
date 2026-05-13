import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { AdminHomeScreen } from "@/screens/admin/AdminHomeScreen";
import { AdminJobDetailScreen } from "@/screens/admin/AdminJobDetailScreen";
import { AdminWorkerVerificationsScreen } from "@/screens/admin/AdminWorkerVerificationsScreen";
import { AdminStackParamList } from "@/types/navigation";

const Stack = createNativeStackNavigator<AdminStackParamList>();

export const AdminNavigator = () => {
  return (
    <Stack.Navigator screenOptions={{ headerBackVisible: false, headerLeft: () => null }}>
      <Stack.Screen name="AdminHome" component={AdminHomeScreen} options={{ title: "Admin" }} />
      <Stack.Screen name="AdminJobDetail" component={AdminJobDetailScreen} options={{ title: "Changa" }} />
      <Stack.Screen
        name="AdminWorkerVerifications"
        component={AdminWorkerVerificationsScreen}
        options={{ title: "Verificaciones" }}
      />
    </Stack.Navigator>
  );
};
