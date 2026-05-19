import { User, onAuthStateChanged } from "firebase/auth";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import { authService } from "@/services/authService";
import { userService } from "@/services/userService";
import { auth } from "@/config/firebase";
import { UserProfile } from "@/types/entities";
import { debugError, debugLog } from "@/utils/debug";

type RegisterPayload = {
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

type AuthContextValue = {
  firebaseUser: User | null;
  profile: UserProfile | null;
  hasRequestedAppEntry: boolean;
  isInitializing: boolean;
  isSubmitting: boolean;
  registrationPendingVerification: boolean;
  isRegistrationVerificationPending: boolean;
  error: string | null;
  clearError: () => void;
  requestAppEntry: () => void;
  finishRegistrationVerification: () => Promise<void>;
  login: (email: string, password: string, rememberSession?: boolean) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: (userId?: string) => Promise<UserProfile | null>;
  resendEmailVerification: () => Promise<void>;
  reloadFirebaseUser: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue>({
  firebaseUser: null,
  profile: null,
  hasRequestedAppEntry: false,
  isInitializing: true,
  isSubmitting: false,
  registrationPendingVerification: false,
  isRegistrationVerificationPending: false,
  error: null,
  clearError: () => undefined,
  requestAppEntry: () => undefined,
  finishRegistrationVerification: async () => undefined,
  login: async () => undefined,
  register: async () => undefined,
  logout: async () => undefined,
  refreshProfile: async () => null,
  resendEmailVerification: async () => undefined,
  reloadFirebaseUser: async () => undefined,
});

type Props = {
  children: ReactNode;
};

const DELETED_ACCOUNT_MESSAGE = "Esta cuenta fue eliminada. Contactá a soporte si querés recuperarla.";

export const AuthProvider = ({ children }: Props) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [hasRequestedAppEntry, setHasRequestedAppEntry] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [registrationPendingVerification, setRegistrationPendingVerification] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRegistrationRef = useRef<RegisterPayload | null>(null);
  const registrationPendingVerificationRef = useRef(false);

  const clearError = () => setError(null);

  useEffect(() => {
    registrationPendingVerificationRef.current = registrationPendingVerification;
  }, [registrationPendingVerification]);

  const requestAppEntry = useCallback(() => {
    if (registrationPendingVerification) {
      return;
    }

    setHasRequestedAppEntry(true);
  }, [registrationPendingVerification]);

  const refreshProfile = async (userId?: string): Promise<UserProfile | null> => {
    const currentUser = auth.currentUser;
    const targetUserId = userId ?? currentUser?.uid;

    if (!targetUserId) {
      setProfile(null);
      return null;
    }

    if (!currentUser) {
      setProfile(null);
      return null;
    }

    if (targetUserId !== currentUser.uid) {
      setProfile(null);
      throw new Error("El perfil solicitado no coincide con la sesi activa.");
    }

    try {
      const nextProfile = await userService.getProfile(targetUserId);

      debugLog("auth", "refreshProfile: profile loaded", {
        targetUserId,
        found: Boolean(nextProfile),
      });

      if (!nextProfile) {
        setProfile(null);
        throw new Error("No se encontro tu perfil.");
      }

      if (nextProfile.id !== currentUser.uid) {
        setProfile(null);
        throw new Error("El perfil cargado no coincide con la sesi activa.");
      }

      if (nextProfile.accountStatus === "deleted") {
        setProfile(null);
        await authService.logout();
        throw new Error(DELETED_ACCOUNT_MESSAGE);
      }

      setProfile(nextProfile);
      void userService.publishPublicProfile(nextProfile).catch((publishError) => {
        debugError("auth", "refreshProfile:publishPublicProfile non-blocking failed", publishError, {
          targetUserId,
        });
      });
      return nextProfile;
    } catch (error) {
      debugError("auth", "refreshProfile:getProfile failed", error, {
        targetUserId,
      });
      throw error;
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      debugLog("auth", "onAuthStateChanged", {
        uid: nextUser?.uid ?? null,
      });
      setFirebaseUser(nextUser);
      setProfile((currentProfile) =>
        nextUser && currentProfile?.id === nextUser.uid ? currentProfile : null,
      );

      if (!nextUser) {
        setProfile(null);
        setIsInitializing(false);
        return;
      }

      if (pendingRegistrationRef.current) {
        setIsInitializing(false);
        return;
      }

      if (registrationPendingVerificationRef.current) {
        setProfile(null);
        setHasRequestedAppEntry(false);
        setIsInitializing(false);
        return;
      }

      setHasRequestedAppEntry(true);

      try {
        await refreshProfile(nextUser.uid);
      } catch (nextError) {
        const message =
          nextError instanceof Error ? nextError.message : "No se pudo cargar tu perfil.";
        debugError("auth", "onAuthStateChanged: profile hydration failed", nextError, {
          uid: nextUser.uid,
        });
        setError(message);
        setProfile(null);
      } finally {
        setIsInitializing(false);
      }
    });

    return unsubscribe;
  }, []);

  const withSubmission = async (handler: () => Promise<void>) => {
    setIsSubmitting(true);
    setError(null);

    try {
      await handler();
    } catch (nextError) {
      const message = nextError instanceof Error ? nextError.message : String(nextError);
      setError(message);
      throw nextError;
    } finally {
      setIsSubmitting(false);
    }
  };

  const login = async (email: string, password: string, rememberSession = false) => {
    await withSubmission(async () => {
      setProfile(null);
      const credential = await authService.login(email, password, rememberSession);
      await refreshProfile(credential.user.uid);
      setRegistrationPendingVerification(false);
      setHasRequestedAppEntry(true);
    });
  };

  const register = async (payload: RegisterPayload) => {
    await withSubmission(async () => {
      pendingRegistrationRef.current = payload;
      setRegistrationPendingVerification(true);
      setHasRequestedAppEntry(false);
      setProfile(null);

      try {
        const credential = await authService.register(payload);
        setFirebaseUser(credential.user);
        setProfile(null);
        setHasRequestedAppEntry(false);
      } catch (error) {
        if (!auth.currentUser) {
          setRegistrationPendingVerification(false);
        }

        throw error;
      } finally {
        pendingRegistrationRef.current = null;
      }
    });
  };

  const finishRegistrationVerification = async () => {
    await withSubmission(async () => {
      await authService.logout();
      setFirebaseUser(null);
      setProfile(null);
      setHasRequestedAppEntry(false);
      setRegistrationPendingVerification(false);
      pendingRegistrationRef.current = null;
    });
  };

  const logout = async () => {
    await withSubmission(async () => {
      setProfile(null);
      await authService.logout();
      setProfile(null);
      setHasRequestedAppEntry(false);
      setRegistrationPendingVerification(false);
      pendingRegistrationRef.current = null;
    });
  };

  const resendEmailVerification = async () => {
    await withSubmission(async () => {
      await authService.resendEmailVerification();
    });
  };

  const reloadFirebaseUser = async () => {
    await withSubmission(async () => {
      await authService.reloadCurrentUser();
      const nextUser = auth.currentUser;

      setFirebaseUser(nextUser);

      if (nextUser) {
        await refreshProfile(nextUser.uid);
      }
    });
  };

  const value = useMemo(
    () => ({
      firebaseUser,
      profile,
      hasRequestedAppEntry,
      isInitializing,
      isSubmitting,
      registrationPendingVerification,
      isRegistrationVerificationPending: registrationPendingVerification,
      error,
      clearError,
      requestAppEntry,
      finishRegistrationVerification,
      login,
      register,
      logout,
      refreshProfile,
      resendEmailVerification,
      reloadFirebaseUser,
    }),
    [
      firebaseUser,
      profile,
      hasRequestedAppEntry,
      isInitializing,
      isSubmitting,
      registrationPendingVerification,
      error,
      requestAppEntry,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);
