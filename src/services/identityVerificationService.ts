import { auth } from "@/config/firebase";
import { appConfig } from "@/config/env";
import { KycStatus } from "@/types/entities";

export type KycProvider = "sid-renaper" | "sumsub" | "didit" | "veridas" | "verifik" | "nosis-vid" | "manual";

export type IdentityVerificationSession = {
  provider: KycProvider;
  sessionId: string;
  status: KycStatus;
  redirectUrl?: string | null;
  sdkToken?: string | null;
};

export type IdentityVerificationDocumentInput = {
  storagePath: string;
  contentType?: string | null;
};

export type IdentityVerificationResult = {
  provider: KycProvider;
  sessionId: string;
  status: KycStatus;
  score: number | null;
  documentMatch: boolean | null;
  faceMatch: boolean | null;
  livenessPassed: boolean | null;
  rejectionReason: string | null;
  verifiedAt?: string | null;
};

export type IdentityVerificationWebhookPayload = {
  provider: KycProvider;
  sessionId: string;
  externalUserId?: string | null;
  status: KycStatus;
  score?: number | null;
  documentMatch?: boolean | null;
  faceMatch?: boolean | null;
  livenessPassed?: boolean | null;
  rejectionReason?: string | null;
  raw?: unknown;
};

export type IdentityVerificationService = {
  createVerificationSession(userId: string): Promise<IdentityVerificationSession>;
  getVerificationStatus(userId: string): Promise<IdentityVerificationResult>;
  submitDocuments(
    userId: string,
    dniFront: IdentityVerificationDocumentInput,
    dniBack: IdentityVerificationDocumentInput,
    selfie: IdentityVerificationDocumentInput,
  ): Promise<IdentityVerificationResult>;
  checkVerificationStatus(sessionId: string): Promise<IdentityVerificationResult>;
  handleSumsubWebhook(payload: IdentityVerificationWebhookPayload): Promise<IdentityVerificationResult>;
  handleWebhook(payload: IdentityVerificationWebhookPayload): Promise<IdentityVerificationResult>;
};

const apiBaseUrl = appConfig.urls.apiBaseUrl;

const getAuthToken = async () => {
  const token = await auth.currentUser?.getIdToken();

  if (!token) {
    throw new Error("No hay una sesi valida para iniciar la verificaci.");
  }

  return token;
};

const postToVerificationApi = async <TResponse>(path: string, body: Record<string, unknown>) => {
  if (!apiBaseUrl) {
    throw new Error("Falta configurar EXPO_PUBLIC_QCHANGA_API_BASE_URL para conectar KYC.");
  }

  const token = await getAuthToken();
  const response = await fetch(`${apiBaseUrl.replace(/\/$/, "")}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      payload && typeof payload.message === "string"
        ? payload.message
        : "No se pudo procesar la verificaci de identidad.";
    throw new Error(message);
  }

  return payload as TResponse;
};

export const identityVerificationService: IdentityVerificationService = {
  createVerificationSession(userId) {
    return postToVerificationApi<IdentityVerificationSession>("/identity-verification/sessions", {
      userId,
    });
  },

  getVerificationStatus(userId) {
    return postToVerificationApi<IdentityVerificationResult>("/identity-verification/status", {
      userId,
    });
  },

  submitDocuments(userId, dniFront, dniBack, selfie) {
    return postToVerificationApi<IdentityVerificationResult>("/identity-verification/documents", {
      userId,
      dniFront,
      dniBack,
      selfie,
    });
  },

  checkVerificationStatus(sessionId) {
    return postToVerificationApi<IdentityVerificationResult>("/identity-verification/status", {
      sessionId,
    });
  },

  handleSumsubWebhook(payload) {
    return postToVerificationApi<IdentityVerificationResult>("/identity-verification/sumsub/webhook", payload);
  },

  handleWebhook(payload) {
    return postToVerificationApi<IdentityVerificationResult>("/identity-verification/webhook", payload);
  },
};
