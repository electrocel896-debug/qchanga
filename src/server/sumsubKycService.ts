import crypto from "crypto";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

import type { KycStatus } from "../types/entities";

type SumsubEnv = {
  appToken: string;
  secretKey: string;
  levelName: string;
};

type SumsubAccessTokenResponse = {
  token: string;
  userId: string;
};

type SumsubApplicantResponse = {
  id?: string;
  externalUserId?: string;
  review?: SumsubReviewStatusResponse;
};

type SumsubReviewStatusResponse = {
  reviewId?: string;
  attemptId?: string;
  levelName?: string;
  reviewStatus?: string;
  reviewDate?: string;
  reviewResult?: {
    reviewAnswer?: string;
    reviewRejectType?: string;
    rejectLabels?: string[];
    moderationComment?: string;
    clientComment?: string;
  };
};

export type SumsubVerificationSession = {
  provider: "sumsub";
  userId: string;
  sessionId: string;
  applicantId: string | null;
  externalUserId: string;
  status: KycStatus;
  sdkToken: string;
};

export type SumsubVerificationStatus = {
  provider: "sumsub";
  userId: string;
  sessionId: string;
  applicantId: string | null;
  status: KycStatus;
  score: number | null;
  verificationStatus: "pending" | "approved" | "rejected";
  rejectionReason: string | null;
  raw: unknown;
};

export type SumsubWebhookPayload = {
  applicantId?: string;
  externalUserId?: string;
  type?: string;
  reviewStatus?: string;
  reviewResult?: SumsubReviewStatusResponse["reviewResult"];
  [key: string]: unknown;
};

const SUMSUB_BASE_URL = "https://api.sumsub.com";
const IS_PRODUCTION_RUNTIME =
  process.env.NODE_ENV === "production" ||
  process.env.APP_ENV === "production" ||
  process.env.EXPO_PUBLIC_APP_ENV === "production";
const AUTO_APPROVE_SUMSUB_SERVER = !IS_PRODUCTION_RUNTIME && process.env.AUTO_APPROVE_SUMSUB_SERVER === "true";

const getAdminDb = () => {
  if (!getApps().length) {
    // Configure GOOGLE_APPLICATION_CREDENTIALS or the runtime default service account
    // before deploying this server-side service.
    initializeApp({
      credential: applicationDefault(),
    });
  }

  return getFirestore();
};

const getSumsubEnv = (): SumsubEnv => {
  const appToken = process.env.SUMSUB_APP_TOKEN;
  const secretKey = process.env.SUMSUB_SECRET_KEY;
  const levelName = process.env.SUMSUB_LEVEL_NAME;

  if (!appToken || !secretKey || !levelName) {
    throw new Error(
      "Faltan credenciales Sumsub sandbox: SUMSUB_APP_TOKEN, SUMSUB_SECRET_KEY o SUMSUB_LEVEL_NAME.",
    );
  }

  return {
    appToken,
    secretKey,
    levelName,
  };
};

const signSumsubRequest = (secretKey: string, timestamp: string, method: string, path: string, body = "") =>
  crypto
    .createHmac("sha256", secretKey)
    .update(`${timestamp}${method.toUpperCase()}${path}${body}`)
    .digest("hex");

const requestSumsub = async <TResponse>(
  method: "GET" | "POST",
  path: string,
  body?: Record<string, unknown>,
): Promise<TResponse> => {
  const env = getSumsubEnv();
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const bodyText = body ? JSON.stringify(body) : "";
  const signature = signSumsubRequest(env.secretKey, timestamp, method, path, bodyText);
  const response = await fetch(`${SUMSUB_BASE_URL}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-App-Token": env.appToken,
      "X-App-Access-Ts": timestamp,
      "X-App-Access-Sig": signature,
    },
    body: bodyText || undefined,
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "description" in payload
        ? String((payload as { description?: unknown }).description)
        : "Sumsub rechazo la solicitud.";
    throw new Error(message);
  }

  return payload as TResponse;
};

const getApplicantByExternalUserId = async (userId: string) =>
  requestSumsub<SumsubApplicantResponse>(
    "GET",
    `/resources/applicants/-;externalUserId=${encodeURIComponent(userId)}/one`,
  ).catch(() => null);

const getApplicantReviewStatus = async (applicantId: string) =>
  requestSumsub<SumsubReviewStatusResponse>(
    "GET",
    `/resources/applicants/${encodeURIComponent(applicantId)}/status`,
  );

const mapSumsubStatus = (
  reviewStatus?: string,
  reviewAnswer?: string,
): {
  kycStatus: KycStatus;
  verificationStatus: "pending" | "approved" | "rejected";
  isIdentityVerified: boolean;
  canWork: boolean;
} => {
  if (reviewStatus === "completed" && reviewAnswer === "GREEN") {
    return {
      kycStatus: "approved",
      verificationStatus: "approved",
      isIdentityVerified: true,
      canWork: true,
    };
  }

  if (reviewStatus === "completed" && reviewAnswer === "RED") {
    return {
      kycStatus: "rejected",
      verificationStatus: "rejected",
      isIdentityVerified: false,
      canWork: false,
    };
  }

  return {
    kycStatus: reviewStatus === "init" ? "pending" : "in_review",
    verificationStatus: "pending",
    isIdentityVerified: false,
    canWork: false,
  };
};

const getRejectionReason = (reviewResult?: SumsubReviewStatusResponse["reviewResult"]) =>
  reviewResult?.moderationComment ??
  (Array.isArray(reviewResult?.rejectLabels) ? reviewResult?.rejectLabels.join(", ") : null) ??
  null;

const safePayloadReference = async (userId: string, payload: unknown) => {
  const db = getAdminDb();
  const payloadRef = db.collection("kycExternalPayloads").doc();

  await payloadRef.set({
    provider: "sumsub",
    userId,
    payload,
    createdAt: FieldValue.serverTimestamp(),
  });

  return payloadRef.path;
};

const updateUserKycState = async (
  userId: string,
  input: {
    applicantId: string | null;
    status: ReturnType<typeof mapSumsubStatus>;
    score: number | null;
    rejectionReason: string | null;
    externalPayloadPath: string | null;
    rawStatus?: unknown;
  },
) => {
  const db = getAdminDb();
  const approved = input.status.verificationStatus === "approved";
  const userRef = db.collection("users").doc(userId);

  console.log("[sumsub-server] writing KYC state", {
    userId,
    applicantId: input.applicantId,
    status: input.status,
    approved,
  });

  await userRef.set(
    {
      kycProvider: "sumsub",
      kycExternalUserId: userId,
      kycSessionId: input.applicantId ?? userId,
      kycStatus: input.status.kycStatus,
      kycScore: input.score,
      verificationStatus: input.status.verificationStatus,
      isIdentityVerified: input.status.isIdentityVerified,
      canWork: input.status.canWork,
      rejectionReason: input.rejectionReason,
      externalVerificationPayload: input.externalPayloadPath
        ? {
            provider: "sumsub",
            ref: input.externalPayloadPath,
          }
        : null,
      verifiedAt: approved ? FieldValue.serverTimestamp() : null,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  const finalUserSnapshot = await userRef.get();
  const finalUser = finalUserSnapshot.data() ?? {};
  console.log("[sumsub-server] KYC state written", {
    userId,
    final: {
      verificationStatus: finalUser.verificationStatus ?? null,
      kycStatus: finalUser.kycStatus ?? null,
      isIdentityVerified: finalUser.isIdentityVerified ?? null,
      canWork: finalUser.canWork ?? null,
      verifiedAt: finalUser.verifiedAt ?? null,
      applicantId: finalUser.applicantId ?? null,
      kycSessionId: finalUser.kycSessionId ?? null,
    },
  });
};

export const createVerificationSession = async (userId: string): Promise<SumsubVerificationSession> => {
  const db = getAdminDb();
  const env = getSumsubEnv();
  const profileSnapshot = await db.collection("users").doc(userId).get();
  const profile = profileSnapshot.data() ?? {};

  const accessToken = await requestSumsub<SumsubAccessTokenResponse>("POST", "/resources/accessTokens/sdk", {
    userId,
    levelName: env.levelName,
    ttlInSecs: 600,
    applicantIdentifiers: {
      email: typeof profile.email === "string" ? profile.email : undefined,
      phone: typeof profile.phone === "string" ? profile.phone : undefined,
    },
  });
  const applicant = await getApplicantByExternalUserId(userId);
  const applicantId = applicant?.id ?? null;

  const alreadyApproved =
    profile.verificationStatus === "approved" &&
    profile.isIdentityVerified === true &&
    profile.canWork === true;
  const userRef = db.collection("users").doc(userId);

  console.log("[sumsub-server] access-token KYC state check", {
    userId,
    alreadyApproved,
    current: {
      verificationStatus: profile.verificationStatus ?? null,
      kycStatus: profile.kycStatus ?? null,
      isIdentityVerified: profile.isIdentityVerified ?? null,
      canWork: profile.canWork ?? null,
      verifiedAt: profile.verifiedAt ?? null,
    },
  });

  if (!alreadyApproved) {
    await userRef.set(
      {
      kycProvider: "sumsub",
      kycExternalUserId: userId,
      kycSessionId: applicantId ?? userId,
      kycStatus: "pending",
      verificationStatus: "pending",
      isIdentityVerified: false,
      canWork: false,
      updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  } else {
    await userRef.set(
      {
        kycProvider: "sumsub",
        kycExternalUserId: userId,
        kycSessionId: applicantId ?? profile.kycSessionId ?? userId,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }

  return {
    provider: "sumsub",
    userId,
    sessionId: applicantId ?? userId,
    applicantId,
    externalUserId: userId,
    status: "pending",
    sdkToken: accessToken.token,
  };
};

export const getVerificationStatus = async (userId: string): Promise<SumsubVerificationStatus> => {
  const applicant = await getApplicantByExternalUserId(userId);
  const applicantId = applicant?.id ?? null;

  if (!applicantId) {
    return {
      provider: "sumsub",
      userId,
      sessionId: userId,
      applicantId: null,
      status: "pending",
      score: null,
      verificationStatus: "pending",
      rejectionReason: null,
      raw: applicant,
    };
  }

  const review = await getApplicantReviewStatus(applicantId);
  const status = mapSumsubStatus(review.reviewStatus, review.reviewResult?.reviewAnswer);
  const externalPayloadPath = await safePayloadReference(userId, review);
  const rejectionReason = getRejectionReason(review.reviewResult);

  await updateUserKycState(userId, {
    applicantId,
    status,
    score: null,
    rejectionReason,
    externalPayloadPath,
    rawStatus: review,
  });

  return {
    provider: "sumsub",
    userId,
    sessionId: applicantId,
    applicantId,
    status: status.kycStatus,
    score: null,
    verificationStatus: status.verificationStatus,
    rejectionReason,
    raw: review,
  };
};

export const handleSumsubWebhook = async (payload: SumsubWebhookPayload): Promise<SumsubVerificationStatus> => {
  const userId = payload.externalUserId;

  if (!userId) {
    throw new Error("El webhook de Sumsub no incluye externalUserId para mapear contra users/{uid}.");
  }

  const applicantId = payload.applicantId ?? null;
  const status = mapSumsubStatus(payload.reviewStatus, payload.reviewResult?.reviewAnswer);
  const rejectionReason = getRejectionReason(payload.reviewResult);
  const externalPayloadPath = await safePayloadReference(userId, payload);

  await updateUserKycState(userId, {
    applicantId,
    status,
    score: null,
    rejectionReason,
    externalPayloadPath,
    rawStatus: payload,
  });

  return {
    provider: "sumsub",
    userId,
    sessionId: applicantId ?? userId,
    applicantId,
    status: status.kycStatus,
    score: null,
    verificationStatus: status.verificationStatus,
    rejectionReason,
    raw: payload,
  };
};
