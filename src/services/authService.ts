import { FirebaseError } from "firebase/app";
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  deleteUser,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signOut,
  setPersistence,
  updateProfile,
} from "firebase/auth";
import { Platform } from "react-native";

import { auth } from "@/config/firebase";
import { normalizeDni, userService } from "@/services/userService";
import { debugError, debugLog } from "@/utils/debug";

type RegisterInput = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  phoneCountryCode?: string;
  countryCode?: string;
  address: string;
  dni: string;
  password: string;
  termsAccepted?: boolean;
  termsVersion?: string;
  privacyAccepted?: boolean;
  privacyVersion?: string;
  legalAcceptedAt?: string | null;
};

const mapAuthError = (error: unknown) => {
  const realMessage = error instanceof Error ? error.message : String(error);
  const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code) : "";

  if (code === "permission-denied" || realMessage.includes("Missing or insufficient permissions")) {
    return "No se pudo completar el registro por permisos de Firebase. Revisá las reglas de Firestore.";
  }

  if (!(error instanceof FirebaseError)) {
    return realMessage;
  }

  switch (error.code) {
    case "auth/email-already-in-use":
      return "Ese email ya esta registrado.";
    case "auth/invalid-email":
      return "El email ingresado no es valido.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Email o contrasena incorrectos.";
    case "auth/weak-password":
      return "La contrasena es demasiado debil.";
    case "auth/too-many-requests":
      return "Demasiados intentos. Espera un momento antes de volver a probar.";
    case "auth/network-request-failed":
      return "No se pudo conectar con Firebase. Revisa tu conexion.";
    case "auth/api-key-not-valid":
      return "La API key de Firebase no es valida. Revisa la configuracion del proyecto.";
    default:
      return error.message;
  }
};

const LOGIN_GENERIC_ERROR = "Los datos ingresados no son correctos.";
const DNI_NOT_VERIFIED_ERROR = "DNI_NOT_VERIFIED";

const resolveLoginEmail = async (identifier: string) => {
  const normalizedIdentifier = identifier.trim();
  const isEmailIdentifier = normalizedIdentifier.includes("@");

  console.log("[QCHANGA:auth] login:identifier", {
    type: isEmailIdentifier ? "email" : "dni",
    length: normalizedIdentifier.length,
  });

  if (isEmailIdentifier) {
    return normalizedIdentifier.toLowerCase();
  }

  const normalizedDni = normalizeDni(normalizedIdentifier);

  if (!/^\d{7,8}$/.test(normalizedDni)) {
    throw new Error(LOGIN_GENERIC_ERROR);
  }

  const dniIndex = await userService.getDniIndex(normalizedDni);

  console.log("[QCHANGA:auth] login:dniIndexFound", {
    dniNormalized: normalizedDni,
    found: Boolean(dniIndex),
    hasEmail: Boolean(dniIndex?.email),
    hasUserId: Boolean(dniIndex?.userId),
  });

  if (!dniIndex?.userId) {
    throw new Error(LOGIN_GENERIC_ERROR);
  }

  const profile = await userService.getProfile(dniIndex.userId);

  console.log("[QCHANGA:auth] login:dniProfileFound", {
    userId: dniIndex.userId,
    found: Boolean(profile),
    verificationStatus: profile?.verificationStatus ?? null,
    isIdentityVerified: profile?.isIdentityVerified ?? null,
  });

  if (!profile?.email) {
    throw new Error(LOGIN_GENERIC_ERROR);
  }

  if (profile.verificationStatus !== "approved" || profile.isIdentityVerified !== true) {
    throw new Error(DNI_NOT_VERIFIED_ERROR);
  }

  const resolvedEmail = profile.email.trim().toLowerCase();

  console.log("[QCHANGA:auth] login:resolvedEmail", {
    resolved: Boolean(resolvedEmail),
    domain: resolvedEmail.split("@")[1] ?? null,
  });

  return resolvedEmail;
};

const applyLoginPersistence = async (rememberSession: boolean) => {
  if (Platform.OS !== "web") {
    return;
  }

  await setPersistence(auth, rememberSession ? browserLocalPersistence : browserSessionPersistence);
};

export const authService = {
  async register({
    firstName,
    lastName,
    email,
    phone,
    phoneCountryCode,
    countryCode,
    address,
    dni,
    password,
    termsAccepted,
    termsVersion,
    privacyAccepted,
    privacyVersion,
    legalAcceptedAt,
  }: RegisterInput) {
    const normalizedEmail = email.trim().toLowerCase();
    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();

    try {
      debugLog("authService", "register:start", {
        email: normalizedEmail,
      });
      console.log("[REGISTER] creating auth user");
      let credential;

      try {
        credential = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
      } catch (error) {
        console.error("[REGISTER] creating auth user failed", error);
        throw error;
      }

      console.log("[REGISTER] auth user created", credential.user.uid);

      try {
        await updateProfile(credential.user, {
          displayName: fullName.trim(),
        });
      } catch (error) {
        console.error("[REGISTER] updating auth profile failed", error);
        throw error;
      }

      try {
        await userService.createInitialProfile({
          id: credential.user.uid,
          fullName: fullName.trim(),
          email: normalizedEmail,
          phone: phone.trim(),
          phoneCountryCode,
          countryCode,
          address: address.trim(),
          dni: dni.trim(),
          termsAccepted,
          termsAcceptedAt: termsAccepted ? legalAcceptedAt ?? new Date().toISOString() : null,
          termsVersion,
          privacyAccepted,
          privacyAcceptedAt: privacyAccepted ? legalAcceptedAt ?? new Date().toISOString() : null,
          privacyVersion,
          legalAcceptedAt,
        });
      } catch (profileError) {
        console.error("[REGISTER] writing profile documents failed", profileError);
        await deleteUser(credential.user);
        throw profileError;
      }

      try {
        console.log("[REGISTER] sending email verification");
        await sendEmailVerification(credential.user);
      } catch (error) {
        console.error("sendEmailVerification error:", error);
        throw new Error("No pudimos enviar el correo de verificación. Intentá nuevamente.");
      }

      debugLog("authService", "register:success", {
        uid: credential.user.uid,
      });
      return credential;
    } catch (error) {
      const firebaseAuthError =
        error && typeof error === "object"
          ? (error as Error & { code?: string; customData?: unknown })
          : null;

      console.error("[QCHANGA:authService] register:raw-error", error);
      console.error("[QCHANGA:authService] register:firebase-auth-error", {
        code: firebaseAuthError?.code ?? null,
        message: firebaseAuthError?.message ?? String(error),
        name: firebaseAuthError?.name ?? null,
        customData: firebaseAuthError?.customData ?? null,
      });

      debugError("authService", "register:failed", error, {
        email: email.trim().toLowerCase(),
      });
      const mappedError = new Error(mapAuthError(error)) as Error & { rawAuthError?: unknown };
      mappedError.rawAuthError = error;
      throw mappedError;
    }
  },

  async login(email: string, password: string, rememberSession = false) {
    try {
      await applyLoginPersistence(rememberSession);
      const loginEmail = await resolveLoginEmail(email);

      debugLog("authService", "login:start", {
        identifierType: email.includes("@") ? "email" : "dni",
      });
      const credential = await signInWithEmailAndPassword(auth, loginEmail, password);

      if (!credential.user.emailVerified) {
        await sendEmailVerification(credential.user);
      }

      return credential;
    } catch (error) {
      const firebaseAuthError =
        error && typeof error === "object"
          ? (error as Error & { code?: string; customData?: unknown })
          : null;

      console.error("LOGIN REAL ERROR:", error);
      console.log("[QCHANGA:auth] login:failed", {
        identifierType: email.includes("@") ? "email" : "dni",
        code: firebaseAuthError?.code ?? null,
        message: firebaseAuthError?.message ?? (error instanceof Error ? error.message : String(error)),
      });
      console.error("LOGIN REAL ERROR DETAILS:", {
        code: firebaseAuthError?.code ?? null,
        message: firebaseAuthError?.message ?? String(error),
        name: firebaseAuthError?.name ?? null,
        customData: firebaseAuthError?.customData ?? null,
      });

      if (error instanceof Error && error.message === DNI_NOT_VERIFIED_ERROR) {
        throw error;
      }

      debugError("authService", "login:failed", error, {
        email: email.trim().toLowerCase(),
      });

      const realError = new Error(LOGIN_GENERIC_ERROR) as Error & {
        code?: string;
        rawAuthError?: unknown;
      };
      realError.code = firebaseAuthError?.code;
      realError.rawAuthError = error;
      throw realError;
    }
  },

  async resendEmailVerification() {
    const currentUser = auth.currentUser;

    if (!currentUser) {
      throw new Error("No hay una sesi activa.");
    }

    if (currentUser.emailVerified) {
      return;
    }

    try {
      await sendEmailVerification(currentUser);
    } catch (error) {
      debugError("authService", "resendEmailVerification:failed", error, {
        uid: currentUser.uid,
      });
      throw new Error(mapAuthError(error));
    }
  },

  async reloadCurrentUser() {
    const currentUser = auth.currentUser;

    if (!currentUser) {
      throw new Error("No hay una sesi activa.");
    }

    await currentUser.reload();
  },

  async logout() {
    try {
      debugLog("authService", "logout:start");
      await signOut(auth);
    } catch (error) {
      debugError("authService", "logout:failed", error);
      throw new Error(mapAuthError(error));
    }
  },
};
