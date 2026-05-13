import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { ClientNavigator } from "@/navigation/ClientNavigator";
import { WorkerNavigator } from "@/navigation/WorkerNavigator";
import { ModeSelectionScreen } from "@/screens/common/ModeSelectionScreen";
import { NotificationsScreen } from "@/screens/common/NotificationsScreen";
import { JobChatScreen } from "@/screens/shared/JobChatScreen";
import { AppModeStackParamList } from "@/types/navigation";

const Stack = createNativeStackNavigator<AppModeStackParamList>();

export const AppModeNavigator = () => {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        headerBackVisible: false,
        headerLeft: () => null,
        headerTitleStyle: { fontSize: 18 },
      }}
    >
      <Stack.Screen name="ModeSelection" component={ModeSelectionScreen} />
      <Stack.Screen name="Notifications" component={NotificationsScreen} options={{ title: "Avisos" }} />
      <Stack.Screen name="JobChat" component={JobChatScreen} options={{ title: "Chat" }} />
      <Stack.Screen name="ClientFlow" component={ClientNavigator} />
      <Stack.Screen name="WorkerFlow" component={WorkerNavigator} options={{ title: "Modo changero" }} />
    </Stack.Navigator>
  );
};
