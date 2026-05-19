import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { appConfig } from "@/config/env";
import { useAuth } from "@/hooks/useAuth";
import {
  WorkerVerificationAccess,
  WorkerVerificationRecord,
  workerVerificationService,
} from "@/services/workerVerificationService";

type WorkerVerificationState = {
  verification: WorkerVerificationRecord | null;
  access: WorkerVerificationAccess;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  statusChangeMessage: {
    title: string;
    message: string;
    tone: "success" | "error";
  } | null;
  clearStatusChangeMessage: () => void;
};

const defaultAccess: WorkerVerificationAccess = {
  canApplyToJobs: false,
  status: "missing",
  message: "Debes verificar tu identidad para postularte",
};

const devBypassAccess: WorkerVerificationAccess = {
  canApplyToJobs: true,
  status: "approved",
  message: null,
};

export const useWorkerVerification = (): WorkerVerificationState => {
  const { profile, firebaseUser } = useAuth();
  const userId = profile?.id ?? firebaseUser?.uid ?? null;
  const [verification, setVerification] = useState<WorkerVerificationRecord | null>(null);
  const [access, setAccess] = useState<WorkerVerificationAccess>(
    appConfig.devBypassVerification ? devBypassAccess : defaultAccess,
  );
  const [loading, setLoading] = useState(appConfig.devBypassVerification ? false : Boolean(userId));
  const [error, setError] = useState<string | null>(null);
  const [statusChangeMessage, setStatusChangeMessage] = useState<WorkerVerificationState["statusChangeMessage"]>(null);
  const previousStatusRef = useRef<WorkerVerificationAccess["status"] | null>(null);

  useEffect(() => {
    if (appConfig.devBypassVerification) {
      setVerification(null);
      setAccess(devBypassAccess);
      setLoading(false);
      setError(null);
      setStatusChangeMessage(null);
      previousStatusRef.current = "approved";
      return;
    }

    if (!userId) {
      setVerification(null);
      setAccess(defaultAccess);
      setLoading(false);
      setError(null);
      setStatusChangeMessage(null);
      previousStatusRef.current = null;
      return;
    }

    setLoading(true);
    setError(null);

    const unsubscribe = workerVerificationService.subscribe(userId, ({ verification, access }) => {
      const previousStatus = previousStatusRef.current;

      setVerification(verification);
      setAccess(access);
      setLoading(false);
      setError(null);

      if (previousStatus === "pending" && access.status === "approved") {
        setStatusChangeMessage({
          title: "Verificacion aprobada",
          message: "Tu cuenta fue verificada",
          tone: "success",
        });
      }

      if (previousStatus === "pending" && access.status === "rejected") {
        setStatusChangeMessage({
          title: "Verificacion rechazada",
          message: verification?.rejectionReason
            ? `Tu verificacion fue rechazada.\n\nMotivo: ${verification.rejectionReason}`
            : "Tu verificacion fue rechazada",
          tone: "error",
        });
      }

      previousStatusRef.current = access.status;
    });

    return unsubscribe;
  }, [userId]);

  const refresh = useCallback(async () => {
    if (appConfig.devBypassVerification) {
      setVerification(null);
      setAccess(devBypassAccess);
      setLoading(false);
      setError(null);
      return;
    }

    if (!userId) {
      setVerification(null);
      setAccess(defaultAccess);
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    workerVerificationService.invalidate(userId);

    try {
      const [nextVerification, nextAccess] = await Promise.all([
        workerVerificationService.getLatestByUserId(userId),
        workerVerificationService.getAccessState(userId),
      ]);

      setVerification(nextVerification);
      setAccess(nextAccess);
      previousStatusRef.current = nextAccess.status;
    } catch (nextError) {
      setVerification(null);
      setAccess(defaultAccess);
      setError(nextError instanceof Error ? nextError.message : "No se pudo cargar tu verificacion.");
    } finally {
      setLoading(false);
    }
  }, [userId]);

  const clearStatusChangeMessage = useCallback(() => {
    setStatusChangeMessage(null);
  }, []);

  return useMemo(
    () => ({
      verification,
      access,
      loading,
      error,
      refresh,
      statusChangeMessage,
      clearStatusChangeMessage,
    }),
    [verification, access, loading, error, refresh, statusChangeMessage, clearStatusChangeMessage],
  );
};
