import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { EditProfileScreen } from "@/screens/common/EditProfileScreen";
import { NotificationsScreen } from "@/screens/common/NotificationsScreen";
import { ProfileScreen } from "@/screens/common/ProfileScreen";
import {
  SupportHelpSuggestionsScreen,
  SupportReportsScreen,
  SupportScreen,
} from "@/screens/common/SupportScreen";
import { WorkerVerificationScreen } from "@/screens/WorkerVerificationScreen";
import { AvailableJobsScreen } from "@/screens/worker/AvailableJobsScreen";
import { WorkerHomeScreen } from "@/screens/worker/HomeScreen";
import { JobRadarScreen } from "@/screens/worker/JobRadarScreen";
import { WorkerJobDetailScreen } from "@/screens/worker/JobDetailScreen";
import { MyApplicationsScreen } from "@/screens/worker/MyApplicationsScreen";
import { MyAssignedJobsScreen } from "@/screens/worker/MyAssignedJobsScreen";
import { RateClientScreen } from "@/screens/worker/RateClientScreen";
import { JobChatScreen } from "@/screens/shared/JobChatScreen";
import { WorkerStackParamList } from "@/types/navigation";

const Stack = createNativeStackNavigator<WorkerStackParamList>();

const WorkerNotificationsScreen = () => <NotificationsScreen detailRouteName="WorkerJobDetail" />;

export const WorkerNavigator = () => {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, headerBackVisible: false, headerLeft: () => null }}>
      <Stack.Screen name="WorkerHome" component={WorkerHomeScreen} />
      <Stack.Screen name="AvailableJobs" component={AvailableJobsScreen} />
      <Stack.Screen name="AssignedJobs" component={MyAssignedJobsScreen} />
      <Stack.Screen name="Notifications" component={WorkerNotificationsScreen} />
      <Stack.Screen name="Profile" component={ProfileScreen} />
      <Stack.Screen name="WorkerJobDetail" component={WorkerJobDetailScreen} options={{ title: "Detalle de la changa" }} />
      <Stack.Screen name="JobRadar" component={JobRadarScreen} options={{ title: "Radar de changas" }} />
      <Stack.Screen name="MyApplications" component={MyApplicationsScreen} options={{ title: "Mis postulaciones" }} />
      <Stack.Screen
        name="WorkerVerification"
        component={WorkerVerificationScreen}
        options={{ title: "Verificar identidad" }}
      />
      <Stack.Screen name="RateClient" component={RateClientScreen} options={{ title: "Calificar" }} />
      <Stack.Screen name="JobChat" component={JobChatScreen} options={{ title: "Chat" }} />
      <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ title: "Editar perfil" }} />
      <Stack.Screen name="Support" component={SupportScreen} options={{ title: "Soporte" }} />
      <Stack.Screen
        name="SupportHelpSuggestions"
        component={SupportHelpSuggestionsScreen}
        options={{ title: "Ayuda y sugerencias" }}
      />
      <Stack.Screen name="SupportReports" component={SupportReportsScreen} options={{ title: "Denunciar un problema" }} />
    </Stack.Navigator>
  );
};
