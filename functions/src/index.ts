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

const ADULT_REJECTION_REASON = "Debes ser mayor de 18 años para verificar tu cuenta.";
const DUPLICATE_DNI_REJECTION_REASON = "Ya existe una cuenta registrada con este DNI.";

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

const db = getFirestore();
const isProductionRuntime =
  process.env.NODE_ENV === "production" ||
  process.env.APP_ENV === "production" ||
  process.env.EXPO_PUBLIC_APP_ENV === "production";
const autoApproveSumsubWebhook = !isProductionRuntime && process.env.AUTO_APPROVE_SUMSUB_WEBHOOK === "true";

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
    logger.error("sumsub request failed", { path, status: response.status, sumsubResponse: payload });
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

const requestSumsubBinary = async (path: string) => {
  const env = getEnv();
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = signSumsubRequest(env.secretKey, timestamp, "GET", path);
  logger.info("sumsub binary download attempt");
  const response = await fetch(`${env.baseUrl}${path}`, {
    method: "GET",
    headers: {
      "X-App-Token": env.appToken,
      "X-App-Access-Ts": timestamp,
      "X-App-Access-Sig": signature,
    },
  });

  if (!response.ok) {
    await response.text().catch(() => "");
    logger.warn("sumsub binary request failed", { status: response.status });
    return null;
  }

  const blob = await response.blob();
  logger.info("sumsub binary download succeeded", {
    status: response.status,
    contentType: response.headers.get("content-type") ?? null,
    bytes: blob.size,
  });

  return {
    blob,
    contentType: response.headers.get("content-type") ?? "image/jpeg",
  };
};

const getApplicantByExternalUserId = async (uid: string) =>
  requestSumsub<SumsubApplicantResponse>(
    "GET",
    `/resources/applicants/-;externalUserId=${encodeURIComponent(uid)}/one`,
  ).catch((error) => {
    logger.warn("sumsub applicant lookup unavailable", {
      uid,
      message: error instanceof Error ? error.message : String(error),
    });
    return null;
  });

const getApplicantById = (applicantId: string) =>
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

  logger.info("sumsub applicant resolution started", {
    uid,
    sumsubApplicantId: storedApplicantId ?? null,
    firestoreSumsubApplicantId: profile.sumsubApplicantId ?? null,
  });

  if (storedApplicantId) {
    try {
      const applicant = await getApplicantById(storedApplicantId);
      logger.info("sumsub stored applicant lookup response", {
        uid,
        sumsubApplicantId: storedApplicantId,
        sumsubResponse: applicant,
      });
      if (applicant?.id) return { applicant, recreated: false };
    } catch (error) {
      logger.warn("sumsub stored applicant lookup failed", {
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
    logger.info("sumsub externalUserId applicant lookup response", {
      uid,
      sumsubApplicantId: storedApplicantId ?? null,
      sumsubResponse: applicant,
    });
  } catch (error) {
    logger.warn("sumsub externalUserId applicant lookup failed", {
      uid,
      sumsubApplicantId: storedApplicantId ?? null,
      status: error instanceof SumsubApiError ? error.status : null,
      sumsubResponse: error instanceof SumsubApiError ? error.payload : null,
      message: error instanceof Error ? error.message : String(error),
    });
    if (!isSumsubNotFound(error)) throw error;
  }

  if (applicant?.id) return { applicant, recreated: false };

  const env = getEnv();
  const createdApplicant = await requestSumsub<SumsubApplicantResponse>(
    "POST",
    `/resources/applicants?levelName=${encodeURIComponent(env.levelName)}`,
    {
      externalUserId: uid,
      email: typeof profile.email === "string" ? profile.email : undefined,
      phone: typeof profile.phone === "string" ? profile.phone : undefined,
    },
  );
  logger.info("sumsub applicant recreated", {
    uid,
    previousSumsubApplicantId: storedApplicantId ?? null,
    sumsubApplicantId: createdApplicant?.id ?? null,
    sumsubResponse: createdApplicant,
  });
  if (!createdApplicant?.id) throw new HttpsError("internal", "Sumsub no devolvio un applicantId valido.");
  return { applicant: createdApplicant, recreated: true };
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

  logger.info("cloudinary config check", {
    uid,
    applicantId: input.applicantId ?? null,
    hasCloudName: Boolean(cloudName),
    hasUploadPreset: Boolean(uploadPreset),
    inspectionId: input.inspectionId ?? null,
    imageId: input.imageId ?? null,
    resourceType: input.resourceType ?? null,
  });

  if (!cloudName || !uploadPreset || (!input.inspectionId && !input.applicantId) || !input.imageId) {
    logger.warn("verified selfie upload skipped", {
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
  const payload = await response.json().catch(() => null) as { secure_url?: unknown } | null;

  if (!response.ok || typeof payload?.secure_url !== "string") {
    logger.warn("verified selfie cloudinary upload failed", {
      uid,
      applicantId: input.applicantId ?? null,
      status: response.status,
    });
    return null;
  }

  logger.info("verified selfie cloudinary upload succeeded", {
    uid,
    applicantId: input.applicantId ?? null,
    status: response.status,
  });

  return payload.secure_url;
};

const verifyWebhookDigest = (rawBody: Buffer, headers: Record<string, string | string[] | undefined>) => {
  const digest = headers["x-payload-digest"];
  const digestAlg = headers["x-payload-digest-alg"];

  if (!digest) {
    return false;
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

  if (!actual || Buffer.byteLength(expected) !== Buffer.byteLength(actual)) {
    return false;
  }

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

const normalizeBirthDate = (value: unknown) => {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  const dayFirstMatch = trimmed.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (dayFirstMatch) {
    return `${dayFirstMatch[3]}-${dayFirstMatch[2]}-${dayFirstMatch[1]}`;
  }

  return null;
};

const calculateAge = (birthDate: string, now = new Date()) => {
  const [year, month, day] = birthDate.split("-").map(Number);

  if (!year || !month || !day) {
    return null;
  }

  let age = now.getUTCFullYear() - year;
  const currentMonth = now.getUTCMonth() + 1;
  const currentDay = now.getUTCDate();

  if (currentMonth < month || (currentMonth === month && currentDay < day)) {
    age -= 1;
  }

  return age >= 0 && age < 130 ? age : null;
};

const getBirthDateFromPayload = (payload: SumsubWebhookPayload) => {
  const birthDateKeys = new Set(["birthDate", "dateOfBirth", "dob", "birthday"]);

  for (const record of collectRecords(payload)) {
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

type SecureSumsubStatus = {
  kycStatus: KycStatus;
  verificationStatus: "pending" | "approved" | "rejected";
  isIdentityVerified: boolean;
  canWork: boolean;
  isAdult: boolean;
  rejectionReason: string | null;
  approvalDecision: Record<string, unknown>;
};

const mapSecureSumsubStatus = (
  payload: SumsubWebhookPayload,
  ageCheck: { birthDate: string | null; age: number | null },
): SecureSumsubStatus => {
  const reviewAnswer = payload.reviewResult?.reviewAnswer;
  const isAdult = ageCheck.age !== null ? ageCheck.age >= 18 : false;

  if (ageCheck.age !== null && ageCheck.age < 18) {
    return {
      kycStatus: "rejected" as KycStatus,
      verificationStatus: "rejected" as const,
      isIdentityVerified: false,
      canWork: false,
      isAdult: false,
      rejectionReason: ADULT_REJECTION_REASON,
      approvalDecision: {
        approved: false,
        requiresManualReview: false,
        level3Ready: false,
        reasons: ["applicant-under-18"],
      },
    };
  }

  if (payload.reviewStatus === "completed" && reviewAnswer === "RED") {
    const legacy = mapSumsubStatus(payload);

    return {
      ...legacy,
      isAdult,
      approvalDecision: {
        approved: false,
        requiresManualReview: false,
        level3Ready: false,
        providerReviewStatus: payload.reviewStatus ?? null,
        providerReviewAnswer: reviewAnswer ?? null,
        reasons: ["provider-rejected"],
      },
    };
  }

  if (payload.reviewStatus === "completed" && reviewAnswer === "GREEN") {
    if (!isAdult) {
      return {
        kycStatus: "pending" as KycStatus,
        verificationStatus: "pending" as const,
        isIdentityVerified: false,
        canWork: false,
        isAdult: false,
        rejectionReason: null,
        approvalDecision: {
          approved: false,
          requiresManualReview: true,
          level3Ready: false,
          providerReviewStatus: payload.reviewStatus ?? null,
          providerReviewAnswer: reviewAnswer ?? null,
          reasons: ["adult-age-not-confirmed"],
        },
      };
    }

    return {
      kycStatus: "approved" as KycStatus,
      verificationStatus: "approved" as const,
      isIdentityVerified: true,
      canWork: true,
      isAdult: true,
      rejectionReason: null,
      approvalDecision: {
        approved: true,
        requiresManualReview: false,
        level3Ready: false,
        providerReviewStatus: payload.reviewStatus ?? null,
        providerReviewAnswer: reviewAnswer ?? null,
        reasons: ["provider-green-and-adult"],
      },
    };
  }

  const legacy = mapSumsubStatus(payload);

  return {
    ...legacy,
    isAdult,
    approvalDecision: {
      approved: false,
      requiresManualReview: false,
      level3Ready: false,
      providerReviewStatus: payload.reviewStatus ?? null,
      providerReviewAnswer: reviewAnswer ?? null,
      reasons: ["provider-review-not-final"],
    },
  };
};

const getApplicantImageMetadata = async (applicantId: string) =>
  requestSumsub<SumsubImageMetadataResponse>(
    "GET",
    `/resources/applicants/${encodeURIComponent(applicantId)}/metadata/resources`,
  )
    .then((metadata) => {
      logger.info("sumsub image metadata loaded", {
        applicantId,
        resourcesCount: Array.isArray(metadata?.items) ? metadata.items.length : 0,
      });
      return metadata;
    })
    .catch((error) => {
      logger.warn("sumsub image metadata unavailable", {
        applicantId,
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    });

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

const syncVerifiedSelfieFromSumsub = async (uid: string) => {
  const userRef = db.collection("users").doc(uid);
  const userSnapshot = await userRef.get();
  const user = userSnapshot.data() ?? {};

  if (
    user.role !== "worker" ||
    user.verificationStatus !== "approved" ||
    user.isIdentityVerified !== true ||
    user.isAdult !== true ||
    user.kycProvider !== "sumsub"
  ) {
    throw new HttpsError("failed-precondition", "La cuenta no tiene KYC Sumsub aprobado.");
  }

  const applicantIdFromProfile =
    typeof user.applicantId === "string" && user.applicantId.trim()
      ? user.applicantId.trim()
      : typeof user.kycSessionId === "string" && user.kycSessionId.trim()
        ? user.kycSessionId.trim()
        : "";
  const applicant = applicantIdFromProfile ? null : await getApplicantByExternalUserId(uid);
  const applicantId = applicantIdFromProfile || applicant?.id || "";

  if (!applicantId) {
    throw new HttpsError("not-found", "No encontramos applicantId de Sumsub para esta cuenta.");
  }

  const selfieMetadata = await getApplicantImageMetadata(applicantId);
  const approvedSelfieResource = getApprovedSelfieResource(selfieMetadata);
  const approvedSelfieImageId = getResourceImageId(approvedSelfieResource);

  if (!approvedSelfieImageId) {
    logger.warn("Sumsub no devolvio selfie descargable para este applicant.", {
      uid,
      applicantId,
      resourcesCount: Array.isArray(selfieMetadata?.items) ? selfieMetadata.items.length : 0,
    });
    const update = {
      verifiedSelfieResource: null,
      updatedAt: FieldValue.serverTimestamp(),
    };

    await userRef.set(update, { merge: true });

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
    logger.warn("Sumsub selfie found but download/upload failed.", {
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
    verifiedSelfieUrl,
    profilePhotoUrl: verifiedSelfieUrl,
    profilePhotoURL: verifiedSelfieUrl,
    photoURL: verifiedSelfieUrl,
    avatarSource: "kyc_selfie",
    verifiedSelfieResource,
    updatedAt: FieldValue.serverTimestamp(),
  };
  const batch = db.batch();

  batch.set(userRef, update, { merge: true });
  batch.set(db.collection("publicProfiles").doc(uid), update, { merge: true });
  await batch.commit();

  return {
    synced: true,
    applicantId,
    verifiedSelfieUrl,
    verifiedSelfieResource,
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
    autoApproveSumsubWebhook,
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
  const currentUserSnapshot = await db.collection("users").doc(uid).get();
  const currentUser = currentUserSnapshot.data() ?? {};
  const payloadBirthDate = getBirthDateFromPayload(payload);
  const profileBirthDate =
    typeof currentUser.birthDate === "string" ? normalizeBirthDate(currentUser.birthDate) : null;
  const birthDate = payloadBirthDate ?? profileBirthDate;
  const age = birthDate ? calculateAge(birthDate) : null;
  let mapped = mapSecureSumsubStatus(payload, { birthDate, age });
  const payloadInfo = await savePayloadSummary(uid, payload);
  const reviewedAt = FieldValue.serverTimestamp();
  const applicantId = payload.applicantId ?? payload.inspectionId ?? uid;
  const currentDniNormalized =
    typeof currentUser.dniNormalized === "string" && currentUser.dniNormalized.trim()
      ? currentUser.dniNormalized.trim()
      : typeof currentUser.dni === "string"
        ? currentUser.dni.replace(/\D/g, "")
        : "";
  let shouldWriteDniIndex = Boolean(currentDniNormalized);

  if (currentDniNormalized) {
    const dniIndexSnapshot = await db.collection("dniIndex").doc(currentDniNormalized).get();
    const indexedUserId = dniIndexSnapshot.exists ? dniIndexSnapshot.data()?.userId : null;
    const duplicateUsersSnapshot = await db
      .collection("users")
      .where("dniNormalized", "==", currentDniNormalized)
      .get();
    const hasDuplicateActiveUser = duplicateUsersSnapshot.docs.some((snapshot) => {
      const data = snapshot.data();

      return (
        snapshot.id !== uid &&
        data.accountStatus !== "deleted" &&
        data.accountStatus !== "deactivated"
      );
    });

    if ((indexedUserId && indexedUserId !== uid) || hasDuplicateActiveUser) {
      shouldWriteDniIndex = false;
      logger.warn("sumsub approval rejected because DNI is already associated to another account", {
        uid,
        dniNormalized: currentDniNormalized,
        indexedUserId: indexedUserId ?? null,
        duplicateUsers: duplicateUsersSnapshot.docs.map((snapshot) => snapshot.id).filter((id) => id !== uid),
      });
      mapped = {
        kycStatus: "rejected",
        verificationStatus: "rejected",
        isIdentityVerified: false,
        canWork: false,
        isAdult: false,
        rejectionReason: DUPLICATE_DNI_REJECTION_REASON,
        approvalDecision: {
          approved: false,
          requiresManualReview: false,
          level3Ready: false,
          reasons: ["duplicate-dni"],
        },
      };
    }
  }
  const verifiedAt = mapped.verificationStatus === "approved" ? FieldValue.serverTimestamp() : null;
  const selfieMetadata =
    mapped.verificationStatus === "approved" && applicantId ? await getApplicantImageMetadata(applicantId) : null;
  const approvedSelfieResource = getApprovedSelfieResource(selfieMetadata);
  const approvedSelfieImageId = getResourceImageId(approvedSelfieResource);
  if (mapped.verificationStatus === "approved") {
    logger.info("sumsub verified selfie lookup", {
      uid,
      applicantId,
      inspectionId: payload.inspectionId ?? approvedSelfieResource?.inspectionId ?? null,
      metadataItemsCount: Array.isArray(selfieMetadata?.items) ? selfieMetadata.items.length : 0,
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
      logger.warn("Sumsub no devolvio selfie descargable para este applicant.", {
        uid,
        applicantId,
        resourcesCount: Array.isArray(selfieMetadata?.items) ? selfieMetadata.items.length : 0,
      });
    }
  }
  const existingVerifiedSelfieUrl =
    typeof currentUser.verifiedSelfieUrl === "string" && currentUser.verifiedSelfieUrl.trim()
      ? currentUser.verifiedSelfieUrl.trim()
      : "";
  const downloadedVerifiedSelfieUrl = approvedSelfieResource
    ? await uploadVerifiedSelfieToCloudinary(uid, {
        applicantId,
        inspectionId: payload.inspectionId ?? (getResourceInspectionId(approvedSelfieResource) || null),
        imageId: approvedSelfieImageId || null,
        resourceType: approvedSelfieResource.idDocDef?.idDocType ?? approvedSelfieResource.source ?? null,
      })
    : null;
  if (mapped.verificationStatus === "approved") {
    logger.info("sumsub verified selfie sync result", {
      uid,
      applicantId,
      inspectionId: payload.inspectionId ?? approvedSelfieResource?.inspectionId ?? null,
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
  const update = {
    kycProvider: "sumsub",
    kycExternalUserId: uid,
    kycStatus: mapped.kycStatus,
    verificationStatus: mapped.verificationStatus,
    kycSessionId: applicantId,
    applicantId,
    isIdentityVerified: mapped.isIdentityVerified,
    canWork: mapped.canWork,
    isAdult: mapped.isAdult,
    age,
    birthDate: birthDate ?? (typeof currentUser.birthDate === "string" ? currentUser.birthDate : ""),
    reviewedAt,
    verifiedAt,
    verifiedSelfieUrl: nextProfilePhotoUrl || null,
    profilePhotoUrl: nextProfilePhotoUrl || (typeof currentUser.profilePhotoUrl === "string" ? currentUser.profilePhotoUrl : ""),
    profilePhotoURL: nextProfilePhotoUrl || (typeof currentUser.profilePhotoURL === "string" ? currentUser.profilePhotoURL : ""),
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
          inspectionId: payload.inspectionId ?? (getResourceInspectionId(approvedSelfieResource) || null),
          imageId: approvedSelfieImageId || null,
          previewId: approvedSelfieResource.previewId ?? null,
          source: approvedSelfieResource.source ?? null,
          idDocType: approvedSelfieResource.idDocDef?.idDocType ?? null,
        }
      : null,
    rejectionReason: mapped.rejectionReason,
    approvalDecision: mapped.approvalDecision,
    lastKycPayloadSummary: payloadInfo.summary,
    externalVerificationPayload: {
      provider: "sumsub",
      ref: payloadInfo.ref,
    },
    updatedAt: FieldValue.serverTimestamp(),
  };
  const batch = db.batch();

  logger.info("sumsub webhook writing KYC state", {
    uid,
    applicantId,
    reviewStatus: payload.reviewStatus ?? null,
    reviewAnswer: payload.reviewResult?.reviewAnswer ?? null,
    mapped: {
      verificationStatus: mapped.verificationStatus,
      kycStatus: mapped.kycStatus,
      isIdentityVerified: mapped.isIdentityVerified,
      canWork: mapped.canWork,
    },
    userPath: `users/${uid}`,
    workerVerificationPath: `worker_verifications/${uid}`,
  });

  batch.set(db.collection("users").doc(uid), update, { merge: true });
  if (currentDniNormalized && shouldWriteDniIndex) {
    batch.set(
      db.collection("dniIndex").doc(currentDniNormalized),
      {
        dni: typeof currentUser.dni === "string" ? currentUser.dni : currentDniNormalized,
        dniNormalized: currentDniNormalized,
        userId: uid,
        email: typeof currentUser.email === "string" ? currentUser.email.toLowerCase() : "",
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }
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
          verifiedSelfieResource: update.verifiedSelfieResource,
          updatedAt: FieldValue.serverTimestamp(),
        };
    batch.set(db.collection("publicProfiles").doc(uid), publicProfilePhotoPayload, { merge: true });
  }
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

  const finalUserSnapshot = await db.collection("users").doc(uid).get();
  const finalUser = finalUserSnapshot.data() ?? {};
  logger.info("sumsub webhook KYC state written", {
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
  const { applicant, recreated } = await ensureSumsubApplicant(uid, profile);
  const applicantId = applicant.id as string;
  await db.collection("users").doc(uid).set(
    {
      sumsubApplicantId: applicantId,
      applicantId,
      kycSessionId: applicantId,
      kycExternalUserId: uid,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true },
  );
  logger.info("sumsub callable requesting SDK token", {
    uid,
    sumsubApplicantId: applicantId,
    recreatedApplicant: recreated,
  });
  const response = await requestSumsub<SumsubAccessTokenResponse>("POST", "/resources/accessTokens/sdk", {
    userId: uid,
    levelName: env.levelName,
    ttlInSecs: 600,
    applicantIdentifiers: {
      email: typeof profile.email === "string" ? profile.email : undefined,
      phone: typeof profile.phone === "string" ? profile.phone : undefined,
    },
  });
  logger.info("sumsub callable SDK token response", {
    uid,
    sumsubApplicantId: applicantId,
    sumsubResponse: {
      ...response,
      token: response.token ? "[redacted]" : null,
    },
  });

  const alreadyApproved =
    profile.verificationStatus === "approved" &&
    profile.isIdentityVerified === true &&
    profile.isAdult === true &&
    profile.canWork === true;

  logger.info("sumsub callable access-token KYC state check", {
    uid,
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
    const pendingPayload = {
      kycProvider: "sumsub",
      kycExternalUserId: uid,
      kycSessionId: applicantId,
      applicantId,
      sumsubApplicantId: applicantId,
      kycStatus: "pending",
      verificationStatus: "pending",
      isIdentityVerified: false,
      canWork: false,
      isAdult: false,
      updatedAt: FieldValue.serverTimestamp(),
    };
    await db.collection("users").doc(uid).set(pendingPayload, { merge: true });
    const finalUserSnapshot = await db.collection("users").doc(uid).get();
    const finalUser = finalUserSnapshot.data() ?? {};
    logger.info("sumsub callable pending KYC state written", {
      uid,
      final: {
        verificationStatus: finalUser.verificationStatus ?? null,
        kycStatus: finalUser.kycStatus ?? null,
        isIdentityVerified: finalUser.isIdentityVerified ?? null,
        canWork: finalUser.canWork ?? null,
        verifiedAt: finalUser.verifiedAt ?? null,
      },
    });
  } else {
    await db.collection("users").doc(uid).set(
      {
        kycProvider: "sumsub",
        kycExternalUserId: uid,
        kycSessionId: applicantId,
        applicantId,
        sumsubApplicantId: applicantId,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    logger.info("sumsub callable preserved approved KYC state during access-token request", { uid });
  }

  return {
    accessToken: response.token,
    userId: uid,
    externalUserId: uid,
    applicantId,
    sumsubApplicantId: applicantId,
    recreatedApplicant: recreated,
  };
});

export const syncSumsubVerifiedSelfie = onCall({ region: "us-central1" }, async (request: any) => {
  const uid = request.auth?.uid;

  if (!uid) {
    throw new HttpsError("unauthenticated", "Debes iniciar sesion para sincronizar la selfie verificada.");
  }

  return syncVerifiedSelfieFromSumsub(uid);
});

export const sumsubWebhook = onRequest({ region: "us-central1" }, async (request: any, response: any) => {
  if (request.method !== "POST") {
    response.status(405).send("Method not allowed");
    return;
  }

  const rawBody = request.rawBody;

  if (!rawBody || !verifyWebhookDigest(rawBody, request.headers)) {
    response.status(401).send("Invalid webhook signature");
    return;
  }

  const payload = request.body as SumsubWebhookPayload;
  const uid = payload.externalUserId;

  if (!uid) {
    logger.error("sumsub webhook missing externalUserId");
    response.status(400).send("Missing externalUserId");
    return;
  }

  await updateKycDocuments(uid, payload);
  response.status(200).json({ ok: true });
});
