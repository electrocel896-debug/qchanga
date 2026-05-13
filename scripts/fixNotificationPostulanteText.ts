import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { applicationDefault, cert, getApps, initializeApp, type ServiceAccount } from "firebase-admin/app";
import { getFirestore, type WriteBatch } from "firebase-admin/firestore";

const TEXT_FIELDS = ["title", "message", "body", "text", "description"] as const;
const LOCAL_SERVICE_ACCOUNT_PATH = join(process.cwd(), "firebase-service-account.json");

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

const replaceNotificationText = (value: string) =>
  value
    .replaceAll("El changarín abandonó la changa antes de iniciar.", "El postulante abandonó la changa antes de iniciar.")
    .replaceAll("El changarin abandonó la changa antes de iniciar.", "El postulante abandonó la changa antes de iniciar.")
    .replaceAll("El changarÃ­n abandonÃ³ la changa antes de iniciar.", "El postulante abandonó la changa antes de iniciar.")
    .replaceAll("El changarín abandonó la changa", "El postulante abandonó la changa")
    .replaceAll("El changarin abandonó la changa", "El postulante abandonó la changa")
    .replaceAll("El changarÃ­n abandonÃ³ la changa", "El postulante abandonó la changa")
    .replaceAll("El solicitante abandonó la changa antes de iniciar.", "El postulante abandonó la changa antes de iniciar.")
    .replaceAll("El solicitante abandonó la changa", "El postulante abandonó la changa")
    .replaceAll("Un changarín retiró su postulación.", "Un postulante retiró su postulación.")
    .replaceAll("Un changarin retiró su postulación.", "Un postulante retiró su postulación.")
    .replaceAll("Un changarÃ­n retirÃ³ su postulaciÃ³n.", "Un postulante retiró su postulación.")
    .replaceAll("La changa fue detenida por el changarín", "La changa fue detenida por el postulante")
    .replaceAll("La changa fue detenida por el changarin", "La changa fue detenida por el postulante")
    .replaceAll("La changa fue detenida por el changarÃ­n", "La changa fue detenida por el postulante")
    .replaceAll("El changarín detuvo la changa", "El postulante detuvo la changa")
    .replaceAll("El changarin detuvo la changa", "El postulante detuvo la changa")
    .replaceAll("El changarÃ­n detuvo la changa", "El postulante detuvo la changa");

const commitBatch = async (batch: WriteBatch | null, count: number) => {
  if (!batch || count === 0) {
    return;
  }

  await batch.commit();
};

const main = async () => {
  initializeAdmin();

  const app = getApps()[0];
  const db = getFirestore();
  const projectId = app.options.projectId ?? "desconocido";
  const snapshot = await db.collection("notifications").get();

  let scanned = 0;
  let updated = 0;
  let writesInBatch = 0;
  let batch: WriteBatch | null = db.batch();

  console.log(`QCHANGA - correccion de textos de notificaciones`);
  console.log(`Proyecto Firebase: ${projectId}`);
  console.log(`Notificaciones encontradas: ${snapshot.size}`);

  for (const documentSnapshot of snapshot.docs) {
    scanned += 1;
    const data = documentSnapshot.data();
    const patch: Partial<Record<(typeof TEXT_FIELDS)[number], string>> = {};

    for (const field of TEXT_FIELDS) {
      const value = data[field];

      if (typeof value !== "string") {
        continue;
      }

      const nextValue = replaceNotificationText(value);

      if (nextValue !== value) {
        patch[field] = nextValue;
      }
    }

    if (Object.keys(patch).length === 0) {
      continue;
    }

    batch?.update(documentSnapshot.ref, patch);
    updated += 1;
    writesInBatch += 1;

    if (writesInBatch >= 450) {
      await commitBatch(batch, writesInBatch);
      batch = db.batch();
      writesInBatch = 0;
    }
  }

  await commitBatch(batch, writesInBatch);

  console.log(`Notificaciones revisadas: ${scanned}`);
  console.log(`Notificaciones actualizadas: ${updated}`);
};

main().catch((error) => {
  console.error("No se pudieron corregir las notificaciones existentes.");
  console.error(error);
  process.exitCode = 1;
});
