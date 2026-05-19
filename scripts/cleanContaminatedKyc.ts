import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { applicationDefault, cert, getApps, initializeApp, type ServiceAccount } from "firebase-admin/app";
import { FieldValue, getFirestore, type WriteBatch } from "firebase-admin/firestore";

const CONTAMINATED_EXTERNAL_USER_ID = "dev-local-user";
const CONFIRMATION_TOKEN = "RESET_KYC_CONTAMINADO";
const LOCAL_SERVICE_ACCOUNT_PATH = join(process.cwd(), "firebase-service-account.json");

type CliOptions = {
  apply: boolean;
  confirm: string | null;
};

type AffectedDocument = {
  id: string;
  path: string;
  reason: string[];
  summary: Record<string, unknown>;
};

type ServiceAccountWithProjectId = ServiceAccount & {
  project_id?: string;
};

const readServiceAccount = (): ServiceAccount | null => {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (serviceAccountJson) {
    return JSON.parse(serviceAccountJson) as ServiceAccount;
  }

  const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH ?? LOCAL_SERVICE_ACCOUNT_PATH;

  if (existsSync(serviceAccountPath)) {
    return JSON.parse(readFileSync(serviceAccountPath, "utf8")) as ServiceAccount;
  }

  return null;
};

const initializeAdmin = () => {
  if (getApps().length > 0) {
    return;
  }

  const serviceAccount = readServiceAccount() as ServiceAccountWithProjectId | null;
  const projectId =
    serviceAccount?.projectId ??
    serviceAccount?.project_id ??
    process.env.GOOGLE_CLOUD_PROJECT ??
    process.env.GCLOUD_PROJECT ??
    process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;

  initializeApp({
    credential: serviceAccount ? cert(serviceAccount) : applicationDefault(),
    projectId,
  });
};

const parseArgs = (): CliOptions => {
  const args = process.argv.slice(2);
  const confirmIndex = args.indexOf("--confirm");

  return {
    apply: args.includes("--apply"),
    confirm: confirmIndex >= 0 ? args[confirmIndex + 1] ?? null : null,
  };
};

const assertSafeEnvironment = (projectId?: string) => {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Bloqueado: NODE_ENV=production.");
  }

  const productionProjectId = process.env.QCHANGA_PRODUCTION_PROJECT_ID;

  if (productionProjectId && projectId && productionProjectId === projectId) {
    throw new Error(`Bloqueado: el projectId coincide con QCHANGA_PRODUCTION_PROJECT_ID (${projectId}).`);
  }
};

const getString = (value: unknown) => (typeof value === "string" ? value : null);

const getUserContaminationReasons = (userId: string, data: FirebaseFirestore.DocumentData) => {
  const reasons: string[] = [];
  const kycExternalUserId = getString(data.kycExternalUserId);
  const kycSessionId = getString(data.kycSessionId);
  const verificationStatus = getString(data.verificationStatus);

  if (kycExternalUserId === CONTAMINATED_EXTERNAL_USER_ID) {
    reasons.push('kycExternalUserId == "dev-local-user"');
  }

  if (kycSessionId === CONTAMINATED_EXTERNAL_USER_ID) {
    reasons.push('kycSessionId == "dev-local-user"');
  }

  if (verificationStatus === "approved" && kycExternalUserId !== userId) {
    reasons.push("verificationStatus == approved pero kycExternalUserId no coincide con el uid del documento");
  }

  return reasons;
};

const getVerificationContaminationReasons = (data: FirebaseFirestore.DocumentData) => {
  const reasons: string[] = [];
  const kycExternalUserId = getString(data.kycExternalUserId);
  const kycSessionId = getString(data.kycSessionId);
  const externalUserId = getString(data.externalUserId);

  if (kycExternalUserId === CONTAMINATED_EXTERNAL_USER_ID) {
    reasons.push('kycExternalUserId == "dev-local-user"');
  }

  if (kycSessionId === CONTAMINATED_EXTERNAL_USER_ID) {
    reasons.push('kycSessionId == "dev-local-user"');
  }

  if (externalUserId === CONTAMINATED_EXTERNAL_USER_ID) {
    reasons.push('externalUserId == "dev-local-user"');
  }

  return reasons;
};

const buildUserSummary = (data: FirebaseFirestore.DocumentData) => ({
  email: data.email ?? null,
  fullName: data.fullName ?? null,
  verificationStatus: data.verificationStatus ?? null,
  kycStatus: data.kycStatus ?? null,
  kycProvider: data.kycProvider ?? null,
  kycExternalUserId: data.kycExternalUserId ?? null,
  kycSessionId: data.kycSessionId ?? null,
  isIdentityVerified: data.isIdentityVerified ?? null,
  canWork: data.canWork ?? null,
});

const buildVerificationSummary = (data: FirebaseFirestore.DocumentData) => ({
  uid: data.uid ?? null,
  userId: data.userId ?? null,
  email: data.email ?? null,
  status: data.status ?? null,
  verificationStatus: data.verificationStatus ?? null,
  kycStatus: data.kycStatus ?? null,
  kycProvider: data.kycProvider ?? null,
  kycExternalUserId: data.kycExternalUserId ?? null,
  kycSessionId: data.kycSessionId ?? null,
  externalUserId: data.externalUserId ?? null,
});

const collectAffectedUsers = async () => {
  const snapshot = await getFirestore().collection("users").get();
  const affected: AffectedDocument[] = [];

  for (const documentSnapshot of snapshot.docs) {
    const data = documentSnapshot.data();
    const reason = getUserContaminationReasons(documentSnapshot.id, data);

    if (reason.length === 0) {
      continue;
    }

    affected.push({
      id: documentSnapshot.id,
      path: documentSnapshot.ref.path,
      reason,
      summary: buildUserSummary(data),
    });
  }

  return affected;
};

const collectAffectedWorkerVerifications = async () => {
  const snapshot = await getFirestore().collection("worker_verifications").get();
  const affected: AffectedDocument[] = [];

  for (const documentSnapshot of snapshot.docs) {
    const data = documentSnapshot.data();
    const reason = getVerificationContaminationReasons(data);

    if (reason.length === 0) {
      continue;
    }

    affected.push({
      id: documentSnapshot.id,
      path: documentSnapshot.ref.path,
      reason,
      summary: buildVerificationSummary(data),
    });
  }

  return affected;
};

const printAffected = (title: string, documents: AffectedDocument[]) => {
  console.log(`${title}: ${documents.length}`);

  documents.forEach((document) => {
    console.log(`- ${document.path}`);
    console.log(`  Motivos: ${document.reason.join("; ")}`);
    console.log(`  Estado: ${JSON.stringify(document.summary)}`);
  });
};

const commitBatch = async (batch: WriteBatch | null, writes: number) => {
  if (!batch || writes === 0) {
    return;
  }

  await batch.commit();
};

const applyCleanup = async (users: AffectedDocument[], workerVerifications: AffectedDocument[]) => {
  const db = getFirestore();
  let batch: WriteBatch | null = db.batch();
  let writes = 0;

  for (const user of users) {
    batch.update(db.doc(user.path), {
      verificationStatus: "pending",
      kycStatus: "pending",
      isIdentityVerified: false,
      canWork: false,
      verifiedAt: null,
      kycExternalUserId: null,
      kycSessionId: null,
      kycProvider: null,
      updatedAt: FieldValue.serverTimestamp(),
    });
    writes += 1;

    if (writes >= 450) {
      await commitBatch(batch, writes);
      batch = db.batch();
      writes = 0;
    }
  }

  for (const verification of workerVerifications) {
    batch.update(db.doc(verification.path), {
      status: "rejected",
      verificationStatus: "rejected",
      kycStatus: "rejected",
      rejectionReason: "Registro KYC invalidado por contaminación previa de dev-local-user.",
      kycExternalUserId: null,
      kycSessionId: null,
      externalUserId: null,
      reviewedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    writes += 1;

    if (writes >= 450) {
      await commitBatch(batch, writes);
      batch = db.batch();
      writes = 0;
    }
  }

  await commitBatch(batch, writes);
};

const main = async () => {
  const options = parseArgs();

  initializeAdmin();

  const app = getApps()[0];
  const projectId = app.options.projectId ?? "desconocido";
  assertSafeEnvironment(projectId);

  console.log("QCHANGA - limpieza de KYC contaminado por dev-local-user");
  console.log(`Proyecto Firebase: ${projectId}`);
  console.log(`Modo: ${options.apply ? "APLICAR CAMBIOS" : "DRY-RUN"}`);
  console.log("");

  const [affectedUsers, affectedWorkerVerifications] = await Promise.all([
    collectAffectedUsers(),
    collectAffectedWorkerVerifications(),
  ]);

  printAffected("Usuarios afectados", affectedUsers);
  console.log("");
  printAffected("worker_verifications afectadas", affectedWorkerVerifications);
  console.log("");

  if (!options.apply) {
    console.log("Dry-run finalizado. No se modifico Firestore.");
    console.log(`Para aplicar cambios ejecuta con: --apply --confirm ${CONFIRMATION_TOKEN}`);
    return;
  }

  if (options.confirm !== CONFIRMATION_TOKEN) {
    throw new Error(`Confirmacion requerida. Ejecuta con: --apply --confirm ${CONFIRMATION_TOKEN}`);
  }

  await applyCleanup(affectedUsers, affectedWorkerVerifications);

  console.log("Limpieza aplicada.");
  console.log(`Usuarios reseteados: ${affectedUsers.length}`);
  console.log(`worker_verifications marcadas como rejected: ${affectedWorkerVerifications.length}`);
};

main().catch((error) => {
  console.error("La limpieza de KYC contaminado fallo antes de completarse.");
  console.error(error);
  process.exitCode = 1;
});
