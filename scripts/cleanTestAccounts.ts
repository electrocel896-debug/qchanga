import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { applicationDefault, cert, getApps, initializeApp, type ServiceAccount } from "firebase-admin/app";
import { getAuth, type UserRecord } from "firebase-admin/auth";
import { getFirestore, type DocumentReference, type Query } from "firebase-admin/firestore";

const CONFIRMATION_TOKEN = "DELETE_TEST_ACCOUNTS";
const LOCAL_SERVICE_ACCOUNT_PATH = join(process.cwd(), "firebase-service-account.json");
const KYC_FIELDS = [
  "kycExternalUserId",
  "kycSessionId",
  "verifiedSelfieUrl",
  "profilePhotoUrl",
  "profilePhotoURL",
  "photoURL",
  "avatarSource",
] as const;

type CliOptions = {
  apply: boolean;
  confirm: string | null;
  emails: string[];
  uids: string[];
  skipAuth: boolean;
};

type TargetUser = {
  uid: string;
  email: string | null;
  authEmail: string | null;
  fullName: string | null;
  dniNormalized: string | null;
  foundInAuth: boolean;
  foundInFirestore: boolean;
};

type DeleteCandidate = {
  path: string;
  collection: string;
  ref: DocumentReference;
  reason: string;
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
  const emails: string[] = [];
  const uids: string[] = [];
  let confirm: string | null = null;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--email") {
      const value = args[index + 1]?.trim();
      if (!value) {
        throw new Error("Falta valor para --email.");
      }
      emails.push(value.toLowerCase());
      index += 1;
      continue;
    }

    if (arg === "--uid") {
      const value = args[index + 1]?.trim();
      if (!value) {
        throw new Error("Falta valor para --uid.");
      }
      uids.push(value);
      index += 1;
      continue;
    }

    if (arg === "--confirm") {
      confirm = args[index + 1] ?? null;
      index += 1;
    }
  }

  return {
    apply: args.includes("--apply"),
    confirm,
    emails: Array.from(new Set(emails)),
    uids: Array.from(new Set(uids)),
    skipAuth: args.includes("--skip-auth"),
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

const requireTargetFilters = (options: CliOptions) => {
  if (options.emails.length === 0 && options.uids.length === 0) {
    throw new Error("Filtro requerido. Usa --email correo@dominio.com o --uid firebaseUid.");
  }
};

const normalizeString = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const summarizeData = (data: FirebaseFirestore.DocumentData) => {
  const summary: Record<string, unknown> = {};
  const fields = [
    "id",
    "uid",
    "userId",
    "email",
    "fullName",
    "dni",
    "dniNormalized",
    "status",
    "verificationStatus",
    "kycStatus",
    "jobId",
    "clientId",
    "workerId",
    "selectedWorkerId",
    "fromUserId",
    "toUserId",
    "reviewerId",
    "revieweeId",
    "senderId",
    "recipientId",
    ...KYC_FIELDS,
  ];

  fields.forEach((field) => {
    if (data[field] !== undefined) {
      summary[field] = data[field];
    }
  });

  return summary;
};

const getUserRecordByEmail = async (email: string) => {
  try {
    return await getAuth().getUserByEmail(email);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "auth/user-not-found") {
      return null;
    }
    throw error;
  }
};

const getUserRecordByUid = async (uid: string) => {
  try {
    return await getAuth().getUser(uid);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "auth/user-not-found") {
      return null;
    }
    throw error;
  }
};

const collectUserDoc = async (uid: string) => {
  const snapshot = await getFirestore().collection("users").doc(uid).get();
  return snapshot.exists ? snapshot : null;
};

const resolveTargetUsers = async (options: CliOptions) => {
  const db = getFirestore();
  const byUid = new Map<string, TargetUser>();

  const addTarget = async (uid: string, authUser: UserRecord | null) => {
    const userDoc = await collectUserDoc(uid);
    const data = userDoc?.data() ?? {};
    const email = normalizeString(data.email).toLowerCase() || authUser?.email?.toLowerCase() || null;

    byUid.set(uid, {
      uid,
      email,
      authEmail: authUser?.email?.toLowerCase() ?? null,
      fullName: normalizeString(data.fullName) || null,
      dniNormalized: normalizeString(data.dniNormalized) || normalizeString(data.dni).replace(/\D/g, "") || null,
      foundInAuth: Boolean(authUser),
      foundInFirestore: Boolean(userDoc),
    });
  };

  for (const uid of options.uids) {
    await addTarget(uid, await getUserRecordByUid(uid));
  }

  for (const email of options.emails) {
    const authUser = await getUserRecordByEmail(email);
    if (authUser) {
      await addTarget(authUser.uid, authUser);
    }

    const userSnapshot = await db.collection("users").where("email", "==", email).get();
    for (const userDoc of userSnapshot.docs) {
      await addTarget(userDoc.id, byUid.get(userDoc.id)?.foundInAuth ? await getUserRecordByUid(userDoc.id) : authUser);
    }
  }

  return Array.from(byUid.values()).sort((left, right) => left.uid.localeCompare(right.uid));
};

const addExistingDoc = async (
  candidates: Map<string, DeleteCandidate>,
  ref: DocumentReference,
  collection: string,
  reason: string,
) => {
  const snapshot = await ref.get();

  if (!snapshot.exists) {
    return;
  }

  candidates.set(ref.path, {
    path: ref.path,
    collection,
    ref,
    reason,
    summary: summarizeData(snapshot.data() ?? {}),
  });
};

const addQueryDocs = async (
  candidates: Map<string, DeleteCandidate>,
  queryRef: Query,
  collection: string,
  reason: string,
) => {
  const snapshot = await queryRef.get();

  snapshot.docs.forEach((documentSnapshot) => {
    candidates.set(documentSnapshot.ref.path, {
      path: documentSnapshot.ref.path,
      collection,
      ref: documentSnapshot.ref,
      reason,
      summary: summarizeData(documentSnapshot.data()),
    });
  });
};

const collectDeleteCandidates = async (targets: TargetUser[]) => {
  const db = getFirestore();
  const candidates = new Map<string, DeleteCandidate>();
  const ownedJobIds = new Set<string>();
  const relatedJobIds = new Set<string>();

  for (const target of targets) {
    await addExistingDoc(candidates, db.collection("users").doc(target.uid), "users", "perfil privado del usuario");
    await addExistingDoc(
      candidates,
      db.collection("publicProfiles").doc(target.uid),
      "publicProfiles",
      "perfil publico del usuario",
    );

    await addExistingDoc(
      candidates,
      db.collection("worker_verifications").doc(target.uid),
      "worker_verifications",
      "verificacion KYC con id igual al uid",
    );

    await addQueryDocs(
      candidates,
      db.collection("worker_verifications").where("userId", "==", target.uid),
      "worker_verifications",
      "verificacion KYC por userId",
    );
    await addQueryDocs(
      candidates,
      db.collection("worker_verifications").where("uid", "==", target.uid),
      "worker_verifications",
      "verificacion KYC por uid",
    );
    await addQueryDocs(
      candidates,
      db.collection("worker_verifications").where("kycExternalUserId", "==", target.uid),
      "worker_verifications",
      "verificacion KYC por kycExternalUserId",
    );
    await addQueryDocs(
      candidates,
      db.collection("worker_verifications").where("externalUserId", "==", target.uid),
      "worker_verifications",
      "verificacion KYC por externalUserId",
    );

    await addQueryDocs(
      candidates,
      db.collection("applications").where("workerId", "==", target.uid),
      "applications",
      "postulacion hecha por el usuario",
    );

    const ownedJobsSnapshot = await db.collection("jobs").where("clientId", "==", target.uid).get();
    ownedJobsSnapshot.docs.forEach((documentSnapshot) => {
      ownedJobIds.add(documentSnapshot.id);
      candidates.set(documentSnapshot.ref.path, {
        path: documentSnapshot.ref.path,
        collection: "jobs",
        ref: documentSnapshot.ref,
        reason: "changa creada por el usuario de prueba",
        summary: summarizeData(documentSnapshot.data()),
      });
    });

    await addQueryDocs(
      candidates,
      db.collection("chats").where("clientId", "==", target.uid),
      "chats",
      "chat donde el usuario es cliente",
    );
    await addQueryDocs(
      candidates,
      db.collection("chats").where("workerId", "==", target.uid),
      "chats",
      "chat donde el usuario es trabajador",
    );
    await addQueryDocs(
      candidates,
      db.collection("chats").where("participantIds", "array-contains", target.uid),
      "chats",
      "chat donde el usuario participa",
    );

    await addQueryDocs(
      candidates,
      db.collection("notifications").where("userId", "==", target.uid),
      "notifications",
      "notificacion del usuario",
    );
    await addQueryDocs(
      candidates,
      db.collection("notifications").where("senderId", "==", target.uid),
      "notifications",
      "notificacion enviada por el usuario",
    );
    await addQueryDocs(
      candidates,
      db.collection("notifications").where("recipientId", "==", target.uid),
      "notifications",
      "notificacion recibida por el usuario",
    );

    for (const field of ["fromUserId", "toUserId", "reviewerId", "revieweeId"] as const) {
      await addQueryDocs(
        candidates,
        db.collection("ratings").where(field, "==", target.uid),
        "ratings",
        `review relacionada por ${field}`,
      );
    }

    if (target.dniNormalized) {
      await addExistingDoc(
        candidates,
        db.collection("dniIndex").doc(target.dniNormalized),
        "dniIndex",
        "indice DNI del usuario",
      );

      for (const field of ["fromDniNormalized", "toDniNormalized", "identityKey"] as const) {
        await addQueryDocs(
          candidates,
          db.collection("ratings").where(field, "==", target.dniNormalized),
          "ratings",
          `review relacionada por ${field}`,
        );
      }
    }

    await addQueryDocs(
      candidates,
      db.collection("dniIndex").where("userId", "==", target.uid),
      "dniIndex",
      "indice DNI por userId",
    );

    if (target.email) {
      await addQueryDocs(
        candidates,
        db.collection("dniIndex").where("email", "==", target.email),
        "dniIndex",
        "indice DNI por email",
      );
    }
  }

  Array.from(candidates.values())
    .filter((candidate) => candidate.collection === "applications" && typeof candidate.summary.jobId === "string")
    .forEach((candidate) => relatedJobIds.add(String(candidate.summary.jobId)));

  for (const jobId of ownedJobIds) {
    await addExistingDoc(candidates, db.collection("chats").doc(jobId), "chats", "chat de changa creada por el usuario");
    await addQueryDocs(
      candidates,
      db.collection("applications").where("jobId", "==", jobId),
      "applications",
      "postulacion sobre changa creada por el usuario",
    );
    await addQueryDocs(
      candidates,
      db.collection("notifications").where("jobId", "==", jobId),
      "notifications",
      "notificacion de changa creada por el usuario",
    );
    await addQueryDocs(
      candidates,
      db.collection("notifications").where("relatedJobId", "==", jobId),
      "notifications",
      "notificacion relacionada a changa creada por el usuario",
    );
    await addQueryDocs(
      candidates,
      db.collection("ratings").where("jobId", "==", jobId),
      "ratings",
      "review de changa creada por el usuario",
    );
  }

  for (const jobId of relatedJobIds) {
    await addExistingDoc(candidates, db.collection("chats").doc(jobId), "chats", "chat asociado a postulacion del usuario");
  }

  return Array.from(candidates.values()).sort((left, right) => left.path.localeCompare(right.path));
};

const printTargets = (targets: TargetUser[]) => {
  console.log(`Usuarios objetivo: ${targets.length}`);
  targets.forEach((target) => {
    console.log(
      `- uid=${target.uid} email=${target.email ?? "(sin email)"} authEmail=${target.authEmail ?? "(sin auth)"} fullName=${target.fullName ?? "(sin nombre)"} dni=${target.dniNormalized ?? "(sin dni)"}`,
    );
  });
};

const printCandidates = (candidates: DeleteCandidate[]) => {
  const counts = candidates.reduce<Record<string, number>>((accumulator, candidate) => {
    accumulator[candidate.collection] = (accumulator[candidate.collection] ?? 0) + 1;
    return accumulator;
  }, {});

  console.log("");
  console.log("Documentos Firestore a borrar:");
  Object.entries(counts)
    .sort(([left], [right]) => left.localeCompare(right))
    .forEach(([collection, count]) => {
      console.log(`- ${collection}: ${count}`);
    });

  candidates.forEach((candidate) => {
    console.log(`- ${candidate.path}`);
    console.log(`  Motivo: ${candidate.reason}`);
    console.log(`  Estado: ${JSON.stringify(candidate.summary)}`);
  });
};

const deleteFirestoreCandidates = async (candidates: DeleteCandidate[]) => {
  const db = getFirestore();

  for (const candidate of candidates) {
    await db.recursiveDelete(candidate.ref);
  }
};

const deleteAuthUsers = async (targets: TargetUser[]) => {
  const uids = targets.filter((target) => target.foundInAuth).map((target) => target.uid);

  if (uids.length === 0) {
    return { successCount: 0, failureCount: 0 };
  }

  const result = await getAuth().deleteUsers(uids);

  if (result.failureCount > 0) {
    result.errors.forEach((error) => {
      console.warn(`[auth] uid=${uids[error.index]} error=${error.error.message}`);
    });
  }

  return {
    successCount: result.successCount,
    failureCount: result.failureCount,
  };
};

const main = async () => {
  const options = parseArgs();
  requireTargetFilters(options);
  initializeAdmin();

  const app = getApps()[0];
  const projectId = app.options.projectId ?? "desconocido";
  assertSafeEnvironment(projectId);

  console.log("QCHANGA - limpieza segura de cuentas de prueba");
  console.log(`Proyecto Firebase: ${projectId}`);
  console.log(`Modo: ${options.apply ? "APLICAR CAMBIOS" : "DRY-RUN"}`);
  console.log(`Filtros email: ${options.emails.length ? options.emails.join(", ") : "(ninguno)"}`);
  console.log(`Filtros uid: ${options.uids.length ? options.uids.join(", ") : "(ninguno)"}`);
  console.log("");

  const targets = await resolveTargetUsers(options);

  if (targets.length === 0) {
    console.log("No se encontraron usuarios para los filtros indicados. No se modifico nada.");
    return;
  }

  const candidates = await collectDeleteCandidates(targets);

  printTargets(targets);
  printCandidates(candidates);
  console.log("");
  console.log(
    options.skipAuth
      ? "Firebase Auth: se omitira por --skip-auth."
      : `Firebase Auth: ${targets.filter((target) => target.foundInAuth).length} usuario(s) a borrar si se aplica.`,
  );

  if (!options.apply) {
    console.log("");
    console.log("Dry-run finalizado. No se modifico Firestore ni Firebase Auth.");
    console.log(`Para aplicar cambios ejecuta con: --apply --confirm ${CONFIRMATION_TOKEN}`);
    return;
  }

  if (options.confirm !== CONFIRMATION_TOKEN) {
    throw new Error(`Confirmacion requerida. Ejecuta con: --apply --confirm ${CONFIRMATION_TOKEN}`);
  }

  await deleteFirestoreCandidates(candidates);
  const authResult = options.skipAuth ? { successCount: 0, failureCount: 0 } : await deleteAuthUsers(targets);

  console.log("");
  console.log("Limpieza aplicada.");
  console.log(`Documentos Firestore borrados: ${candidates.length}`);
  console.log(`Usuarios Firebase Auth borrados: ${authResult.successCount}`);
  console.log(`Errores Firebase Auth: ${authResult.failureCount}`);
};

main().catch((error) => {
  console.error("La limpieza de cuentas de prueba fallo antes de completarse.");
  console.error(error);
  process.exitCode = 1;
});
