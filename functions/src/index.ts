import crypto from "crypto";
import { initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall, onRequest } from "firebase-functions/v2/https";
import * as logger from "firebase-functions/logger";

initializeApp();

type KycStatus = "pending" | "in_review" | "approved" | "rejected" | "expired";

type SumsubEnv = {
  appToken: string;
  secretKey: string;
  levelName: string;
  baseUrl: string;
};

type SumsubAccessTokenResponse = {
  token: string;
  userId: string;
};

type SumsubWebhookPayload = {
  applicantId?: string;
  externalUserId?: string;
  inspectionId?: string;
  type?: string;
  reviewStatus?: string;
  sandboxMode?: boolean;
  reviewResult?: {
    reviewAnswer?: string;
    reviewRejectType?: string;
    rejectLabels?: string[];
    moderationComment?: string;
    clientComment?: string;
  };
  [key: string]: unknown;
};

const db = getFirestore();

const getEnv = (): SumsubEnv => {
  const appToken = process.env.SUMSUB_APP_TOKEN;
  const secretKey = process.env.SUMSUB_SECRET_KEY;
  const levelName = process.env.SUMSUB_LEVEL_NAME ?? "QCHANGA-DNI-SELFIE";
  const baseUrl = process.env.SUMSUB_BASE_URL ?? "https://api.sumsub.com";

  if (!appToken || !secretKey || !levelName) {
    throw new HttpsError("failed-precondition", "Faltan variables backend de Sumsub Sandbox.");
  }

  return {
    appToken,
    secretKey,
    levelName,
    baseUrl: baseUrl.replace(/\/$/, ""),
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
  const env = getEnv();
  const bodyText = body ? JSON.stringify(body) : "";
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = signSumsubRequest(env.secretKey, timestamp, method, path, bodyText);
  const response = await fetch(`${env.baseUrl}${path}`, {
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
    logger.error("sumsub request failed", { path, status: response.status, payload });
    throw new HttpsError("internal", "Sumsub rechazo la solicitud.");
  }

  return payload as TResponse;
};

const verifyWebhookDigest = (rawBody: Buffer, headers: Record<string, string | string[] | undefined>) => {
  const digest = headers["x-payload-digest"];
  const digestAlg = headers["x-payload-digest-alg"];

  if (!digest) {
    // Configure a webhook secret in Sumsub to enforce signed callbacks.
    return true;
  }

  const secret = process.env.SUMSUB_WEBHOOK_SECRET ?? process.env.SUMSUB_SECRET_KEY;

  if (!secret) {
    return false;
  }

  const algorithmHeader = Array.isArray(digestAlg) ? digestAlg[0] : digestAlg;
  const algorithm =
    algorithmHeader === "HMAC_SHA512_HEX"
      ? "sha512"
      : algorithmHeader === "HMAC_SHA1_HEX"
        ? "sha1"
        : "sha256";
  const expected = crypto.createHmac(algorithm, secret).update(rawBody).digest("hex");
  const actual = Array.isArray(digest) ? digest[0] : digest;

  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
};

const mapSumsubStatus = (payload: SumsubWebhookPayload) => {
  const reviewAnswer = payload.reviewResult?.reviewAnswer;

  if (payload.reviewStatus === "completed" && reviewAnswer === "GREEN") {
    return {
      kycStatus: "approved" as KycStatus,
      verificationStatus: "approved" as const,
      isIdentityVerified: true,
      canWork: true,
      rejectionReason: null,
    };
  }

  if (payload.reviewStatus === "completed" && reviewAnswer === "RED") {
    return {
      kycStatus: "rejected" as KycStatus,
      verificationStatus: "rejected" as const,
      isIdentityVerified: false,
      canWork: false,
      rejectionReason:
        payload.reviewResult?.moderationComment ??
        payload.reviewResult?.clientComment ??
        payload.reviewResult?.rejectLabels?.join(", ") ??
        "Verificación rechazada por proveedor KYC.",
    };
  }

  return {
    kycStatus: payload.reviewStatus === "init" ? ("pending" as KycStatus) : ("in_review" as KycStatus),
    verificationStatus: "pending" as const,
    isIdentityVerified: false,
    canWork: false,
    rejectionReason: null,
  };
};

const savePayloadSummary = async (uid: string, payload: SumsubWebhookPayload) => {
  const summary = {
    provider: "sumsub",
    type: payload.type ?? null,
    applicantId: payload.applicantId ?? null,
    externalUserId: payload.externalUserId ?? null,
    inspectionId: payload.inspectionId ?? null,
    reviewStatus: payload.reviewStatus ?? null,
    reviewAnswer: payload.reviewResult?.reviewAnswer ?? null,
    reviewRejectType: payload.reviewResult?.reviewRejectType ?? null,
    rejectLabels: payload.reviewResult?.rejectLabels ?? null,
    sandboxMode: payload.sandboxMode ?? null,
    receivedAt: FieldValue.serverTimestamp(),
  };
  const payloadRef = db.collection("kycExternalPayloads").doc();

  await payloadRef.set({
    provider: "sumsub",
    uid,
    summary,
    payload,
    createdAt: FieldValue.serverTimestamp(),
  });

  return {
    summary,
    ref: payloadRef.path,
  };
};

const updateKycDocuments = async (uid: string, payload: SumsubWebhookPayload) => {
  const mapped = mapSumsubStatus(payload);
  const payloadInfo = await savePayloadSummary(uid, payload);
  const reviewedAt = FieldValue.serverTimestamp();
  const verifiedAt = mapped.verificationStatus === "approved" ? FieldValue.serverTimestamp() : null;
  const applicantId = payload.applicantId ?? payload.inspectionId ?? uid;
  const update = {
    kycProvider: "sumsub",
    kycStatus: mapped.kycStatus,
    verificationStatus: mapped.verificationStatus,
    kycSessionId: applicantId,
    applicantId,
    isIdentityVerified: mapped.isIdentityVerified,
    canWork: mapped.canWork,
    reviewedAt,
    verifiedAt,
    rejectionReason: mapped.rejectionReason,
    lastKycPayloadSummary: payloadInfo.summary,
    externalVerificationPayload: {
      provider: "sumsub",
      ref: payloadInfo.ref,
    },
    updatedAt: FieldValue.serverTimestamp(),
  };
  const batch = db.batch();

  batch.set(db.collection("users").doc(uid), update, { merge: true });
  batch.set(
    db.collection("worker_verifications").doc(uid),
    {
      uid,
      userId: uid,
      status: mapped.verificationStatus,
      ...update,
      submittedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  await batch.commit();

  return mapped;
};

export const createSumsubAccessToken = onCall({ region: "us-central1" }, async (request: any) => {
  const uid = request.auth?.uid;

  if (!uid) {
    throw new HttpsError("unauthenticated", "Debes iniciar sesion para verificar identidad.");
  }

  const env = getEnv();
  const profileSnapshot = await db.collection("users").doc(uid).get();
  const profile = profileSnapshot.data() ?? {};
  const response = await requestSumsub<SumsubAccessTokenResponse>("POST", "/resources/accessTokens/sdk", {
    userId: uid,
    levelName: env.levelName,
    ttlInSecs: 600,
    applicantIdentifiers: {
      email: typeof profile.email === "string" ? profile.email : undefined,
      phone: typeof profile.phone === "string" ? profile.phone : undefined,
    },
  });

  await db.collection("users").doc(uid).set(
    {
      kycProvider: "sumsub",
      kycStatus: "pending",
      verificationStatus: "pending",
      isIdentityVerified: false,
      canWork: false,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );

  return {
    accessToken: response.token,
  };
});

export const sumsubWebhook = onRequest({ region: "us-central1" }, async (request: any, response: any) => {
  if (request.method !== "POST") {
    response.status(405).send("Method not allowed");
    return;
  }

  const rawBody = request.rawBody;

  if (rawBody && !verifyWebhookDigest(rawBody, request.headers)) {
    response.status(401).send("Invalid webhook signature");
    return;
  }

  const payload = request.body as SumsubWebhookPayload;
  const uid = payload.externalUserId;

  if (!uid) {
    logger.error("sumsub webhook missing externalUserId", payload);
    response.status(400).send("Missing externalUserId");
    return;
  }

  await updateKycDocuments(uid, payload);
  response.status(200).json({ ok: true });
});
