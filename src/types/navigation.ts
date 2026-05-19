import { NavigationProp, NavigatorScreenParams, ParamListBase } from "@react-navigation/native";
import { NativeStackNavigationProp, NativeStackScreenProps } from "@react-navigation/native-stack";

export type AuthStackParamList = {
  Splash: undefined;
  Login: undefined;
  Register: { legalAccepted?: boolean; legalAcceptedAt?: string } | undefined;
  Terms: { fromRegister?: boolean } | undefined;
  Privacy: undefined;
};

export type AppModeStackParamList = {
  ModeSelection: undefined;
  Notifications: undefined;
  JobChat: { jobId: string; chatId?: string };
  ClientFlow: NavigatorScreenParams<ClientStackParamList> | undefined;
  WorkerFlow: NavigatorScreenParams<WorkerStackParamList> | undefined;
};

export type ClientStackParamList = {
  ClientHome: undefined;
  CreateJob: undefined;
  MyJobs: undefined;
  Profile: undefined;
  Settings: undefined;
  Notifications: undefined;
  JobDetail: { jobId: string };
  ClientJobHistory: undefined;
  ViewApplicants: { jobId: string };
  SelectWorker: { jobId: string };
  RateWorker: { jobId: string; workerId: string };
  JobChat: { jobId: string; chatId?: string };
  EditProfile: undefined;
  WorkerVerification: undefined;
  Terms: { fromRegister?: boolean } | undefined;
  Privacy: undefined;
  DeleteAccount: undefined;
  Support: undefined;
  SupportHelpSuggestions: undefined;
  SupportReports: undefined;
};

export type WorkerStackParamList = {
  CompleteProfile: undefined;
  WorkerReviewStatus: undefined;
  WorkerHome: undefined;
  AvailableJobs: undefined;
  AssignedJobs: undefined;
  Notifications: undefined;
  Profile: undefined;
  Settings: undefined;
  WorkerJobDetail: { jobId: string };
  JobRadar: undefined;
  MyApplications: undefined;
  WorkerVerification: undefined;
  RateClient: { jobId: string; clientId: string };
  JobChat: { jobId: string; chatId?: string };
  EditProfile: undefined;
  Terms: { fromRegister?: boolean } | undefined;
  Privacy: undefined;
  DeleteAccount: undefined;
  Support: undefined;
  SupportHelpSuggestions: undefined;
  SupportReports: undefined;
};

export type AdminStackParamList = {
  AdminHome: undefined;
  AdminJobDetail: { jobId: string };
  AdminWorkerVerifications: undefined;
};

export type AuthScreenProps<T extends keyof AuthStackParamList> = NativeStackScreenProps<
  AuthStackParamList,
  T
>;

export type ClientStackScreenProps<T extends keyof ClientStackParamList> = NativeStackScreenProps<
  ClientStackParamList,
  T
>;

export type WorkerStackScreenProps<T extends keyof WorkerStackParamList> = NativeStackScreenProps<
  WorkerStackParamList,
  T
>;

export type WorkerCompleteProfileNavigationProp = NativeStackNavigationProp<
  WorkerStackParamList,
  "CompleteProfile"
>;

export type AdminStackScreenProps<T extends keyof AdminStackParamList> = NativeStackScreenProps<
  AdminStackParamList,
  T
>;

export type SharedProfileNavigationProp = NavigationProp<
  ParamListBase & {
    EditProfile: undefined;
    WorkerVerification: undefined;
    Settings: undefined;
    Terms: { fromRegister?: boolean } | undefined;
    Support: undefined;
  }
>;

export type SharedSupportNavigationProp = NavigationProp<
  ParamListBase & {
    SupportHelpSuggestions: undefined;
    SupportReports: undefined;
  }
>;

export type SharedEditProfileNavigationProp =
  | NativeStackNavigationProp<ClientStackParamList, "EditProfile">
  | NativeStackNavigationProp<WorkerStackParamList, "EditProfile">;

export type AppModeNavigationProp = NativeStackNavigationProp<AppModeStackParamList>;
