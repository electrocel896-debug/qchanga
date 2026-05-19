import { createNativeStackNavigator } from "@react-navigation/native-stack";

import { EditProfileScreen } from "@/screens/common/EditProfileScreen";
import { DeleteAccountScreen } from "@/screens/common/DeleteAccountScreen";
import { NotificationsScreen } from "@/screens/common/NotificationsScreen";
import { ProfileScreen } from "@/screens/common/ProfileScreen";
import { SettingsScreen } from "@/screens/common/SettingsScreen";
import {
  SupportHelpSuggestionsScreen,
  SupportReportsScreen,
  SupportScreen,
} from "@/screens/common/SupportScreen";
import { CreateJobScreen } from "@/screens/client/CreateJobScreen";
import { ClientHomeScreen } from "@/screens/client/HomeScreen";
import { ClientJobHistoryScreen } from "@/screens/client/JobHistoryScreen";
import { ClientJobDetailScreen } from "@/screens/client/JobDetailScreen";
import { MyJobsScreen } from "@/screens/client/MyJobsScreen";
import { RateWorkerScreen } from "@/screens/client/RateWorkerScreen";
import { SelectWorkerScreen } from "@/screens/client/SelectWorkerScreen";
import { ViewApplicantsScreen } from "@/screens/client/ViewApplicantsScreen";
import { JobChatScreen } from "@/screens/shared/JobChatScreen";
import { PrivacyScreen } from "@/screens/auth/PrivacyScreen";
import { TermsScreen } from "@/screens/auth/TermsScreen";
import { WorkerVerificationScreen } from "@/screens/WorkerVerificationScreen";
import { ClientStackParamList } from "@/types/navigation";

const Stack = createNativeStackNavigator<ClientStackParamList>();

const ClientNotificationsScreen = () => <NotificationsScreen detailRouteName="JobDetail" />;

export const ClientNavigator = () => {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false, headerBackVisible: false, headerLeft: () => null }}>
      <Stack.Screen name="ClientHome" component={ClientHomeScreen} />
      <Stack.Screen name="CreateJob" component={CreateJobScreen} />
      <Stack.Screen name="MyJobs" component={MyJobsScreen} />
      <Stack.Screen name="Notifications" component={ClientNotificationsScreen} />
      <Stack.Screen name="Profile" component={ProfileScreen} />
      <Stack.Screen name="Settings" component={SettingsScreen} options={{ title: "Configuracion" }} />
      <Stack.Screen name="JobDetail" component={ClientJobDetailScreen} options={{ title: "Detalle de la changa" }} />
      <Stack.Screen name="ClientJobHistory" component={ClientJobHistoryScreen} options={{ title: "Historial de changas" }} />
      <Stack.Screen name="ViewApplicants" component={ViewApplicantsScreen} options={{ title: "Postulantes" }} />
      <Stack.Screen name="SelectWorker" component={SelectWorkerScreen} options={{ title: "Elegir changero" }} />
      <Stack.Screen name="RateWorker" component={RateWorkerScreen} options={{ title: "Calificar" }} />
      <Stack.Screen name="JobChat" component={JobChatScreen} options={{ title: "Chat" }} />
      <Stack.Screen name="EditProfile" component={EditProfileScreen} options={{ title: "Editar perfil" }} />
      <Stack.Screen
        name="WorkerVerification"
        component={WorkerVerificationScreen}
        options={{ title: "Verificar identidad" }}
      />
      <Stack.Screen name="Terms" component={TermsScreen} options={{ title: "Condiciones legales" }} />
      <Stack.Screen name="Privacy" component={PrivacyScreen} options={{ title: "Politica de privacidad" }} />
      <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} options={{ title: "Eliminar cuenta" }} />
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
