import { existsSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { applicationDefault, cert, getApps, initializeApp, type ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const CONFIRMATION_TOKEN = "LIMPIAR_QCHANGA";
const COLLECTIONS_TO_DELETE = [
  "users",
  "jobs",
  "applications",
  "chats",
  "notifications",
  "ratings",
  "reports",
  "dniIndex",
] as const;

const readServiceAccount = (): ServiceAccount | null => {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (serviceAccountJson) {
    return JSON.parse(serviceAccountJson) as ServiceAccount;
  }

  const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;

  if (serviceAccountPath) {
    if (!existsSync(serviceAccountPath)) {
      throw new Error(`No existe FIREBASE_SERVICE_ACCOUNT_PATH: ${serviceAccountPath}`);
    }

    return JSON.parse(readFileSync(serviceAccountPath, "utf8")) as ServiceAccount;
  }

  return null;
};

const initializeAdmin = () => {
  if (getApps().length > 0) {
    return;
  }

  const serviceAccount = readServiceAccount();
  const projectId =
    serviceAccount?.projectId ??
    process.env.GOOGLE_CLOUD_PROJECT ??
    process.env.GCLOUD_PROJECT ??
    process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID;

  initializeApp({
    credential: serviceAccount ? cert(serviceAccount) : applicationDefault(),
    projectId,
  });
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

const getCollectionCount = async (collectionName: string) => {
  const snapshot = await getFirestore().collection(collectionName).count().get();
  return snapshot.data().count;
};

const getAuthUserCount = async () => {
  let count = 0;
  let pageToken: string | undefined;

  do {
    const page = await getAuth().listUsers(1000, pageToken);
    count += page.users.length;
    pageToken = page.pageToken;
  } while (pageToken);

  return count;
};

const deleteCollection = async (collectionName: string) => {
  const db = getFirestore();
  const collectionRef = db.collection(collectionName);

  await db.recursiveDelete(collectionRef);
};

const deleteAuthUsers = async () => {
  let deleted = 0;
  let pageToken: string | undefined;

  do {
    const page = await getAuth().listUsers(1000, pageToken);
    const uids = page.users.map((user) => user.uid);

    if (uids.length > 0) {
      const result = await getAuth().deleteUsers(uids);
      deleted += result.successCount;

      if (result.failureCount > 0) {
        console.warn(`[auth] ${result.failureCount} usuario(s) no se pudieron borrar.`);
        result.errors.forEach((error) => {
          console.warn(`[auth] uid=${uids[error.index]} error=${error.error.message}`);
        });
      }
    }

    pageToken = page.pageToken;
  } while (pageToken);

  return deleted;
};

const main = async () => {
  initializeAdmin();

  const app = getApps()[0];
  const projectId = app.options.projectId ?? "desconocido";
  assertSafeEnvironment(projectId);

  console.log("QCHANGA - limpieza segura de datos de prueba");
  console.log(`Proyecto Firebase: ${projectId}`);
  console.log("Este script borra datos de Firestore y usuarios de Firebase Authentication.");
  console.log("No modifica rules, indexes ni configuracion.");
  console.log("");

  const collectionCounts = await Promise.all(
    COLLECTIONS_TO_DELETE.map(async (collectionName) => ({
      collectionName,
      count: await getCollectionCount(collectionName),
    })),
  );
  const authUserCount = await getAuthUserCount();

  console.log("Resumen previo:");
  collectionCounts.forEach(({ collectionName, count }) => {
    console.log(`- ${collectionName}: ${count} documento(s)`);
  });
  console.log(`- Firebase Authentication: ${authUserCount} usuario(s)`);
  console.log("");
  console.log(`Para continuar escribi exactamente: ${CONFIRMATION_TOKEN}`);

  const readline = createInterface({ input, output });
  const confirmation = await readline.question("> ");
  readline.close();

  if (confirmation !== CONFIRMATION_TOKEN) {
    console.log("Confirmacion invalida. No se borro nada.");
    return;
  }

  console.log("Confirmacion recibida. Iniciando borrado...");

  for (const collectionName of COLLECTIONS_TO_DELETE) {
    console.log(`[firestore] Borrando ${collectionName}...`);
    await deleteCollection(collectionName);
    console.log(`[firestore] ${collectionName} borrada.`);
  }

  console.log("[auth] Borrando usuarios...");
  const deletedAuthUsers = await deleteAuthUsers();
  console.log(`[auth] ${deletedAuthUsers} usuario(s) borrado(s).`);
  console.log("Limpieza finalizada.");
};

main().catch((error) => {
  console.error("La limpieza fallo antes de completarse.");
  console.error(error);
  process.exitCode = 1;
});
