import { useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { Alert, Image, Platform, StyleSheet, Text, View } from "react-native";
import { Pressable, TextInput } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { collection, doc, serverTimestamp, writeBatch } from "firebase/firestore";

import { db } from "@/config/firebase";
import { appConfig } from "@/config/env";
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { useWorkerVerification } from "@/hooks/useWorkerVerification";
import { normalizeDni } from "@/services/userService";
import { sumsubKycClient } from "@/services/sumsubKycClient";
import { workerVerificationService } from "@/services/workerVerificationService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { WorkerStackScreenProps } from "@/types/navigation";

type VerificationImageKind = "dni-front" | "dni-back" | "selfie";
type SumsubVerificationStatus = "pending" | "approved" | "rejected";
type SumsubKycStatus = "pending" | "in_review" | "approved" | "rejected";
type SumsubLaunchResult = {
  status?: string;
  success?: boolean;
  userId?: string;
  externalUserId?: string;
  applicantId?: string | null;
  reviewStatus?: string;
  reviewAnswer?: string;
  kycStatus?: SumsubKycStatus;
  verificationStatus?: SumsubVerificationStatus;
  isIdentityVerified?: boolean;
  canWork?: boolean;
  approvedByBackend?: boolean;
  reviewResult?: {
    reviewAnswer?: string;
  };
  [key: string]: unknown;
};

const SHOW_KYC_DEBUG = appConfig.showKycDebug;
const logKycDebug = (...args: unknown[]) => {
  if (SHOW_KYC_DEBUG) {
    console.log(...args);
  }
};

const formatBirthDateInput = (value: string) => {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  const day = digits.slice(0, 2);
  const month = digits.slice(2, 4);
  const year = digits.slice(4, 8);

  if (digits.length <= 2) {
    return day;
  }

  if (digits.length <= 4) {
    return `${day}/${month}`;
  }

  return `${day}/${month}/${year}`;
};

const isValidBirthDate = (value: string) => {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    return false;
  }

  const [dayValue, monthValue, yearValue] = value.split("/").map(Number);
  const date = new Date(yearValue, monthValue - 1, dayValue);

  return (
    date.getFullYear() === yearValue &&
    date.getMonth() === monthValue - 1 &&
    date.getDate() === dayValue
  );
};

const getMimeTypeFromUri = (imageUri: string) => {
  const extension = imageUri.split(".").pop()?.split("?")[0]?.toLowerCase() || "jpg";

  switch (extension) {
    case "png":
      return "image/png";
    case "webp":
      return "image/webp";
    case "heic":
    case "heif":
      return "image/heic";
    default:
      return "image/jpeg";
  }
};

const uploadVerificationImage = async (
  kind: VerificationImageKind,
  imageUri: string,
  onProgress: (progress: number) => void,
) => {
  if (!SHOW_KYC_DEBUG) {
    throw new Error("La verificaciÃƒÂ³n manual solo estÃƒÂ¡ habilitada en DEV/debug.");
  }

  const cloudName = appConfig.cloudinary.cloudName;
  const uploadPreset = appConfig.cloudinary.uploadPreset;

  if (!cloudName || !uploadPreset) {
    throw new Error("Faltan las variables pÃºblicas de Cloudinary.");
  }

  const extension = imageUri.split(".").pop()?.split("?")[0]?.toLowerCase() || "jpg";
  const data = new FormData();

  onProgress(0);

  data.append(
    "file",
    {
      uri: imageUri,
      type: getMimeTypeFromUri(imageUri),
      name: `${kind}-${Date.now()}.${extension}`,
    } as any,
  );
  data.append("upload_preset", uploadPreset);
  data.append("folder", "qchanga/verifications");

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST",
    body: data,
  });

  const result = await response.json();

  if (!response.ok) {
    const message =
      typeof result?.error?.message === "string" ? result.error.message : "No se pudo subir la imagen.";
    throw new Error(message);
  }

  if (typeof result?.secure_url !== "string") {
    throw new Error("Cloudinary no devolviÃ³ una URL vÃ¡lida.");
  }

  onProgress(100);

  return result.secure_url;
};

const getResultText = (value: unknown, key: string) => {
  if (!value || typeof value !== "object" || !(key in value)) {
    return null;
  }

  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" ? field : null;
};

const sanitizeSumsubResult = (result: unknown) => {
  try {
    return JSON.parse(JSON.stringify(result ?? null)) as Record<string, unknown> | null;
  } catch {
    return {
      rawResult: String(result),
    };
  }
};

const isSumsubCancellation = (result: unknown) => {
  const payload = (result && typeof result === "object" ? result : {}) as SumsubLaunchResult;
  const status = (payload.status ?? getResultText(result, "newStatus") ?? "").toLowerCase();

  return status.includes("cancel");
};

const interpretSumsubResult = (
  result: unknown,
): {
  kycStatus: SumsubKycStatus;
  verificationStatus: SumsubVerificationStatus;
  isIdentityVerified: boolean;
  canWork: boolean;
  message: string;
} => {
  const payload = (result && typeof result === "object" ? result : {}) as SumsubLaunchResult;
  const status = (payload.status ?? getResultText(result, "newStatus") ?? "").toLowerCase();
  const reviewStatus = (payload.reviewStatus ?? "").toLowerCase();
  const reviewAnswer = (
    payload.reviewAnswer ??
    payload.reviewResult?.reviewAnswer ??
    getResultText(result, "reviewAnswer") ??
    ""
  ).toUpperCase();

  const approved =
    payload.approvedByBackend === true &&
    (reviewAnswer === "GREEN" ||
      status === "approved" ||
      status.includes("approved") ||
      payload.verificationStatus === "approved");
  const rejected =
    reviewAnswer === "RED" ||
    status === "rejected" ||
    status === "failed" ||
    status.includes("rejected") ||
    status.includes("failed");

  if (
    payload.verificationStatus === "approved" &&
    payload.kycStatus === "approved" &&
    payload.isIdentityVerified === true &&
    payload.canWork === true &&
    payload.approvedByBackend === true
  ) {
    return {
      kycStatus: "approved",
      verificationStatus: "approved",
      isIdentityVerified: true,
      canWork: true,
      message: "VerificaciÃ³n aprobada. Ya podÃ©s postularte.",
    };
  }

  if (approved) {
    return {
      kycStatus: "approved",
      verificationStatus: "approved",
      isIdentityVerified: true,
      canWork: true,
      message: "VerificaciÃ³n aprobada. Ya podÃ©s postularte.",
    };
  }

  if (rejected) {
    return {
      kycStatus: "rejected",
      verificationStatus: "rejected",
      isIdentityVerified: false,
      canWork: false,
      message: "No pudimos completar la verificaciÃ³n. IntentÃ¡ nuevamente.",
    };
  }

  return {
    kycStatus: reviewStatus === "init" ? "pending" : "in_review",
    verificationStatus: "pending",
    isIdentityVerified: false,
    canWork: false,
    message: "Proceso completado. Tu verificaciÃ³n estÃ¡ en revisiÃ³n.",
  };
};

const getClientWritableSumsubState = (interpreted: ReturnType<typeof interpretSumsubResult>) => ({
  kycStatus: interpreted.kycStatus,
  verificationStatus: interpreted.verificationStatus,
  isIdentityVerified: interpreted.isIdentityVerified,
  canWork: interpreted.canWork,
});

export const WorkerVerificationScreen = () => {
  const navigation = useNavigation<WorkerStackScreenProps<"WorkerVerification">["navigation"]>();
  const { profile, firebaseUser, refreshProfile } = useAuth();
  const { verification, loading: verificationLoading, refresh: refreshVerification } = useWorkerVerification();
  const [dni, setDni] = useState(profile?.dni ?? "");
  const [birthDate, setBirthDate] = useState(profile?.birthDate ?? "");
  const [reviewConsentAccepted, setReviewConsentAccepted] = useState(false);
  const [dniImageUri, setDniImageUri] = useState<string | null>(null);
  const [dniBackImageUri, setDniBackImageUri] = useState<string | null>(null);
  const [selfieImageUri, setSelfieImageUri] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isStartingSumsub, setIsStartingSumsub] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<Record<VerificationImageKind, number>>({
    "dni-front": 0,
    "dni-back": 0,
    selfie: 0,
  });
  const [isSaving, setIsSaving] = useState(false);
  const isPending = verification?.status === "pending";
  const isApproved = verification?.status === "approved";
  const canSubmitVerification = !verificationLoading && !isSaving && !isPending && !isApproved;

  const persistSumsubResult = async (result: unknown) => {
    const userId = profile?.id ?? firebaseUser?.uid;

    if (!userId) {
      throw new Error("No hay un usuario autenticado.");
    }

    const interpreted = interpretSumsubResult(result);
    const clientWritableState = getClientWritableSumsubState(interpreted);
    const sanitizedResult = sanitizeSumsubResult(result);
    const resultUserId = getResultText(result, "userId");
    const resultExternalUserId = getResultText(result, "externalUserId");
    const kycExternalUserId = resultExternalUserId ?? resultUserId ?? userId;
    const applicantId = getResultText(result, "applicantId");
    const kycSessionId = applicantId ?? userId;

    if (kycExternalUserId !== userId) {
      logKycDebug("[QCHANGA:sumsub] blocked KYC persistence for mismatched externalUserId", {
        uid: userId,
        hasResultUserId: Boolean(resultUserId),
        hasResultExternalUserId: Boolean(resultExternalUserId),
        hasApplicantId: Boolean(applicantId),
      });
      throw new Error("Sumsub devolviÃ³ datos de otro usuario. VerificaciÃ³n bloqueada.");
    }

    const batch = writeBatch(db);
    const verificationRef = doc(collection(db, "worker_verifications"));
    const userRef = doc(db, "users", userId);

    logKycDebug("[QCHANGA:sumsub] persisting KYC state", {
      uid: userId,
      verificationPath: verificationRef.path,
      userPath: userRef.path,
      interpreted,
      clientWritableState,
      hasSdkResult: Boolean(sanitizedResult),
    });

    if (clientWritableState.verificationStatus === "approved") {
      logKycDebug("[QCHANGA:sumsub] backend-approved KYC state detected; skipping client approval write", {
        uid: userId,
        hasApplicantId: Boolean(applicantId),
      });
      workerVerificationService.invalidate(userId);
      const [reloadedProfile] = await Promise.all([refreshProfile(userId), refreshVerification()]);

      logKycDebug("[QCHANGA:sumsub] profile reloaded after backend approval", {
        uid: userId,
        verificationStatus: reloadedProfile?.verificationStatus ?? null,
        kycStatus: reloadedProfile?.kycStatus ?? null,
        isIdentityVerified: reloadedProfile?.isIdentityVerified ?? null,
        canWork: reloadedProfile?.canWork ?? null,
        verifiedAt: reloadedProfile?.verifiedAt ?? null,
      });

      return interpreted;
    }

    batch.set(verificationRef, {
      uid: userId,
      userId,
      fullName: profile?.fullName ?? "",
      email: profile?.email?.toLowerCase?.() ?? "",
      role: profile?.role ?? "worker",
      provider: "sumsub",
      kycProvider: "sumsub",
      kycExternalUserId,
      kycSessionId,
      applicantId,
      status: clientWritableState.verificationStatus,
      verificationStatus: clientWritableState.verificationStatus,
      kycStatus: clientWritableState.kycStatus,
      rejectionReason: interpreted.verificationStatus === "rejected" ? interpreted.message : null,
      sumsubSdkResult: sanitizedResult,
      submittedAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(
      userRef,
      {
        kycProvider: "sumsub",
        kycExternalUserId,
        kycSessionId,
        kycStatus: clientWritableState.kycStatus,
        verificationStatus: clientWritableState.verificationStatus,
        isIdentityVerified: clientWritableState.isIdentityVerified,
        canWork: clientWritableState.canWork,
        canPostJobs: false,
        sumsubSdkResult: sanitizedResult,
        submittedAt: serverTimestamp(),
        verifiedAt: null,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    try {
      await batch.commit();
      logKycDebug("[QCHANGA:sumsub] KYC state persisted", {
        uid: userId,
        verificationStatus: clientWritableState.verificationStatus,
        kycStatus: clientWritableState.kycStatus,
      });
    } catch (error) {
      logKycDebug("[QCHANGA:sumsub] Firestore KYC persist failed", {
        uid: userId,
        code: typeof error === "object" && error && "code" in error ? String(error.code) : null,
        message: error instanceof Error ? error.message : String(error),
        verificationPath: verificationRef.path,
        userPath: userRef.path,
        attemptedState: clientWritableState,
      });
      throw error;
    }
    workerVerificationService.invalidate(userId);
    const [reloadedProfile] = await Promise.all([refreshProfile(userId), refreshVerification()]);

    logKycDebug("[QCHANGA:sumsub] profile reloaded after KYC persistence", {
      uid: userId,
      verificationStatus: reloadedProfile?.verificationStatus ?? null,
      kycStatus: reloadedProfile?.kycStatus ?? null,
      isIdentityVerified: reloadedProfile?.isIdentityVerified ?? null,
      canWork: reloadedProfile?.canWork ?? null,
      verifiedAt: reloadedProfile?.verifiedAt ?? null,
    });

    return interpreted;
  };

  const takeDocumentImage = async (onSelect: (uri: string) => void) => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      throw new Error("Necesitamos permiso de cÃ¡mara para tomar la foto del DNI.");
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      onSelect(result.assets[0].uri);
    }
  };

  const takeSelfie = async (onSelect: (uri: string) => void) => {
    if (Platform.OS === "web") {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]?.uri) {
        onSelect(result.assets[0].uri);
      }

      return;
    }

    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      throw new Error("Necesitamos permiso de cÃ¡mara para tomar la selfie.");
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      quality: 0.8,
      cameraType: ImagePicker.CameraType.front,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      onSelect(result.assets[0].uri);
    }
  };

  const handlePickDni = async () => {
    if (!canSubmitVerification) {
      return;
    }

    setSubmitError(null);
    setSuccessMessage(null);

    try {
      await takeDocumentImage(setDniImageUri);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo seleccionar la foto del DNI.");
    }
  };

  const handlePickDniBack = async () => {
    if (!canSubmitVerification) {
      return;
    }

    setSubmitError(null);
    setSuccessMessage(null);

    try {
      await takeDocumentImage(setDniBackImageUri);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo seleccionar la foto del dorso del DNI.");
    }
  };

  const handlePickSelfie = async () => {
    if (!canSubmitVerification) {
      return;
    }

    setSubmitError(null);
    setSuccessMessage(null);

    try {
      await takeSelfie(setSelfieImageUri);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo seleccionar la selfie.");
    }
  };

  const handleStartSumsub = async () => {
    if (!canSubmitVerification || isStartingSumsub) {
      return;
    }

    setSubmitError(null);
    setSuccessMessage(null);
    setIsStartingSumsub(true);

    try {
      const sdkResult = await sumsubKycClient.launchSumsubFlow();

      logKycDebug("[QCHANGA:sumsub] SDK launch result", {
        hasResult: Boolean(sdkResult),
      });

      if (isSumsubCancellation(sdkResult)) {
        throw new Error("La verificaciÃ³n fue cancelada. IntentÃ¡ nuevamente.");
      }

      const statusResult = await sumsubKycClient.getSumsubStatusAfterSdk();
      const result = statusResult ?? sdkResult;

      logKycDebug("[QCHANGA:sumsub] final result used for KYC persistence", {
        hasSdkResult: Boolean(sdkResult),
        hasStatusResult: Boolean(statusResult),
        usedBackendStatus: Boolean(statusResult),
      });

      const interpreted = await persistSumsubResult(result);

      setSuccessMessage(interpreted.message);

      if (interpreted.verificationStatus !== "rejected") {
        setTimeout(() => {
          if (navigation.canGoBack()) {
            navigation.goBack();
            return;
          }

          navigation.navigate("WorkerHome");
        }, 1200);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "No pudimos completar la verificaciÃ³n. IntentÃ¡ nuevamente.";

      console.log("[QCHANGA:sumsub] start failed", {
        message,
      });
      setSubmitError("No pudimos iniciar la verificaci\u00f3n. Intent\u00e1 nuevamente.");
      Alert.alert("Verificaci\u00f3n", "No pudimos iniciar la verificaci\u00f3n. Intent\u00e1 nuevamente.");
    } finally {
      setIsStartingSumsub(false);
    }
  };

  const handleGenerateSumsubTokenDiagnostic = async () => {
    if (!canSubmitVerification || isStartingSumsub) {
      return;
    }

    setSubmitError(null);
    setSuccessMessage(null);
    setIsStartingSumsub(true);

    try {
      const config = sumsubKycClient.getDiagnosticsConfig();
      const uid = firebaseUser?.uid ?? profile?.id ?? "sin-uid";
      const finalUrl = config.devApiUrl ? `${config.devApiUrl}/sumsub/access-token` : "undefined";

      Alert.alert(
        "DiagnÃ³stico Sumsub",
        `URL final: ${finalUrl}\nuid: ${uid}\nEXPO_PUBLIC_SUMSUB_DEV_API_URL: ${config.devApiUrl ?? "undefined"}`,
      );

      const { diagnostics } = await sumsubKycClient.createSumsubAccessTokenWithDiagnostics();

      Alert.alert("Sumsub", "Token Sumsub generado correctamente");
      logKycDebug("[QCHANGA:sumsub] token diagnostics", {
        usedLocalBackend: diagnostics.usedLocalBackend,
        hasAccessToken: diagnostics.hasAccessToken,
        httpStatus: diagnostics.httpStatus,
      });

      if (Platform.OS !== "web" && !config.isNativeSdkAvailable) {
        const message =
          "Sumsub requiere una Development Build/EAS Build. Expo Go solo permite probar la generaciÃ³n de token.";
        setSuccessMessage(message);
        Alert.alert("Sumsub SDK", message);
        return;
      }

      setSuccessMessage("Token Sumsub generado correctamente.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "No pudimos iniciar Sumsub.";

      logKycDebug("[QCHANGA:sumsub] start failed", message);
      setSubmitError(message);
      Alert.alert("Sumsub", message);
    } finally {
      setIsStartingSumsub(false);
    }
  };

  const handleCheckSumsubHealth = async () => {
    try {
      const config = sumsubKycClient.getDiagnosticsConfig();
      const finalUrl = config.devApiUrl ? `${config.devApiUrl}/health` : "undefined";

      Alert.alert("Health Sumsub", `URL final: ${finalUrl}`);
      const result = await sumsubKycClient.checkLocalBackendHealth();
      Alert.alert("Health Sumsub", `Respuesta: ${JSON.stringify(result)}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo consultar /health.";

      logKycDebug("[QCHANGA:sumsub] health failed", message);
      Alert.alert("Error Health Sumsub", message);
    }
  };

  const handleSubmit = async () => {
    if (!SHOW_KYC_DEBUG) {
      setSubmitError("La verificaciÃƒÂ³n manual solo estÃƒÂ¡ habilitada en DEV/debug. UsÃƒÂ¡ Sumsub.");
      return;
    }

    const userId = profile?.id ?? firebaseUser?.uid;

    if (!userId) {
      setSubmitError("No hay un usuario autenticado.");
      return;
    }

    if (isPending) {
      setSubmitError("Tu verificaciÃ³n ya estÃ¡ en revisiÃ³n.");
      return;
    }

    if (isApproved) {
      setSubmitError("Tu cuenta ya estÃ¡ verificada.");
      return;
    }

    const normalizedDni = normalizeDni(dni);

    if (!/^\d{7,8}$/.test(normalizedDni)) {
      setSubmitError("IngresÃ¡ un DNI vÃ¡lido de 7 u 8 nÃºmeros.");
      return;
    }

    if (profile?.dniNormalized && profile.dniNormalized !== normalizedDni) {
      setSubmitError("El DNI no coincide con el registrado en tu cuenta.");
      return;
    }

    const formattedBirthDate = formatBirthDateInput(birthDate);

    if (!formattedBirthDate) {
      setSubmitError("IngresÃ¡ tu fecha de nacimiento.");
      return;
    }

    if (!isValidBirthDate(formattedBirthDate)) {
      setSubmitError("IngresÃ¡ la fecha de nacimiento con formato DD/MM/AAAA.");
      return;
    }

    if (!reviewConsentAccepted) {
      setSubmitError("AceptÃ¡ el consentimiento de revisiÃ³n.");
      return;
    }

    if (!dniImageUri || !dniBackImageUri || !selfieImageUri) {
      setSubmitError("SubÃ­ el frente del DNI, el dorso del DNI y una selfie.");
      return;
    }

    setSubmitError(null);
    setSuccessMessage(null);
    setIsSaving(true);
    setUploadProgress({
      "dni-front": 0,
      "dni-back": 0,
      selfie: 0,
    });

    try {
      const [dniFrontUpload, dniBackUpload, selfieUpload] = await Promise.all([
        uploadVerificationImage("dni-front", dniImageUri, (progress) =>
          setUploadProgress((current) => ({ ...current, "dni-front": progress })),
        ),
        uploadVerificationImage("dni-back", dniBackImageUri, (progress) =>
          setUploadProgress((current) => ({ ...current, "dni-back": progress })),
        ),
        uploadVerificationImage("selfie", selfieImageUri, (progress) =>
          setUploadProgress((current) => ({ ...current, selfie: progress })),
        ),
      ]);

      const batch = writeBatch(db);
      const verificationRef = doc(collection(db, "worker_verifications"));
      const userRef = doc(db, "users", userId);

      batch.set(verificationRef, {
        uid: userId,
        userId,
        fullName: profile?.fullName ?? "",
        email: profile?.email?.toLowerCase?.() ?? "",
        firstName: profile?.fullName?.split(" ")[0] ?? "",
        lastName: profile?.fullName?.split(" ").slice(1).join(" ") ?? "",
        role: profile?.role ?? "worker",
        dni: normalizedDni,
        dniNormalized: normalizedDni,
        birthDate: formattedBirthDate,
        dniImage: dniFrontUpload,
        dniBackImage: dniBackUpload,
        selfieImage: selfieUpload,
        dniPhotoUrl: dniFrontUpload,
        dniFrontUrl: dniFrontUpload,
        dniBackPhotoUrl: dniBackUpload,
        dniBackUrl: dniBackUpload,
        selfieUrl: selfieUpload,
        reviewConsentAccepted: true,
        reviewConsentAcceptedAt: serverTimestamp(),
        status: "pending",
        verificationStatus: "pending",
        rejectionReason: null,
        reviewedAt: null,
        reviewedBy: null,
        approvedAt: null,
        submittedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(userRef, {
        dni: normalizedDni,
        dniNormalized: normalizedDni,
        birthDate: formattedBirthDate,
        dniPhotoUrl: dniFrontUpload,
        dniFrontUrl: dniFrontUpload,
        dniBackPhotoUrl: dniBackUpload,
        dniBackUrl: dniBackUpload,
        selfieUrl: selfieUpload,
        reviewConsentAccepted: true,
        reviewConsentAcceptedAt: serverTimestamp(),
        verificationStatus: "pending",
        isIdentityVerified: false,
        canWork: false,
        canPostJobs: false,
        kycStatus: "pending",
        kycProvider: "manual",
        submittedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (profile?.email) {
        batch.set(doc(db, "dniIndex", normalizedDni), {
          dni: normalizedDni,
          dniNormalized: normalizedDni,
          userId,
          email: profile.email.toLowerCase(),
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }

      await batch.commit();

      workerVerificationService.invalidate(userId);
      await refreshProfile(userId);
      setSuccessMessage("La verificaciÃ³n fue enviada correctamente.");
      setReviewConsentAccepted(false);
      setDniImageUri(null);
      setDniBackImageUri(null);
      setSelfieImageUri(null);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No pudimos enviar la verificaciÃ³n.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Screen
      title="VerificaciÃ³n de identidad"
      subtitle="Para proteger a la comunidad, necesitamos validar tu identidad con DNI y selfie."
      contentMaxWidth={700}
      compactMobile
      denseMobile
    >
      <View style={styles.formPanel}>
        <View style={styles.heroCard}>
          <View style={styles.heroIcon}>
            <MaterialCommunityIcons name="shield-account-outline" size={28} color={colors.surface} />
          </View>
          <View style={styles.heroCopy}>
            <Text style={styles.heroTitle}>ValidaciÃ³n segura</Text>
            <Text style={styles.heroText}>
              Sumsub te va a guiar para capturar tu DNI y selfie. No tenÃ©s que subir fotos por separado.
            </Text>
          </View>
        </View>

        {verificationLoading ? <Text style={styles.info}>Cargando estado de verificaciÃ³n...</Text> : null}
        {isPending ? <Text style={styles.warning}>Tu verificaciÃ³n estÃ¡ en revisiÃ³n.</Text> : null}
        {isApproved ? <Text style={styles.success}>Tu cuenta ya estÃ¡ verificada.</Text> : null}
        {verification?.status === "rejected" ? (
          <View style={[styles.block, styles.fieldBlock]}>
            <Text style={styles.warning}>No pudimos completar la verificaciÃ³n. IntentÃ¡ nuevamente.</Text>
            {verification.rejectionReason ? (
              <Text style={styles.helperText}>Motivo anterior: {verification.rejectionReason}</Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.sumsubPanel}>
          <View style={styles.sumsubHeader}>
            <MaterialCommunityIcons name="shield-check-outline" size={22} color={colors.primaryBlue} />
            <View style={styles.sumsubCopy}>
              <Text style={styles.sumsubTitle}>VerificaciÃ³n con Sumsub</Text>
              <Text style={styles.sumsubText}>
                El proceso toma unos minutos y se realiza dentro de la app.
              </Text>
            </View>
          </View>
          {SHOW_KYC_DEBUG ? (
            <Button
              title="Probar token Sumsub"
              variant="secondary"
              compact
              onPress={() => void handleGenerateSumsubTokenDiagnostic()}
              disabled={!canSubmitVerification || isStartingSumsub}
            />
          ) : null}
          <Button
            title={
              verificationLoading
                ? "Cargando..."
                : isApproved
                  ? "VerificaciÃ³n aprobada"
                  : isPending
                    ? "VerificaciÃ³n en revisiÃ³n"
                    : isStartingSumsub
                      ? "Iniciando verificaciÃ³n..."
                      : submitError
                        ? "Reintentar verificaciÃ³n"
                        : "Verificar mi identidad"
            }
            compact
            onPress={() => void handleStartSumsub()}
            disabled={!canSubmitVerification || isStartingSumsub}
          />
          {SHOW_KYC_DEBUG ? (
          <Button
            title="Probar conexiÃ³n Sumsub local"
            variant="secondary"
            compact
            onPress={() => void handleCheckSumsubHealth()}
            disabled={isStartingSumsub}
          />
          ) : null}
          {SHOW_KYC_DEBUG && Platform.OS !== "web" ? (
            <Text style={styles.helperText}>
              NecesitÃ¡s abrir la app desde una Development Build para iniciar la verificaciÃ³n.
            </Text>
          ) : null}
        </View>

        {SHOW_KYC_DEBUG ? (
        <>
        <View style={styles.fieldGroup}>
          <View style={[styles.block, styles.fieldBlock]}>
            <Text style={styles.label}>DNI</Text>
            <TextInput
              value={dni}
              onChangeText={(nextValue) => setDni(nextValue.replace(/\D/g, "").slice(0, 8))}
              keyboardType="numeric"
              maxLength={8}
              editable={canSubmitVerification}
              style={styles.input}
            />
            <Text style={styles.dniNotice}>
              El nÃºmero ingresado debe coincidir con el DNI de las fotos. Si no coincide, la verificaciÃ³n serÃ¡ rechazada.
            </Text>
          </View>

          <View style={styles.block}>
            <Text style={styles.label}>Fecha de nacimiento</Text>
            <TextInput
              value={birthDate}
              onChangeText={(nextValue) => setBirthDate(formatBirthDateInput(nextValue))}
              placeholder="DD/MM/AAAA"
              editable={canSubmitVerification}
              keyboardType="numeric"
              maxLength={10}
              style={styles.input}
            />
          </View>
        </View>

        <View style={styles.uploadGrid}>
          <View style={styles.uploadBlock}>
            <Text style={styles.label}>Frente del DNI</Text>
            <Text style={styles.helperText}>Foto completa, legible, sin reflejos ni recortes.</Text>
            <Button
              title={dniImageUri ? "Cambiar frente del DNI" : "Subir frente del DNI"}
              variant="secondary"
              compact
              onPress={() => void handlePickDni()}
              disabled={!canSubmitVerification}
            />
            {dniImageUri ? <Image source={{ uri: dniImageUri }} style={styles.previewImage} /> : null}
            {isSaving ? <Text style={styles.progressText}>Subida: {uploadProgress["dni-front"]}%</Text> : null}
          </View>

          <View style={styles.uploadBlock}>
            <Text style={styles.label}>Dorso del DNI</Text>
            <Text style={styles.helperText}>IncluÃ­ todo el documento para validar datos complementarios.</Text>
            <Button
              title={dniBackImageUri ? "Cambiar dorso del DNI" : "Subir dorso del DNI"}
              variant="secondary"
              compact
              onPress={() => void handlePickDniBack()}
              disabled={!canSubmitVerification}
            />
            {dniBackImageUri ? <Image source={{ uri: dniBackImageUri }} style={styles.previewImage} /> : null}
            {isSaving ? <Text style={styles.progressText}>Subida: {uploadProgress["dni-back"]}%</Text> : null}
          </View>

          <View style={styles.uploadBlock}>
            <Text style={styles.label}>Selfie</Text>
            <Text style={styles.helperText}>Rostro de frente, buena luz y sin accesorios que tapen la cara.</Text>
            {Platform.OS === "web" ? (
              <Text style={styles.helperText}>En PC debÃ©s subir una foto desde tu galerÃ­a.</Text>
            ) : null}
            <Button
              title={selfieImageUri ? "Cambiar selfie" : "Subir selfie"}
              variant="secondary"
              compact
              onPress={() => void handlePickSelfie()}
              disabled={!canSubmitVerification}
            />
            {selfieImageUri ? <Image source={{ uri: selfieImageUri }} style={styles.previewImage} /> : null}
            {isSaving ? <Text style={styles.progressText}>Subida: {uploadProgress.selfie}%</Text> : null}
          </View>
        </View>
        </>
        ) : null}

        <View style={styles.securityNotice}>
          <MaterialCommunityIcons name="lock-check-outline" size={20} color={colors.primaryBlue} />
          <Text style={styles.securityText}>
            Usamos estos datos solo para verificar identidad, prevenir fraude y proteger a la comunidad.
          </Text>
        </View>

        {SHOW_KYC_DEBUG ? (
        <>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: reviewConsentAccepted }}
          onPress={() => canSubmitVerification && setReviewConsentAccepted((current) => !current)}
          style={({ pressed }) => [
            styles.consentRow,
            reviewConsentAccepted && styles.consentRowSelected,
            pressed && styles.pressed,
          ]}
        >
          <MaterialCommunityIcons
            name={reviewConsentAccepted ? "checkbox-marked-circle" : "checkbox-blank-circle-outline"}
            size={20}
            color={reviewConsentAccepted ? colors.success : colors.mutedText}
          />
          <Text style={styles.consentText}>Acepto enviar mis datos para revisiÃ³n de identidad.</Text>
        </Pressable>
        </>
        ) : null}

        {submitError ? <Text style={styles.error}>{submitError}</Text> : null}
        {successMessage ? <Text style={styles.success}>{successMessage}</Text> : null}

        {SHOW_KYC_DEBUG ? (
        <Button
          title={
            verificationLoading
              ? "Cargando..."
              : isPending
                ? "Ya estÃ¡ en revisiÃ³n"
                : isApproved
                  ? "Cuenta verificada"
                  : isSaving
                    ? "Enviando..."
                    : "Enviar verificaciÃ³n"
          }
          compact
          onPress={() => void handleSubmit()}
          disabled={!canSubmitVerification}
        />
        ) : null}
      </View>
    </Screen>
  );
};

const styles = StyleSheet.create({
  formPanel: {
    width: "100%",
    alignSelf: "center",
    gap: Platform.OS === "web" ? 10 : 10,
    borderRadius: Platform.OS === "web" ? 20 : 16,
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.10)",
    backgroundColor: "rgba(255,255,255,0.88)",
    paddingHorizontal: Platform.OS === "web" ? 16 : 12,
    paddingVertical: Platform.OS === "web" ? 16 : 12,
    shadowColor: "#123B7A",
    shadowOpacity: Platform.OS === "web" ? 0.10 : 0.08,
    shadowRadius: Platform.OS === "web" ? 18 : 12,
    shadowOffset: {
      width: 0,
      height: Platform.OS === "web" ? 10 : 6,
    },
    elevation: 4,
  },
  heroCard: {
    flexDirection: "row",
    gap: 12,
    borderRadius: 18,
    padding: 14,
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: "rgba(255,140,0,0.25)",
  },
  heroIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
  },
  heroCopy: {
    flex: 1,
    gap: 4,
  },
  heroTitle: {
    color: colors.surface,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: "800",
  },
  heroText: {
    color: "rgba(255,255,255,0.82)",
    fontSize: 13,
    lineHeight: 18,
  },
  fieldGroup: {
    flexDirection: Platform.OS === "web" ? "row" : "column",
    gap: Platform.OS === "web" ? 10 : 8,
  },
  sumsubPanel: {
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.16)",
    backgroundColor: colors.blueSoft,
    padding: 12,
  },
  sumsubHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  sumsubCopy: {
    flex: 1,
    gap: 3,
  },
  sumsubTitle: {
    color: colors.primary,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "800",
  },
  sumsubText: {
    color: colors.mutedText,
    fontSize: 12,
    lineHeight: 16,
  },
  fieldBlock: {
    flex: Platform.OS === "web" ? 1 : undefined,
  },
  uploadGrid: {
    flexDirection: Platform.OS === "web" ? "row" : "column",
    alignItems: Platform.OS === "web" ? "stretch" : undefined,
    gap: Platform.OS === "web" ? 10 : 8,
  },
  block: {
    gap: Platform.OS === "web" ? 5 : 5,
  },
  uploadBlock: {
    flex: Platform.OS === "web" ? 1 : undefined,
    gap: Platform.OS === "web" ? 5 : 5,
    borderRadius: Platform.OS === "web" ? 12 : 14,
    borderWidth: 1,
    borderColor: "rgba(77,124,255,0.14)",
    backgroundColor: colors.blueSoft,
    paddingHorizontal: Platform.OS === "web" ? 10 : 10,
    paddingVertical: Platform.OS === "web" ? 10 : 8,
  },
  progressText: {
    color: colors.primaryBlue,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
  },
  securityNotice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.12)",
    backgroundColor: "rgba(18,59,122,0.06)",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  securityText: {
    flex: 1,
    color: colors.primary,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: "600",
  },
  label: {
    color: colors.text,
    fontSize: Platform.OS === "web" ? 13 : 13,
    lineHeight: Platform.OS === "web" ? 16 : 17,
    fontWeight: "700",
  },
  input: {
    minHeight: Platform.OS === "web" ? 40 : 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: Platform.OS === "web" ? 12 : 12,
    paddingVertical: Platform.OS === "web" ? 7 : 9,
    color: colors.text,
    backgroundColor: colors.surface,
    fontSize: Platform.OS === "web" ? 14 : 15,
  },
  previewImage: {
    width: "100%",
    height: Platform.OS === "web" ? 112 : 136,
    borderRadius: 10,
    backgroundColor: colors.border,
  },
  error: {
    color: colors.danger,
    fontSize: 13,
    lineHeight: 18,
  },
  warning: {
    color: colors.accent,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  success: {
    color: colors.success,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  helperText: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 12,
    lineHeight: 16,
  },
  dniNotice: {
    color: colors.primaryBlue,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
  },
  info: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 13,
    lineHeight: 18,
  },
  consentRow: {
    minHeight: Platform.OS === "web" ? 40 : 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: Platform.OS === "web" ? 12 : 10,
    paddingVertical: Platform.OS === "web" ? 7 : 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: colors.surface,
  },
  consentRowSelected: {
    borderColor: colors.success,
    backgroundColor: "rgba(35,166,97,0.08)",
  },
  consentText: {
    flex: 1,
    color: colors.text,
    fontSize: Platform.OS === "web" ? 13 : 12,
    lineHeight: Platform.OS === "web" ? 18 : 16,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.86,
  },
});






