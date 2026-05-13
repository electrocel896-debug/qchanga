import { useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Alert, Image, Platform, StyleSheet, Text, View } from "react-native";
import { Pressable, TextInput } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { collection, doc, serverTimestamp, writeBatch } from "firebase/firestore";

import { db } from "@/config/firebase";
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

type VerificationImageKind = "dni-front" | "dni-back" | "selfie";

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
  const cloudName = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName || !uploadPreset) {
    throw new Error("Faltan las variables publicas de Cloudinary.");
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
    throw new Error("Cloudinary no devolvio una URL valida.");
  }

  onProgress(100);

  return result.secure_url;
};

export const WorkerVerificationScreen = () => {
  const { profile, firebaseUser, refreshProfile } = useAuth();
  const { verification, loading: verificationLoading } = useWorkerVerification();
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

  const takeDocumentImage = async (onSelect: (uri: string) => void) => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();

    if (!permission.granted) {
      throw new Error("Necesitamos permiso de camara para tomar la foto del DNI.");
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
      throw new Error("Necesitamos permiso de camara para tomar la selfie.");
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
      await sumsubKycClient.launchSumsubFlow();
      setSuccessMessage("Se inicio Sumsub Sandbox. El resultado final llegara por webhook.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo iniciar Sumsub.";

      console.log("[QCHANGA:sumsub] start failed", message);
      setSubmitError(message);
      Alert.alert("Error Sumsub", message);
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
        "Diagnóstico Sumsub",
        `URL final: ${finalUrl}\nuid: ${uid}\nEXPO_PUBLIC_SUMSUB_DEV_API_URL: ${config.devApiUrl ?? "undefined"}`,
      );

      const { diagnostics } = await sumsubKycClient.createSumsubAccessTokenWithDiagnostics();

      Alert.alert("Sumsub", "Token Sumsub generado correctamente");
      console.log("[QCHANGA:sumsub] token diagnostics", diagnostics);

      if (Platform.OS !== "web" && !config.isNativeSdkAvailable) {
        const message =
          "Sumsub requiere development build/EAS Build. Expo Go solo permite probar generación de token.";
        setSuccessMessage(message);
        Alert.alert("Sumsub SDK", message);
        return;
      }

      setSuccessMessage("Token Sumsub generado correctamente.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "No se pudo iniciar Sumsub.";

      console.log("[QCHANGA:sumsub] start failed", message);
      setSubmitError(message);
      Alert.alert("Error Sumsub", message);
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

      console.log("[QCHANGA:sumsub] health failed", message);
      Alert.alert("Error Health Sumsub", message);
    }
  };

  const handleSubmit = async () => {
    const userId = profile?.id ?? firebaseUser?.uid;

    if (!userId) {
      setSubmitError("No hay un usuario autenticado.");
      return;
    }

    if (isPending) {
      setSubmitError("Ya tenes una verificacion en revision");
      return;
    }

    if (isApproved) {
      setSubmitError("Tu cuenta ya esta verificada");
      return;
    }

    const normalizedDni = normalizeDni(dni);

    if (!/^\d{7,8}$/.test(normalizedDni)) {
      setSubmitError("Ingresá un DNI válido de 7 u 8 números.");
      return;
    }

    if (profile?.dniNormalized && profile.dniNormalized !== normalizedDni) {
      setSubmitError("El DNI no coincide con el registrado en tu cuenta.");
      return;
    }

    const formattedBirthDate = formatBirthDateInput(birthDate);

    if (!formattedBirthDate) {
      setSubmitError("Debes ingresar tu fecha de nacimiento.");
      return;
    }

    if (!isValidBirthDate(formattedBirthDate)) {
      setSubmitError("Ingresa la fecha de nacimiento con formato DD/MM/AAAA.");
      return;
    }

    if (!reviewConsentAccepted) {
      setSubmitError("Debes aceptar el consentimiento de revision.");
      return;
    }

    if (!dniImageUri || !dniBackImageUri || !selfieImageUri) {
      setSubmitError("Debes subir frente del DNI, dorso del DNI y selfie.");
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
      setSuccessMessage("La verificacion fue enviada correctamente.");
      setReviewConsentAccepted(false);
      setDniImageUri(null);
      setDniBackImageUri(null);
      setSelfieImageUri(null);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo enviar la verificacion.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Screen
      title="Verificacion de identidad"
      subtitle="Sube frente y dorso de tu DNI y una selfie clara. La revision es manual y segura."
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
            <Text style={styles.heroTitle}>Revision manual DNI + selfie</Text>
            <Text style={styles.heroText}>
              Tus imagenes se guardan en Cloudinary y solo el equipo administrador puede revisarlas.
            </Text>
          </View>
        </View>

        {verificationLoading ? <Text style={styles.info}>Cargando estado de verificacion...</Text> : null}
        {isPending ? <Text style={styles.warning}>Ya tenes una verificacion en revision</Text> : null}
        {isApproved ? <Text style={styles.success}>Tu cuenta ya esta verificada</Text> : null}
        {verification?.status === "rejected" ? (
          <View style={[styles.block, styles.fieldBlock]}>
            <Text style={styles.warning}>Tu verificacion fue rechazada. Puedes reenviarla.</Text>
            {verification.rejectionReason ? (
              <Text style={styles.helperText}>Motivo anterior: {verification.rejectionReason}</Text>
            ) : null}
          </View>
        ) : null}

        <View style={styles.sumsubPanel}>
          <View style={styles.sumsubHeader}>
            <MaterialCommunityIcons name="shield-check-outline" size={22} color={colors.primaryBlue} />
            <View style={styles.sumsubCopy}>
              <Text style={styles.sumsubTitle}>KYC Nivel 3 con Sumsub Sandbox</Text>
              <Text style={styles.sumsubText}>
                Flujo principal preparado para documento, vivacidad avanzada y resultado automatico por webhook.
              </Text>
            </View>
          </View>
          <Button
            title="Probar token Sumsub"
            variant="secondary"
            compact
            onPress={() => void handleGenerateSumsubTokenDiagnostic()}
            disabled={!canSubmitVerification || isStartingSumsub}
          />
          <Button
            title={isStartingSumsub ? "Iniciando Sumsub..." : "Iniciar verificacion Sumsub"}
            variant="secondary"
            compact
            onPress={() => void handleStartSumsub()}
            disabled={!canSubmitVerification || isStartingSumsub}
          />
          <Button
            title="Probar conexión Sumsub local"
            variant="secondary"
            compact
            onPress={() => void handleCheckSumsubHealth()}
            disabled={isStartingSumsub}
          />
          {Platform.OS !== "web" ? (
            <Text style={styles.helperText}>
              En iOS/Android requiere @sumsub/react-native-mobilesdk-module y development build/EAS Build. Expo Go conserva el flujo manual como respaldo.
            </Text>
          ) : null}
        </View>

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
              El número ingresado debe coincidir con el DNI de las fotos. Si no coincide, la verificación será rechazada.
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
            <Text style={styles.helperText}>Inclui todo el documento para validar datos complementarios.</Text>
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
              <Text style={styles.helperText}>En PC debes subir una foto desde tu galeria</Text>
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

        <View style={styles.securityNotice}>
          <MaterialCommunityIcons name="lock-check-outline" size={20} color={colors.primaryBlue} />
          <Text style={styles.securityText}>
            Usamos estos datos solo para verificar identidad, prevenir fraude y proteger a la comunidad.
          </Text>
        </View>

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
          <Text style={styles.consentText}>Acepto enviar mis datos para revision de identidad.</Text>
        </Pressable>

        {submitError ? <Text style={styles.error}>{submitError}</Text> : null}
        {successMessage ? <Text style={styles.success}>{successMessage}</Text> : null}

        <Button
          title={
            verificationLoading
              ? "Cargando..."
              : isPending
                ? "Ya en revision"
                : isApproved
                  ? "Cuenta verificada"
                  : isSaving
                    ? "Enviando..."
                    : "Enviar verificacion"
          }
          compact
          onPress={() => void handleSubmit()}
          disabled={!canSubmitVerification}
        />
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



