import crypto from "crypto";
import fs from "fs";
import path from "path";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

dotenv.config({ path: path.resolve(process.cwd(), "../.env") });
dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "dev-server/.env") });
dotenv.config({ path: path.resolve(process.cwd(), "functions/.env") });

const port = Number(process.env.PORT ?? process.env.SUMSUB_DEV_SERVER_PORT ?? 5055);
const skipFirebaseAdminAuth = process.env.DEV_SKIP_FIREBASE_ADMIN_AUTH === "true";
const autoApproveSumsubSandbox =
  process.env.NODE_ENV !== "production" && process.env.AUTO_APPROVE_SUMSUB_SANDBOX === "true";
const projectId = process.env.FIREBASE_PROJECT_ID ?? process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? "qchanga-fbc0b";

const resolveFirebaseServiceAccount = () => {
  const serviceAccountJson =
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? process.env.FIREBASE_ADMIN_SERVICE_ACCOUNT_JSON;

  if (serviceAccountJson?.trim()) {
    return {
      source: "FIREBASE_SERVICE_ACCOUNT_JSON",
      serviceAccount: JSON.parse(serviceAccountJson),
    };
  }

  const candidatePaths = [
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH,
    process.env.GOOGLE_APPLICATION_CREDENTIALS,
    path.resolve(process.cwd(), "firebase-service-account.json"),
    path.resolve(process.cwd(), "../firebase-service-account.json"),
  ].filter((value): value is string => Boolean(value?.trim()));
  const serviceAccountPath = candidatePaths.find((candidatePath) => fs.existsSync(candidatePath));

  if (!serviceAccountPath) {
    return null;
  }

  return {
    source: serviceAccountPath,
    serviceAccount: JSON.parse(fs.readFileSync(serviceAccountPath, "utf8")),
  };
};

let firebaseAdminInitError: string | null = null;
let firebaseServiceAccount: ReturnType<typeof resolveFirebaseServiceAccount> = null;

try {
  firebaseServiceAccount = resolveFirebaseServiceAccount();
} catch (error) {
  firebaseAdminInitError = `No se pudo leer Firebase Admin service account: ${
    error instanceof Error ? error.message : String(error)
  }`;
}

if (!getApps().length && firebaseServiceAccount) {
  initializeApp({
    credential: cert(firebaseServiceAccount.serviceAccount),
    projectId,
  });
  console.log("[sumsub-dev] Firebase Admin initialized", {
    authMode: skipFirebaseAdminAuth ? "body-uid-dev" : "bearer-token",
    credentialSource: firebaseServiceAccount.source,
    projectId,
  });
} else if (!getApps().length) {
  firebaseAdminInitError =
    firebaseAdminInitError ??
    "Faltan credenciales Firebase Admin. Configura FIREBASE_SERVICE_ACCOUNT_PATH, FIREBASE_SERVICE_ACCOUNT_JSON o deja firebase-service-account.json en el root del proyecto.";
  console.warn("[sumsub-dev] Firebase Admin not initialized", {
    message: firebaseAdminInitError,
    cwd: process.cwd(),
    checkedPaths: [
      path.resolve(process.cwd(), "firebase-service-account.json"),
      path.resolve(process.cwd(), "../firebase-service-account.json"),
    ],
  });
}

if (skipFirebaseAdminAuth) {
  console.log("[sumsub-dev] Firebase Admin auth skipped for local development");
}

const db = getApps().length ? getFirestore() : null;

const requireFirestore = () => {
  if (!db) {
    throw new Error(firebaseAdminInitError ?? "Firebase Admin no esta inicializado para escribir en Firestore.");
  }

  return db;
};

const getSafeSumsubConfigCheck = () => ({
  hasAppToken: Boolean(process.env.SUMSUB_APP_TOKEN),
  hasSecretKey: Boolean(process.env.SUMSUB_SECRET_KEY),
  levelName: process.env.SUMSUB_LEVEL_NAME ?? "QCHANGA-DNI-SELFIE",
  baseUrl: (process.env.SUMSUB_BASE_URL ?? "https://api.sumsub.com").replace(/\/$/, ""),
  hasFirebaseAdminApp: getApps().length > 0,
  firebaseAdminInitError,
  projectId,
  skipFirebaseAdminAuth,
});

console.log("[sumsub-dev] config-check", getSafeSumsubConfigCheck());

const getSumsubConfig = () => {
  const appToken = process.env.SUMSUB_APP_TOKEN;
  const secretKey = process.env.SUMSUB_SECRET_KEY;
  const levelName = process.env.SUMSUB_LEVEL_NAME ?? "QCHANGA-DNI-SELFIE";
  const baseUrl = (process.env.SUMSUB_BASE_URL ?? "https://api.sumsub.com").replace(/\/$/, "");

  if (!appToken || !secretKey || !levelName) {
    throw new Error("Faltan SUMSUB_APP_TOKEN, SUMSUB_SECRET_KEY o SUMSUB_LEVEL_NAME.");
  }

  return {
    appToken,
    secretKey,
    levelName,
    baseUrl,
  };
};

const signSumsubRequest = (secretKey: string, timestamp: string, method: string, urlPath: string, body = "") =>
  crypto
    .createHmac("sha256", secretKey)
    .update(`${timestamp}${method.toUpperCase()}${urlPath}${body}`)
    .digest("hex");

const sanitizeResponseBody = (value: unknown) => {
  if (!value || typeof value !== "object") {
    return value;
  }

  const copy = { ...(value as Record<string, unknown>) };
  for (const key of ["token", "accessToken"]) {
    if (typeof copy[key] === "string") {
      copy[key] = "[redacted]";
    }
  }
  return copy;
};

const createSumsubAccessToken = async (uid: string) => {
  const config = getSumsubConfig();
  const urlPath = "/resources/accessTokens/sdk";
  const body = JSON.stringify({
    userId: uid,
    levelName: config.levelName,
  });
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = signSumsubRequest(config.secretKey, timestamp, "POST", urlPath, body);
  const response = await fetch(`${config.baseUrl}${urlPath}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-App-Token": config.appToken,
      "X-App-Access-Ts": timestamp,
      "X-App-Access-Sig": signature,
    },
    body,
  });
  const rawBody = await response.text();
  let payload: unknown = null;
  let jsonParseError: string | null = null;

  try {
    payload = rawBody.trim() ? JSON.parse(rawBody) : null;
  } catch (error) {
    jsonParseError = error instanceof Error ? error.message : String(error);
  }

  console.log("[sumsub-dev] Sumsub access-token HTTP response", {
    status: response.status,
    ok: response.ok,
    hasResponseBody: Boolean(rawBody),
    responseBody: sanitizeResponseBody(payload) ?? rawBody.slice(0, 900),
    jsonParseError,
  });

  if (!response.ok) {
    console.error("[sumsub-dev] access token request failed", {
      method: "POST",
      path: urlPath,
      status: response.status,
      hasResponseBody: Boolean(payload),
      responseBody: sanitizeResponseBody(payload) ?? rawBody.slice(0, 900),
      jsonParseError,
      levelName: config.levelName,
      userId: uid,
      externalUserId: uid,
      signedBody: body,
      hasAppToken: Boolean(config.appToken),
      hasSecretKey: Boolean(config.secretKey),
      baseUrl: config.baseUrl,
    });
    throw new Error(
      payload && typeof payload === "object" && "description" in payload
        ? String((payload as { description?: unknown }).description)
        : "Sumsub rechazo la solicitud de accessToken.",
    );
  }

  if (!payload || typeof (payload as { token?: unknown }).token !== "string") {
    throw new Error("Sumsub no devolvio accessToken valido.");
  }

  return (payload as { token: string }).token;
};

const requestSumsub = async <TResponse,>(method: "GET" | "POST", urlPath: string, body?: Record<string, unknown>) => {
  const config = getSumsubConfig();
  const bodyText = body ? JSON.stringify(body) : "";
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = signSumsubRequest(config.secretKey, timestamp, method, urlPath, bodyText);
  const response = await fetch(`${config.baseUrl}${urlPath}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      "X-App-Token": config.appToken,
      "X-App-Access-Ts": timestamp,
      "X-App-Access-Sig": signature,
    },
    body: bodyText || undefined,
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    console.error("[sumsub-dev] Sumsub API request failed", {
      method,
      path: urlPath,
      status: response.status,
      hasResponseBody: Boolean(payload),
    });
    throw new SumsubApiError(
      payload && typeof payload === "object" && "description" in payload
        ? String((payload as { description?: unknown }).description)
        : "Sumsub rechazo la solicitud.",
      response.status,
      payload,
    );
  }

  return payload as TResponse;
};

const requestSumsubBinary = async (urlPath: string) => {
  const config = getSumsubConfig();
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = signSumsubRequest(config.secretKey, timestamp, "GET", urlPath);
  console.log("[sumsub-dev] binary download attempt");
  const response = await fetch(`${config.baseUrl}${urlPath}`, {
    method: "GET",
    headers: {
      "X-App-Token": config.appToken,
      "X-App-Access-Ts": timestamp,
      "X-App-Access-Sig": signature,
    },
  });

  if (!response.ok) {
    await response.text().catch(() => "");
    console.warn("[sumsub-dev] binary request failed", { status: response.status });
    return null;
  }

  const blob = await response.blob();
  console.log("[sumsub-dev] binary download succeeded", {
    status: response.status,
    contentType: response.headers.get("content-type") ?? null,
    bytes: blob.size,
  });

  return {
    blob,
    contentType: response.headers.get("content-type") ?? "image/jpeg",
  };
};

const uploadVerifiedSelfieToCloudinary = async (
  uid: string,
  input: {
    applicantId?: string | null;
    inspectionId?: string | null;
    imageId?: string | null;
    resourceType?: string | null;
  },
) => {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME ?? process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
  const uploadPreset = process.env.CLOUDINARY_UPLOAD_PRESET ?? process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

  console.log("[sumsub-dev] cloudinary config check", {
    uid,
    applicantId: input.applicantId ?? null,
    hasCloudName: Boolean(cloudName),
    hasUploadPreset: Boolean(uploadPreset),
    inspectionId: input.inspectionId ?? null,
    imageId: input.imageId ?? null,
    resourceType: input.resourceType ?? null,
  });

  if (!cloudName || !uploadPreset || (!input.inspectionId && !input.applicantId) || !input.imageId) {
    console.warn("[sumsub-dev] verified selfie upload skipped", {
      uid,
      applicantId: input.applicantId ?? null,
      reason: !cloudName
        ? "missing-cloudinary-cloud-name"
        : !uploadPreset
          ? "missing-cloudinary-upload-preset"
          : !input.inspectionId && !input.applicantId
            ? "missing-inspection-or-applicant-id"
            : "missing-image-id",
    });
    return null;
  }

  const imagePaths = [
    input.inspectionId
      ? `/resources/inspections/${encodeURIComponent(input.inspectionId)}/resources/${encodeURIComponent(input.imageId)}`
      : null,
    input.applicantId
      ? `/resources/applicants/${encodeURIComponent(input.applicantId)}/resources/${encodeURIComponent(input.imageId)}`
      : null,
  ].filter((value): value is string => Boolean(value));
  let image: Awaited<ReturnType<typeof requestSumsubBinary>> = null;

  for (const imagePath of imagePaths) {
    image = await requestSumsubBinary(imagePath);
    if (image) {
      break;
    }
  }

  if (!image) {
    return null;
  }

  const formData = new FormData();
  formData.append("file", image.blob, `${uid}-kyc-selfie.jpg`);
  formData.append("upload_preset", uploadPreset);
  formData.append("folder", `users/${uid}/profile/verified`);

  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, {
    method: "POST",
    body: formData,
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok || typeof payload?.secure_url !== "string") {
    console.warn("[sumsub-dev] verified selfie cloudinary upload failed", {
      uid,
      applicantId: input.applicantId ?? null,
      status: response.status,
      hasResponseBody: Boolean(payload),
    });
    return null;
  }

  console.log("[sumsub-dev] verified selfie cloudinary upload succeeded", {
    uid,
    applicantId: input.applicantId ?? null,
    status: response.status,
  });

  return payload.secure_url as string;
};

type SumsubApplicantResponse = {
  id?: string;
  externalUserId?: string;
};

class SumsubApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly payload: unknown,
  ) {
    super(message);
    this.name = "SumsubApiError";
  }
}

type SumsubApplicantDataResponse = Record<string, unknown>;
type SumsubRequiredIdDocsStatusResponse = Record<string, unknown>;
type SumsubAllDocsResponse = unknown;
type SumsubImageMetadataResponse = {
  items?: SumsubImageResource[];
};

type SumsubImageResource = {
  id?: string;
  imageId?: string;
  previewId?: string;
  inspectionId?: string;
  attemptId?: string;
  source?: string;
  type?: string;
  name?: string;
  fileType?: string;
  mimeType?: string;
  deactivated?: boolean;
  idDocDef?: {
    idDocType?: string;
    country?: string;
    idDocSubType?: string | null;
  };
  reviewResult?: {
    reviewAnswer?: string;
  };
  [key: string]: unknown;
};

type SumsubReviewStatusResponse = {
  reviewStatus?: string;
  reviewResult?: {
    reviewAnswer?: string;
    moderationComment?: string;
    rejectLabels?: string[];
  };
};

const getApplicantByExternalUserId = async (uid: string) =>
  requestSumsub<SumsubApplicantResponse>(
    "GET",
    `/resources/applicants/-;externalUserId=${encodeURIComponent(uid)}/one`,
  ).catch(() => null);

const getApplicantById = async (applicantId: string) =>
  requestSumsub<SumsubApplicantResponse>(
    "GET",
    `/resources/applicants/${encodeURIComponent(applicantId)}/one`,
  );

const isSumsubNotFound = (error: unknown) =>
  error instanceof SumsubApiError && (error.status === 404 || error.status === 400);

const ensureSumsubApplicant = async (
  uid: string,
  profile: Record<string, any>,
): Promise<{ applicant: SumsubApplicantResponse; recreated: boolean }> => {
  const storedApplicantId = [profile.sumsubApplicantId, profile.applicantId, profile.kycSessionId].find(
    (value) => typeof value === "string" && value.trim() && value !== uid,
  ) as string | undefined;

  console.log("[sumsub-dev] applicant resolution started", {
    uid,
    sumsubApplicantId: storedApplicantId ?? null,
    firestoreSumsubApplicantId: profile.sumsubApplicantId ?? null,
  });

  if (storedApplicantId) {
    try {
      const applicant = await getApplicantById(storedApplicantId);
      console.log("[sumsub-dev] stored applicant lookup response", {
        uid,
        sumsubApplicantId: storedApplicantId,
        sumsubResponse: applicant,
      });
      if (applicant?.id) return { applicant, recreated: false };
    } catch (error) {
      console.warn("[sumsub-dev] stored applicant lookup failed", {
        uid,
        sumsubApplicantId: storedApplicantId,
        status: error instanceof SumsubApiError ? error.status : null,
        sumsubResponse: error instanceof SumsubApiError ? error.payload : null,
        message: error instanceof Error ? error.message : String(error),
      });
      if (!isSumsubNotFound(error)) throw error;
    }
  }

  let applicant: SumsubApplicantResponse | null = null;
  try {
    applicant = await requestSumsub<SumsubApplicantResponse>(
      "GET",
      `/resources/applicants/-;externalUserId=${encodeURIComponent(uid)}/one`,
    );
    console.log("[sumsub-dev] externalUserId applicant lookup response", {
      uid,
      sumsubApplicantId: storedApplicantId ?? null,
      sumsubResponse: applicant,
    });
  } catch (error) {
    console.warn("[sumsub-dev] externalUserId applicant lookup failed", {
      uid,
      sumsubApplicantId: storedApplicantId ?? null,
      status: error instanceof SumsubApiError ? error.status : null,
      sumsubResponse: error instanceof SumsubApiError ? error.payload : null,
      message: error instanceof Error ? error.message : String(error),
    });
    if (!isSumsubNotFound(error)) throw error;
  }

  if (applicant?.id) return { applicant, recreated: false };

  const createdApplicant = await requestSumsub<SumsubApplicantResponse>(
    "POST",
    `/resources/applicants?levelName=${encodeURIComponent(getSumsubConfig().levelName)}`,
    {
      externalUserId: uid,
      email: typeof profile.email === "string" ? profile.email : undefined,
      phone: typeof profile.phone === "string" ? profile.phone : undefined,
    },
  );
  console.log("[sumsub-dev] applicant recreated", {
    uid,
    previousSumsubApplicantId: storedApplicantId ?? null,
    sumsubApplicantId: createdApplicant?.id ?? null,
    sumsubResponse: createdApplicant,
  });
  if (!createdApplicant?.id) throw new Error("Sumsub no devolvio un applicantId al recrear el applicant.");
  return { applicant: createdApplicant, recreated: true };
};

const getApplicantReviewStatus = async (applicantId: string) =>
  requestSumsub<SumsubReviewStatusResponse>(
    "GET",
    `/resources/applicants/${encodeURIComponent(applicantId)}/status`,
  );

const getApplicantData = async (applicantId: string) =>
  requestSumsub<SumsubApplicantDataResponse>(
    "GET",
    `/resources/applicants/${encodeURIComponent(applicantId)}/one`,
  ).catch(() => null);

const getRequiredIdDocsStatus = async (applicantId: string) =>
  requestSumsub<SumsubRequiredIdDocsStatusResponse>(
    "GET",
    `/resources/applicants/${encodeURIComponent(applicantId)}/requiredIdDocsStatus`,
  ).catch(() => null);

const getAllDocs = async (applicantId: string) =>
  requestSumsub<SumsubAllDocsResponse>(
    "GET",
    `/resources/applicants/${encodeURIComponent(applicantId)}/allDocs/docs`,
  ).catch(() => null);

const getApplicantImageMetadata = async (applicantId: string) =>
  requestSumsub<SumsubImageMetadataResponse>(
    "GET",
    `/resources/applicants/${encodeURIComponent(applicantId)}/metadata/resources`,
  )
    .then((metadata) => {
      console.log("[sumsub-dev] image metadata loaded", {
        applicantId,
        resourcesCount: Array.isArray(metadata?.items) ? metadata.items.length : 0,
      });
      return metadata;
    })
    .catch((error) => {
    console.warn("[sumsub-dev] image metadata unavailable", {
      applicantId,
      message: error instanceof Error ? error.message : String(error),
    });
    return null;
  });

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const collectRecords = (value: unknown): Record<string, unknown>[] => {
  if (Array.isArray(value)) {
    return value.flatMap(collectRecords);
  }

  if (!isRecord(value)) {
    return [];
  }

  return [value, ...Object.values(value).flatMap(collectRecords)];
};

const getUpperText = (value: unknown) => (typeof value === "string" ? value.toUpperCase() : null);

const getNestedReviewAnswer = (record: Record<string, unknown>) => {
  const direct = getUpperText(record.reviewAnswer);
  const nested = isRecord(record.reviewResult) ? getUpperText(record.reviewResult.reviewAnswer) : null;

  return direct ?? nested;
};

const getRejectLabels = (reviewResult?: SumsubReviewStatusResponse["reviewResult"]) =>
  Array.isArray(reviewResult?.rejectLabels) ? reviewResult.rejectLabels : [];

const ADULT_REJECTION_REASON = "Debes ser mayor de 18 años para verificar tu cuenta.";
const DUPLICATE_DNI_REJECTION_REASON = "Ya existe una cuenta registrada con este DNI.";

const normalizeDni = (value: unknown) => (typeof value === "string" ? value.replace(/\D/g, "") : "");

const normalizeBirthDate = (value: unknown) => {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }

  const slashMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    return `${slashMatch[1].padStart(2, "0")}/${slashMatch[2].padStart(2, "0")}/${slashMatch[3]}`;
  }

  return null;
};

const getAgeFromBirthDate = (birthDate: string | null) => {
  if (!birthDate) {
    return null;
  }

  const match = birthDate.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) {
    return null;
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(year, month - 1, day);

  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }

  const today = new Date();
  let age = today.getFullYear() - year;
  const currentMonth = today.getMonth() + 1;
  const currentDay = today.getDate();

  if (currentMonth < month || (currentMonth === month && currentDay < day)) {
    age -= 1;
  }

  return age >= 0 && age < 130 ? age : null;
};

const getBirthDateFromSumsubData = (...sources: unknown[]) => {
  const birthDateKeys = new Set(["dob", "dateOfBirth", "birthDate", "birthDateFromDocument"]);

  for (const record of sources.flatMap(collectRecords)) {
    for (const [key, value] of Object.entries(record)) {
      if (birthDateKeys.has(key) || key.toLowerCase().includes("birthdate")) {
        const birthDate = normalizeBirthDate(value);

        if (birthDate) {
          return birthDate;
        }
      }
    }
  }

  return null;
};

const getResourceImageId = (item: SumsubImageResource | null | undefined) =>
  typeof item?.id === "string" && item.id.trim()
    ? item.id.trim()
    : typeof item?.imageId === "string" && item.imageId.trim()
      ? item.imageId.trim()
      : "";

const getResourceInspectionId = (item: SumsubImageResource | null | undefined) =>
  typeof item?.inspectionId === "string" && item.inspectionId.trim() ? item.inspectionId.trim() : "";

const getResourceKind = (item: SumsubImageResource | null | undefined) =>
  [
    item?.idDocDef?.idDocType,
    item?.source,
    item?.type,
    item?.name,
    item?.fileType,
    item?.mimeType,
  ]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join(" ")
    .toUpperCase();

const getResourceReviewAnswer = (item: SumsubImageResource | null | undefined) =>
  item?.reviewResult?.reviewAnswer?.toUpperCase() ?? null;

const isSelfieLikeResource = (item: SumsubImageResource) => {
  const kind = getResourceKind(item);
  const source = item.source?.toLowerCase();
  const idDocType = item.idDocDef?.idDocType?.toUpperCase();

  return (
    idDocType === "SELFIE" ||
    idDocType === "VIDEO_SELFIE" ||
    source === "liveness" ||
    source === "videoidentsnapshot" ||
    source === "videoident" ||
    source === "applicantphoto" ||
    source === "applicant_photo" ||
    kind.includes("SELFIE") ||
    kind.includes("LIVENESS") ||
    kind.includes("FACE") ||
    kind.includes("VIDEOIDENTSNAPSHOT") ||
    kind.includes("APPLICANT_PHOTO") ||
    kind.includes("APPLICANT PHOTO")
  );
};

const getSelfieResourceScore = (item: SumsubImageResource) => {
  const kind = getResourceKind(item);
  const reviewAnswer = getResourceReviewAnswer(item);
  let score = 0;

  if (reviewAnswer === "GREEN") {
    score += 100;
  }
  if (kind.includes("SELFIE")) {
    score += 50;
  }
  if (kind.includes("LIVENESS")) {
    score += 40;
  }
  if (kind.includes("VIDEOIDENTSNAPSHOT") || kind.includes("VIDEOIDENT")) {
    score += 30;
  }
  if (kind.includes("FACE")) {
    score += 20;
  }
  if (kind.includes("APPLICANT_PHOTO") || kind.includes("APPLICANT PHOTO")) {
    score += 10;
  }

  return score;
};

const describeSumsubImageResources = (metadata: SumsubImageMetadataResponse | null) => {
  const items = Array.isArray(metadata?.items) ? metadata.items : [];

  return items.map((item, index) => ({
    index,
    imageId: getResourceImageId(item) || null,
    id: item.id ?? null,
    previewId: item.previewId ?? null,
    inspectionId: item.inspectionId ?? null,
    attemptId: item.attemptId ?? null,
    source: item.source ?? null,
    type: item.type ?? null,
    name: item.name ?? null,
    idDocType: item.idDocDef?.idDocType ?? null,
    reviewAnswer: item.reviewResult?.reviewAnswer ?? null,
    deactivated: item.deactivated ?? null,
    selfieCandidate: item.deactivated !== true && Boolean(getResourceImageId(item)) && isSelfieLikeResource(item),
    keys: Object.keys(item).slice(0, 20),
  }));
};

const getApprovedSelfieResource = (metadata: SumsubImageMetadataResponse | null) => {
  const items = Array.isArray(metadata?.items) ? metadata.items : [];
  const candidates = items
    .filter((item) => item.deactivated !== true && Boolean(getResourceImageId(item)) && isSelfieLikeResource(item))
    .sort((a, b) => getSelfieResourceScore(b) - getSelfieResourceScore(a));

  return candidates[0] ?? null;
};

const syncVerifiedSelfieFromSumsub = async (uid: string, options: { forceDev?: boolean } = {}) => {
  const firestore = requireFirestore();

  const userRef = firestore.collection("users").doc(uid);
  const userSnapshot = await userRef.get();
  const user = userSnapshot.data() ?? {};

  if (!options.forceDev && (
      user.role !== "worker" ||
      user.verificationStatus !== "approved" ||
      user.isIdentityVerified !== true ||
      user.kycProvider !== "sumsub"
    )) {
    throw new Error("La cuenta no tiene KYC Sumsub aprobado.");
  }

  const applicantIdFromProfile =
    !options.forceDev && typeof user.applicantId === "string" && user.applicantId.trim()
      ? user.applicantId.trim()
      : !options.forceDev && typeof user.kycSessionId === "string" && user.kycSessionId.trim()
        ? user.kycSessionId.trim()
        : "";
  const applicant = await getApplicantByExternalUserId(uid);
  const applicantId = applicant?.id || applicantIdFromProfile;

  if (!applicantId) {
    throw new Error("No encontramos applicantId de Sumsub para esta cuenta.");
  }

  const review = await getApplicantReviewStatus(applicantId);
  const reviewStatus = review.reviewStatus ?? null;
  const reviewAnswer = review.reviewResult?.reviewAnswer ?? null;

  if (options.forceDev && (applicant?.externalUserId !== uid || reviewStatus !== "completed" || reviewAnswer !== "GREEN")) {
    console.warn("[sumsub-dev] force sync rejected because Sumsub is not approved for uid", {
      uid,
      applicantId,
      applicantExternalUserId: applicant?.externalUserId ?? null,
      reviewStatus,
      reviewAnswer,
    });
    throw new Error("Sumsub no confirma KYC completed/GREEN para este uid.");
  }

  const selfieMetadata = await getApplicantImageMetadata(applicantId);
  const approvedSelfieResource = getApprovedSelfieResource(selfieMetadata);
  const approvedSelfieImageId = getResourceImageId(approvedSelfieResource);

  console.log("[sumsub-dev] force selfie sync lookup", {
    uid,
    applicantId,
    forceDev: options.forceDev === true,
    applicantExternalUserId: applicant?.externalUserId ?? null,
    reviewStatus,
    reviewAnswer,
    resourcesCount: Array.isArray(selfieMetadata?.items) ? selfieMetadata.items.length : 0,
    selectedResource: approvedSelfieResource
      ? {
          imageId: approvedSelfieImageId || null,
          previewId: approvedSelfieResource.previewId ?? null,
          inspectionId: getResourceInspectionId(approvedSelfieResource) || null,
          source: approvedSelfieResource.source ?? null,
          type: approvedSelfieResource.type ?? null,
          name: approvedSelfieResource.name ?? null,
          idDocType: approvedSelfieResource.idDocDef?.idDocType ?? null,
          reviewAnswer: approvedSelfieResource.reviewResult?.reviewAnswer ?? null,
        }
      : null,
  });

  if (!approvedSelfieImageId) {
    console.warn("[sumsub-dev] Sumsub no devolvio selfie descargable para este applicant.", {
      uid,
      applicantId,
      resourcesCount: Array.isArray(selfieMetadata?.items) ? selfieMetadata.items.length : 0,
    });
    await userRef.set({
      verifiedSelfieResource: null,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    return {
      synced: false,
      applicantId,
      reason: "approved-selfie-resource-not-found",
      verifiedSelfieUrl: null,
    };
  }

  const verifiedSelfieUrl = await uploadVerifiedSelfieToCloudinary(uid, {
    applicantId,
    inspectionId: getResourceInspectionId(approvedSelfieResource) || null,
    imageId: approvedSelfieImageId,
    resourceType: approvedSelfieResource.idDocDef?.idDocType ?? approvedSelfieResource.source ?? null,
  });
  const verifiedSelfieResource = {
    provider: "sumsub",
    applicantId,
    inspectionId: getResourceInspectionId(approvedSelfieResource) || null,
    imageId: approvedSelfieImageId,
    previewId: approvedSelfieResource.previewId ?? null,
    source: approvedSelfieResource.source ?? null,
    idDocType: approvedSelfieResource.idDocDef?.idDocType ?? null,
  };

  if (!verifiedSelfieUrl) {
    console.warn("[sumsub-dev] Sumsub selfie found but download/upload failed.", {
      uid,
      applicantId,
      verifiedSelfieResource,
    });
    await userRef.set({
      verifiedSelfieResource,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    return {
      synced: false,
      applicantId,
      reason: "selfie-download-or-upload-failed",
      verifiedSelfieUrl: null,
      verifiedSelfieResource,
    };
  }

  const update = {
    kycProvider: "sumsub",
    kycExternalUserId: uid,
    kycSessionId: applicantId,
    applicantId,
    kycStatus: "approved",
    verificationStatus: "approved",
    isIdentityVerified: true,
    canWork: user.role === "worker" ? true : user.canWork === true,
    isAdult: true,
    approvedByBackend: true,
    verifiedSelfieUrl,
    profilePhotoUrl: verifiedSelfieUrl,
    profilePhotoURL: verifiedSelfieUrl,
    photoURL: verifiedSelfieUrl,
    avatarSource: "kyc_selfie",
    verifiedSelfieResource,
    verifiedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  };
  const batch = firestore.batch();
  const publicProfileUpdate = {
    profilePhotoUrl: verifiedSelfieUrl,
    profilePhotoURL: verifiedSelfieUrl,
    photoURL: verifiedSelfieUrl,
    verifiedSelfieUrl,
    avatarSource: "kyc_selfie",
    updatedAt: FieldValue.serverTimestamp(),
  };

  batch.set(userRef, update, { merge: true });
  batch.set(firestore.collection("publicProfiles").doc(uid), publicProfileUpdate, { merge: true });
  await batch.commit();

  console.log("[sumsub-dev] force selfie sync written", {
    uid,
    applicantId,
    verifiedSelfieUrl,
    userPath: `users/${uid}`,
    publicProfilePath: `publicProfiles/${uid}`,
    fields: Object.keys(update),
  });

  return {
    synced: true,
    forceDev: options.forceDev === true,
    applicantId,
    verifiedSelfieUrl,
    verifiedSelfieResource,
  };
};

const acceptedIdentityDocTypes = new Set(["ID_CARD", "IDENTITY_CARD", "ID", "DNI"]);
const acceptedIdentityCountries = new Set(["ARG", "AR"]);

const getDetectedDocuments = (...sources: unknown[]) =>
  sources
    .flatMap(collectRecords)
    .map((record) => ({
      idDocType: getUpperText(record.idDocType ?? record.docType ?? record.type),
      country: getUpperText(record.country ?? record.countryCode),
      reviewAnswer: getNestedReviewAnswer(record),
      reviewStatus: getUpperText(record.reviewStatus ?? record.status),
    }))
    .filter((document) => document.idDocType || document.country || document.reviewAnswer || document.reviewStatus);

const hasApprovedIdentityDocument = (detectedDocuments: ReturnType<typeof getDetectedDocuments>) =>
  detectedDocuments.some(
    (document) =>
      document.idDocType &&
      acceptedIdentityDocTypes.has(document.idDocType) &&
      document.country &&
      acceptedIdentityCountries.has(document.country) &&
      (document.reviewAnswer === "GREEN" || document.reviewStatus === "COMPLETED"),
  );

const hasApprovedFaceOrLivenessCheck = (...sources: unknown[]) =>
  collectRecords(sources).some((record) => {
    const keyText = Object.entries(record)
      .map(([key, value]) => `${key}:${typeof value === "string" ? value : ""}`)
      .join("|")
      .toUpperCase();
    const looksLikeFaceCheck =
      keyText.includes("SELFIE") ||
      keyText.includes("LIVENESS") ||
      keyText.includes("FACE") ||
      keyText.includes("APPLICANT_DATA");
    const answer = getNestedReviewAnswer(record);
    const status = getUpperText(record.reviewStatus ?? record.status);

    return looksLikeFaceCheck && (answer === "GREEN" || status === "COMPLETED");
  });

type SumsubApprovalDecision = {
  approved: boolean;
  autoApproveSumsubSandbox: boolean;
  externalUserIdMatches: boolean;
  reviewStatus: string | null;
  reviewAnswer: string | null;
  rejectLabels: string[];
  detectedDocuments: ReturnType<typeof getDetectedDocuments>;
  documentCheckPassed: boolean;
  faceOrLivenessPassed: boolean;
  hasReviewProgress: boolean;
  reasons: string[];
  adult?: boolean | null;
  age?: number | null;
  birthDate?: string | null;
  duplicateDni?: boolean;
  dniNormalized?: string | null;
};

const mapSumsubStatus = (
  input: {
    uid: string;
    applicant: SumsubApplicantResponse;
    review: SumsubReviewStatusResponse;
    applicantData: SumsubApplicantDataResponse | null;
    requiredIdDocsStatus: SumsubRequiredIdDocsStatusResponse | null;
    allDocs: SumsubAllDocsResponse | null;
  },
) => {
  const reviewStatus = input.review.reviewStatus;
  const reviewAnswer = input.review.reviewResult?.reviewAnswer;
  const rejectLabels = getRejectLabels(input.review.reviewResult);
  const detectedDocuments = getDetectedDocuments(input.applicantData, input.requiredIdDocsStatus, input.allDocs);
  const externalUserIdMatches = input.applicant.externalUserId === input.uid;
  const reviewIsGreen = reviewStatus === "completed" && reviewAnswer === "GREEN" && rejectLabels.length === 0;
  const documentCheckPassed = hasApprovedIdentityDocument(detectedDocuments);
  const faceOrLivenessPassed = hasApprovedFaceOrLivenessCheck(
    input.applicantData,
    input.requiredIdDocsStatus,
    input.allDocs,
  );
  const hasReviewProgress =
    typeof reviewStatus === "string" &&
    reviewStatus.trim().length > 0 &&
    reviewStatus !== "init" &&
    (reviewStatus === "completed" || detectedDocuments.length > 0 || faceOrLivenessPassed);
  const canAutoApprove = externalUserIdMatches && reviewIsGreen;
  const approvalDecision: SumsubApprovalDecision = {
    approved: canAutoApprove,
    autoApproveSumsubSandbox,
    externalUserIdMatches,
    reviewStatus: reviewStatus ?? null,
    reviewAnswer: reviewAnswer ?? null,
    rejectLabels,
    detectedDocuments,
    documentCheckPassed,
    faceOrLivenessPassed,
    hasReviewProgress,
    reasons: [
      !externalUserIdMatches ? "externalUserId no coincide con Firebase uid" : null,
      !reviewIsGreen ? "reviewStatus/reviewAnswer no confirman GREEN final sin rechazos" : null,
      !documentCheckPassed ? "Sumsub no devolvio detalle verificable de DNI/ID_CARD ARG en status polling" : null,
      !faceOrLivenessPassed ? "Sumsub no devolvio detalle verificable de selfie/liveness en status polling" : null,
    ].filter((reason): reason is string => Boolean(reason)),
  };

  if (canAutoApprove) {
    return {
      kycStatus: "approved",
      verificationStatus: "approved",
      isIdentityVerified: true,
      canWork: true,
      approvalDecision,
    };
  }

  if (reviewStatus === "completed" && reviewAnswer === "RED") {
    return {
      kycStatus: "rejected",
      verificationStatus: "rejected",
      isIdentityVerified: false,
      canWork: false,
      approvalDecision,
    };
  }

  return {
    kycStatus: hasReviewProgress ? "in_review" : "pending",
    verificationStatus: "pending",
    isIdentityVerified: false,
    canWork: false,
    approvalDecision,
  };
};

const getRejectionReason = (reviewResult?: SumsubReviewStatusResponse["reviewResult"]) =>
  reviewResult?.moderationComment ??
  (Array.isArray(reviewResult?.rejectLabels) ? reviewResult.rejectLabels.join(", ") : null) ??
  null;

const getAuthenticatedUid = async (request: express.Request) => {
  const authorization = request.header("authorization") ?? "";
  const idToken = authorization.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : null;
  const bodyUid = typeof request.body?.uid === "string" && request.body.uid.trim() ? request.body.uid.trim() : null;

  console.log("[sumsub-dev] auth input", {
    hasAuthorization: Boolean(authorization),
    hasBearerToken: Boolean(idToken),
    bodyUid,
    skipFirebaseAdminAuth,
  });

  if (skipFirebaseAdminAuth) {
    if (!bodyUid || bodyUid === "dev-local-user") {
      throw new Error("DEV_SKIP_FIREBASE_ADMIN_AUTH requiere body.uid real. No se permite usar dev-local-user para KYC.");
    }

    console.log("[sumsub-dev] using body uid as externalUserId because Firebase Admin auth is skipped", {
      uid: bodyUid,
    });
    return bodyUid;
  }

  if (!idToken) {
    return null;
  }

  let verifiedToken: Awaited<ReturnType<ReturnType<typeof getAuth>["verifyIdToken"]>>;
  try {
    verifiedToken = await getAuth().verifyIdToken(idToken);
  } catch (error) {
    console.error("[sumsub-dev] Firebase token verification failed", {
      hasAuthorization: Boolean(authorization),
      hasBearerToken: Boolean(idToken),
      bodyUid,
      projectId,
      hasFirebaseAdminApp: getApps().length > 0,
      message: error instanceof Error ? error.message : String(error),
      code: error && typeof error === "object" && "code" in error ? String(error.code) : null,
    });
    throw error;
  }
  const verifiedUid = verifiedToken.uid;

  if (bodyUid && bodyUid !== verifiedUid) {
    throw new Error(`El body.uid (${bodyUid}) no coincide con el Firebase auth.uid (${verifiedUid}).`);
  }

  console.log("[sumsub-dev] Firebase token verified", {
    authUid: verifiedUid,
    bodyUid,
    externalUserId: verifiedUid,
  });

  return verifiedUid;
};

const app = express();

app.use(cors({ origin: "*" }));
app.use(express.json({ limit: "1mb" }));
app.use((request, _response, next) => {
  console.log("[sumsub-dev] incoming", request.method, request.url);
  next();
});

app.get("/health", (_request, response) => {
  response.json({ ok: true });
});

console.log("[sumsub-dev] Registered route: GET /health");
console.log("[sumsub-dev] Registered route: GET /sumsub/config-check");
console.log("[sumsub-dev] Registered route: POST /sumsub/access-token");
console.log("[sumsub-dev] Registered route: POST /sumsub/status");
console.log("[sumsub-dev] Registered route: POST /sumsub/sync-selfie");

app.get("/sumsub/config-check", (_request, response) => {
  response.json(getSafeSumsubConfigCheck());
});

app.post("/sumsub/access-token", async (request, response) => {
  try {
    console.log("[sumsub-dev] access-token request received", {
      hasAuthorization: Boolean(request.header("authorization")),
      hasBearerToken: Boolean((request.header("authorization") ?? "").startsWith("Bearer ")),
      bodyUid: typeof request.body?.uid === "string" ? request.body.uid : null,
      contentType: request.header("content-type") ?? null,
    });

    const uid = await getAuthenticatedUid(request);

    if (!uid) {
      console.warn("[sumsub-dev] access-token rejected: missing Authorization Bearer");
      response.status(401).json({ message: "Falta Authorization Bearer token." });
      return;
    }

    const userRef = db?.collection("users").doc(uid) ?? null;
    const currentUserSnapshot = userRef ? await userRef.get() : null;
    const currentUser = currentUserSnapshot?.data() ?? {};
    const { applicant, recreated } = await ensureSumsubApplicant(uid, currentUser);
    const applicantId = applicant.id as string;

    if (userRef) {
      await userRef.set(
        {
          sumsubApplicantId: applicantId,
          applicantId,
          kycSessionId: applicantId,
          kycExternalUserId: uid,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true },
      );
    }

    console.log("[sumsub-dev] creating Sumsub token with resolved applicant", {
      uid,
      externalUserId: uid,
      sumsubApplicantId: applicantId,
      recreatedApplicant: recreated,
    });
    const accessToken = await createSumsubAccessToken(uid);

    console.log("[sumsub-dev] Sumsub token created", {
      uid,
      externalUserId: uid,
      applicantId,
      hasAccessToken: Boolean(accessToken),
      levelName: getSumsubConfig().levelName,
    });

    if (db) {
      const userRef = db.collection("users").doc(uid);
      const alreadyApproved =
        currentUser.verificationStatus === "approved" &&
        currentUser.isIdentityVerified === true &&
        currentUser.canWork === true;

      console.log("[sumsub-dev] access-token KYC state check", {
        uid,
        path: `users/${uid}`,
        alreadyApproved,
        current: {
          verificationStatus: currentUser.verificationStatus ?? null,
          kycStatus: currentUser.kycStatus ?? null,
          isIdentityVerified: currentUser.isIdentityVerified ?? null,
          canWork: currentUser.canWork ?? null,
          verifiedAt: currentUser.verifiedAt ?? null,
        },
      });

      if (!alreadyApproved) {
        const pendingPayload = {
          kycProvider: "sumsub",
          kycExternalUserId: uid,
          kycSessionId: applicantId ?? uid,
          applicantId,
          sumsubApplicantId: applicantId,
          kycStatus: "pending",
          verificationStatus: "pending",
          isIdentityVerified: false,
          canWork: false,
          updatedAt: FieldValue.serverTimestamp(),
        };
        console.log("[sumsub-dev] writing pending KYC state", { uid, path: `users/${uid}`, payload: pendingPayload });
        await userRef.set(pendingPayload, { merge: true });
        const writtenSnapshot = await userRef.get();
        const writtenUser = writtenSnapshot.data() ?? {};
        console.log("[sumsub-dev] pending KYC state written", {
          uid,
          path: `users/${uid}`,
          final: {
            verificationStatus: writtenUser.verificationStatus ?? null,
            kycStatus: writtenUser.kycStatus ?? null,
            isIdentityVerified: writtenUser.isIdentityVerified ?? null,
            canWork: writtenUser.canWork ?? null,
            verifiedAt: writtenUser.verifiedAt ?? null,
          },
        });
      } else {
        await userRef.set(
          {
            kycProvider: "sumsub",
            kycExternalUserId: uid,
            kycSessionId: applicantId ?? currentUser.kycSessionId ?? uid,
            applicantId: applicantId ?? currentUser.applicantId ?? null,
            sumsubApplicantId: applicantId,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
        console.log("[sumsub-dev] preserving approved KYC state during access-token request", {
          uid,
          path: `users/${uid}`,
        });
      }
    }

    response.json({
      success: true,
      token: accessToken,
      accessToken,
      payload: {
        token: accessToken,
        accessToken,
      },
      userId: uid,
      externalUserId: uid,
      applicantId,
      sumsubApplicantId: applicantId,
      recreatedApplicant: recreated,
      levelName: getSumsubConfig().levelName,
    });
  } catch (error) {
    console.error("[sumsub-dev] access-token failed", {
      message: error instanceof Error ? error.message : "unknown error",
      stack: error instanceof Error ? error.stack : null,
      bodyUid: typeof request.body?.uid === "string" ? request.body.uid : null,
      hasAuthorization: Boolean(request.header("authorization")),
      hasBearerToken: Boolean((request.header("authorization") ?? "").startsWith("Bearer ")),
      hasFirebaseAdminApp: getApps().length > 0,
      firebaseAdminInitError,
      projectId,
    });
    response.status(500).json({
      message: error instanceof Error ? error.message : "No se pudo generar el accessToken de Sumsub.",
    });
  }
});

app.post("/sumsub/status", async (request, response) => {
  try {
    const uid = await getAuthenticatedUid(request);

    if (!uid) {
      response.status(401).json({ message: "Falta Authorization Bearer token." });
      return;
    }

    const applicant = await getApplicantByExternalUserId(uid);
    const applicantId = applicant?.id ?? null;

    if (!applicantId) {
      response.json({
        success: true,
        provider: "sumsub",
        userId: uid,
        externalUserId: uid,
        applicantId: null,
        reviewStatus: null,
        reviewAnswer: null,
        kycStatus: "pending",
        verificationStatus: "pending",
        isIdentityVerified: false,
        canWork: false,
      });
      return;
    }
    const confirmedApplicant = applicant as SumsubApplicantResponse;

    const [review, applicantData, requiredIdDocsStatus, allDocs] = await Promise.all([
      getApplicantReviewStatus(applicantId),
      getApplicantData(applicantId),
      getRequiredIdDocsStatus(applicantId),
      getAllDocs(applicantId),
    ]);
    console.log("[sumsub-dev] Sumsub status API responses", {
      uid,
      applicantId,
      applicant: sanitizeResponseBody(confirmedApplicant),
      review: sanitizeResponseBody(review),
      applicantData: sanitizeResponseBody(applicantData),
      requiredIdDocsStatus: sanitizeResponseBody(requiredIdDocsStatus),
      allDocs: sanitizeResponseBody(allDocs),
    });
    const reviewStatus = review.reviewStatus ?? null;
    const reviewAnswer = review.reviewResult?.reviewAnswer ?? null;
    let mapped = mapSumsubStatus({
      uid,
      applicant: confirmedApplicant,
      review,
      applicantData,
      requiredIdDocsStatus,
      allDocs,
    });
    let rejectionReason = getRejectionReason(review.reviewResult);

    if (db) {
      const currentUserSnapshot = await db.collection("users").doc(uid).get();
      const currentUser = currentUserSnapshot.data() ?? {};
      const profileBirthDate = normalizeBirthDate(currentUser.birthDate);
      const sumsubBirthDate = getBirthDateFromSumsubData(applicantData, requiredIdDocsStatus, allDocs);
      const birthDate = profileBirthDate ?? sumsubBirthDate;
      const age =
        typeof currentUser.age === "number" && currentUser.age >= 0 && currentUser.age < 130
          ? currentUser.age
          : getAgeFromBirthDate(birthDate);
      const currentDniNormalized =
        normalizeDni(currentUser.dniNormalized) || normalizeDni(currentUser.dni);
      let hasDuplicateDni = false;

      if (currentDniNormalized) {
        const dniIndexSnapshot = await db.collection("dniIndex").doc(currentDniNormalized).get();
        const indexedUserId = dniIndexSnapshot.exists ? dniIndexSnapshot.data()?.userId : null;
        const duplicateUsersSnapshot = await db
          .collection("users")
          .where("dniNormalized", "==", currentDniNormalized)
          .get();
        hasDuplicateDni =
          Boolean(indexedUserId && indexedUserId !== uid) ||
          duplicateUsersSnapshot.docs.some((snapshot) => {
            const data = snapshot.data();

            return (
              snapshot.id !== uid &&
              data.accountStatus !== "deleted" &&
              data.accountStatus !== "deactivated"
            );
          });
      }

      if (mapped.verificationStatus === "approved" && age !== null && age < 18) {
        mapped = {
          kycStatus: "rejected",
          verificationStatus: "rejected",
          isIdentityVerified: false,
          canWork: false,
          approvalDecision: {
            ...mapped.approvalDecision,
            approved: false,
            adult: false,
            age,
            birthDate,
            reasons: [...mapped.approvalDecision.reasons, "applicant-under-18"],
          },
        };
        rejectionReason = ADULT_REJECTION_REASON;
      } else if (mapped.verificationStatus === "approved" && hasDuplicateDni) {
        mapped = {
          kycStatus: "rejected",
          verificationStatus: "rejected",
          isIdentityVerified: false,
          canWork: false,
          approvalDecision: {
            ...mapped.approvalDecision,
            approved: false,
            duplicateDni: true,
            dniNormalized: currentDniNormalized,
            reasons: [...mapped.approvalDecision.reasons, "duplicate-dni"],
          },
        };
        rejectionReason = DUPLICATE_DNI_REJECTION_REASON;
      } else if (mapped.verificationStatus === "approved" && age === null) {
        mapped = {
          kycStatus: "in_review",
          verificationStatus: "pending",
          isIdentityVerified: false,
          canWork: false,
          approvalDecision: {
            ...mapped.approvalDecision,
            approved: false,
            adult: null,
            age: null,
            birthDate,
            reasons: [...mapped.approvalDecision.reasons, "adult-age-not-confirmed"],
          },
        };
        rejectionReason = null;
      } else if (mapped.verificationStatus === "approved") {
        mapped = {
          ...mapped,
          approvalDecision: {
            ...mapped.approvalDecision,
            approved: true,
            adult: true,
            age,
            birthDate,
            duplicateDni: false,
            dniNormalized: currentDniNormalized || null,
            reasons: [...mapped.approvalDecision.reasons, "provider-green-and-adult"],
          },
        };
      }
    } else if (mapped.verificationStatus === "approved") {
      mapped = {
        kycStatus: "in_review",
        verificationStatus: "pending",
        isIdentityVerified: false,
        canWork: false,
        approvalDecision: {
          ...mapped.approvalDecision,
          approved: false,
          reasons: [...mapped.approvalDecision.reasons, "firestore-unavailable-for-safety-checks"],
        },
      };
    }

    const selfieMetadata = mapped.verificationStatus === "approved" ? await getApplicantImageMetadata(applicantId) : null;
    const approvedSelfieResource = getApprovedSelfieResource(selfieMetadata);
    const approvedSelfieImageId = getResourceImageId(approvedSelfieResource);
    if (mapped.verificationStatus === "approved") {
      console.log("[sumsub-dev] verified selfie lookup", {
        uid,
        applicantId,
        inspectionId: approvedSelfieResource?.inspectionId ?? null,
        metadataItemsCount: Array.isArray(selfieMetadata?.items) ? selfieMetadata.items.length : 0,
        resourcesCount: Array.isArray(selfieMetadata?.items) ? selfieMetadata.items.length : 0,
        foundApprovedSelfie: Boolean(approvedSelfieImageId),
        selfieResource: approvedSelfieResource
          ? {
              imageId: approvedSelfieImageId || null,
              inspectionId: approvedSelfieResource.inspectionId ?? null,
              source: approvedSelfieResource.source ?? null,
              type: approvedSelfieResource.type ?? null,
              name: approvedSelfieResource.name ?? null,
              idDocType: approvedSelfieResource.idDocDef?.idDocType ?? null,
              reviewAnswer: approvedSelfieResource.reviewResult?.reviewAnswer ?? null,
            }
          : null,
      });
      if (!approvedSelfieImageId) {
        console.warn("[sumsub-dev] Sumsub no devolvio selfie descargable para este applicant.", {
          uid,
          applicantId,
          resourcesCount: Array.isArray(selfieMetadata?.items) ? selfieMetadata.items.length : 0,
        });
      }
    }

    console.log("[sumsub-dev] Sumsub status resolved", {
      uid,
      applicantId,
      applicantExternalUserId: confirmedApplicant.externalUserId ?? null,
      reviewStatus,
      reviewAnswer,
      rejectLabels: review.reviewResult?.rejectLabels ?? null,
      approvalDecision: mapped.approvalDecision,
      mapped,
      rejectionReason,
    });

    if (db) {
      const currentUserSnapshot = await db.collection("users").doc(uid).get();
      const currentUser = currentUserSnapshot.data() ?? {};
      const existingVerifiedSelfieUrl =
        typeof currentUser.verifiedSelfieUrl === "string" && currentUser.verifiedSelfieUrl.trim()
          ? currentUser.verifiedSelfieUrl.trim()
          : "";
      const downloadedVerifiedSelfieUrl = approvedSelfieResource
        ? await uploadVerifiedSelfieToCloudinary(uid, {
            applicantId,
            inspectionId: getResourceInspectionId(approvedSelfieResource) || null,
            imageId: approvedSelfieImageId || null,
            resourceType: approvedSelfieResource.idDocDef?.idDocType ?? approvedSelfieResource.source ?? null,
          })
        : null;
      if (mapped.verificationStatus === "approved") {
        console.log("[sumsub-dev] verified selfie sync result", {
          uid,
          applicantId,
          inspectionId: approvedSelfieResource?.inspectionId ?? null,
          foundApprovedSelfie: Boolean(approvedSelfieImageId),
          uploadedToCloudinary: Boolean(downloadedVerifiedSelfieUrl),
          finalUrl: downloadedVerifiedSelfieUrl ?? existingVerifiedSelfieUrl ?? null,
          reason: !approvedSelfieImageId
            ? "approved-selfie-resource-not-found"
            : !downloadedVerifiedSelfieUrl
              ? "selfie-download-or-upload-failed"
              : "synced",
        });
      }
      const nextProfilePhotoUrl = downloadedVerifiedSelfieUrl ?? existingVerifiedSelfieUrl;
      const payload = {
        kycProvider: "sumsub",
        kycExternalUserId: uid,
        kycSessionId: applicantId,
        kycStatus: mapped.kycStatus,
        verificationStatus: mapped.verificationStatus,
        isIdentityVerified: mapped.isIdentityVerified,
        canWork: mapped.canWork,
        isAdult: mapped.verificationStatus === "approved",
        approvedByBackend: mapped.approvalDecision.approved,
        rejectionReason,
        verifiedSelfieUrl: nextProfilePhotoUrl || null,
        profilePhotoUrl:
          nextProfilePhotoUrl || (typeof currentUser.profilePhotoUrl === "string" ? currentUser.profilePhotoUrl : ""),
        profilePhotoURL:
          nextProfilePhotoUrl || (typeof currentUser.profilePhotoURL === "string" ? currentUser.profilePhotoURL : ""),
        photoURL: nextProfilePhotoUrl || (typeof currentUser.photoURL === "string" ? currentUser.photoURL : ""),
        avatarSource:
          mapped.verificationStatus === "approved" && nextProfilePhotoUrl
            ? "kyc_selfie"
            : typeof currentUser.avatarSource === "string"
              ? currentUser.avatarSource
              : null,
        verifiedSelfieResource: approvedSelfieResource
          ? {
              provider: "sumsub",
              applicantId,
              imageId: approvedSelfieImageId || null,
              previewId: approvedSelfieResource.previewId ?? null,
              inspectionId: getResourceInspectionId(approvedSelfieResource) || null,
              source: approvedSelfieResource.source ?? null,
              idDocType: approvedSelfieResource.idDocDef?.idDocType ?? null,
            }
          : null,
        verifiedAt: mapped.verificationStatus === "approved" ? FieldValue.serverTimestamp() : null,
        updatedAt: FieldValue.serverTimestamp(),
      };

      console.log("[sumsub-dev] writing resolved KYC state", {
        uid,
        path: `users/${uid}`,
        fields: Object.keys(payload),
        payload: {
          verificationStatus: payload.verificationStatus,
          kycStatus: payload.kycStatus,
          isIdentityVerified: payload.isIdentityVerified,
          canWork: payload.canWork,
          verifiedAt: mapped.verificationStatus === "approved" ? "serverTimestamp" : null,
        },
      });

      await db.collection("users").doc(uid).set(payload, { merge: true });
      if (mapped.verificationStatus === "approved") {
        const publicProfilePhotoPayload = nextProfilePhotoUrl
          ? {
              profilePhotoUrl: nextProfilePhotoUrl,
              profilePhotoURL: nextProfilePhotoUrl,
              photoURL: nextProfilePhotoUrl,
              verifiedSelfieUrl: nextProfilePhotoUrl,
              avatarSource: "kyc_selfie",
              updatedAt: FieldValue.serverTimestamp(),
            }
          : {
              verifiedSelfieResource: payload.verifiedSelfieResource,
              updatedAt: FieldValue.serverTimestamp(),
            };
        await db.collection("publicProfiles").doc(uid).set(publicProfilePhotoPayload, { merge: true });
      }
      const shouldWriteWorkerVerification =
        mapped.verificationStatus === "approved" ||
        mapped.verificationStatus === "rejected" ||
        mapped.approvalDecision.hasReviewProgress === true;

      if (shouldWriteWorkerVerification) {
        await db.collection("worker_verifications").doc(uid).set(
          {
            uid,
            userId: uid,
            externalUserId: uid,
            provider: "sumsub",
            kycProvider: "sumsub",
            kycExternalUserId: uid,
            approvedByBackend: mapped.approvalDecision.approved,
            approvalDecision: mapped.approvalDecision,
            status: mapped.verificationStatus,
            verificationStatus: mapped.verificationStatus,
            kycStatus: mapped.kycStatus,
            isIdentityVerified: mapped.isIdentityVerified,
            canWork: mapped.canWork,
            isAdult: mapped.verificationStatus === "approved",
            rejectionReason,
            applicantId,
            reviewStatus,
            reviewAnswer,
            updatedAt: FieldValue.serverTimestamp(),
            createdAt: FieldValue.serverTimestamp(),
          },
          { merge: true },
        );
      } else {
        console.log("[sumsub-dev] worker_verifications write skipped: Sumsub has no real review progress", {
          uid,
          applicantId,
          reviewStatus,
          reviewAnswer,
          approvalDecision: mapped.approvalDecision,
        });
      }
      const finalUserSnapshot = await db.collection("users").doc(uid).get();
      const finalUser = finalUserSnapshot.data() ?? {};
      console.log("[sumsub-dev] resolved KYC state written", {
        uid,
        applicantId,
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
    }

    response.json({
      success: true,
      provider: "sumsub",
      userId: uid,
      externalUserId: uid,
      applicantId,
      reviewStatus,
      reviewAnswer,
      rejectionReason,
      message: rejectionReason,
      ...mapped,
      isAdult: mapped.verificationStatus === "approved",
      approvedByBackend: mapped.approvalDecision.approved,
      approvalDecision: mapped.approvalDecision,
    });
  } catch (error) {
    console.error("[sumsub-dev] status failed", error instanceof Error ? error.message : "unknown error");
    response.status(500).json({
      message: error instanceof Error ? error.message : "No se pudo consultar el estado de Sumsub.",
    });
  }
});

app.post("/sumsub/sync-selfie", async (request, response) => {
  try {
    const uid = await getAuthenticatedUid(request);

    if (!uid) {
      response.status(401).json({ message: "Falta Authorization Bearer token." });
      return;
    }

    const result = await syncVerifiedSelfieFromSumsub(uid, { forceDev: true });

    response.json({
      success: true,
      provider: "sumsub",
      userId: uid,
      externalUserId: uid,
      ...result,
    });
  } catch (error) {
    console.error("[sumsub-dev] sync-selfie failed", error instanceof Error ? error.message : "unknown error");
    response.status(500).json({
      message: error instanceof Error ? error.message : "No se pudo sincronizar la selfie verificada de Sumsub.",
    });
  }
});

app.listen(port, "0.0.0.0", () => {
  console.log(`[sumsub-dev] listening on http://0.0.0.0:${port}`);
});
