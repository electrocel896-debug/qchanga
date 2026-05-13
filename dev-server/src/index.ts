import crypto from "crypto";
import path from "path";
import cors from "cors";
import dotenv from "dotenv";
import express from "express";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

dotenv.config({ path: path.resolve(process.cwd(), "dev-server/.env") });
dotenv.config({ path: path.resolve(process.cwd(), "functions/.env") });
dotenv.config();

const port = Number(process.env.SUMSUB_DEV_SERVER_PORT ?? 5055);
const skipFirebaseAdminAuth = process.env.DEV_SKIP_FIREBASE_ADMIN_AUTH === "true";

if (!skipFirebaseAdminAuth && !getApps().length) {
  initializeApp({
    credential: applicationDefault(),
    projectId: "qchanga-fbc0b",
  });
  console.log("[sumsub-dev] Firebase Admin initialized");
}

if (skipFirebaseAdminAuth) {
  console.log("[sumsub-dev] Firebase Admin auth skipped for local development");
}

const db = skipFirebaseAdminAuth ? null : getFirestore();

const getSafeSumsubConfigCheck = () => ({
  hasAppToken: Boolean(process.env.SUMSUB_APP_TOKEN),
  hasSecretKey: Boolean(process.env.SUMSUB_SECRET_KEY),
  levelName: process.env.SUMSUB_LEVEL_NAME ?? "QCHANGA-DNI-SELFIE",
  baseUrl: (process.env.SUMSUB_BASE_URL ?? "https://api.sumsub.com").replace(/\/$/, ""),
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
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    console.error("[sumsub-dev] access token request failed", {
      method: "POST",
      path: urlPath,
      status: response.status,
      responseBody: payload,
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

  if (!payload || typeof payload.token !== "string") {
    throw new Error("Sumsub no devolvio accessToken valido.");
  }

  return payload.token as string;
};

const app = express();

app.use(cors());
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

app.get("/sumsub/config-check", (_request, response) => {
  response.json(getSafeSumsubConfigCheck());
});

app.post("/sumsub/access-token", async (request, response) => {
  try {
    const authorization = request.header("authorization") ?? "";
    const idToken = authorization.startsWith("Bearer ") ? authorization.slice("Bearer ".length) : null;
    const bodyUid = typeof request.body?.uid === "string" && request.body.uid.trim() ? request.body.uid.trim() : null;
    const uid = skipFirebaseAdminAuth
      ? bodyUid ?? "dev-local-user"
      : idToken
        ? (await getAuth().verifyIdToken(idToken)).uid
        : null;

    if (!uid) {
      response.status(401).json({ message: "Falta Authorization Bearer token." });
      return;
    }

    console.log("[sumsub-dev] using externalUserId:", uid);
    const accessToken = await createSumsubAccessToken(uid);

    if (db) {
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
    }

    response.json({
      success: true,
      token: accessToken,
      accessToken,
      userId: uid,
      levelName: getSumsubConfig().levelName,
    });
  } catch (error) {
    console.error("[sumsub-dev] access-token failed", error instanceof Error ? error.message : "unknown error");
    response.status(500).json({
      message: error instanceof Error ? error.message : "No se pudo generar el accessToken de Sumsub.",
    });
  }
});

app.listen(port, "0.0.0.0", () => {
  console.log(`[sumsub-dev] listening on http://0.0.0.0:${port}`);
});
