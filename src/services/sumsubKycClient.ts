import { NativeModules, Platform } from "react-native";
import { httpsCallable } from "firebase/functions";

import { appConfig } from "@/config/env";
import { auth, cloudFunctions } from "@/config/firebase";

type CreateSumsubAccessTokenResponse = {
  accessToken?: string;
  token?: string;
  payload?: {
    accessToken?: string;
    token?: string;
  };
  success?: boolean;
  userId?: string;
  externalUserId?: string;
  applicantId?: string | null;
  levelName?: string;
};

export type SumsubStatusResponse = {
  success?: boolean;
  provider?: "sumsub";
  userId?: string;
  externalUserId?: string;
  applicantId?: string | null;
  reviewStatus?: string | null;
  reviewAnswer?: string | null;
  rejectionReason?: string | null;
  kycStatus?: "pending" | "in_review" | "approved" | "rejected";
  verificationStatus?: "pending" | "approved" | "rejected";
  isIdentityVerified?: boolean;
  canWork?: boolean;
  approvedByBackend?: boolean;
  approvalDecision?: unknown;
};

type SumsubMobileSdkBuilder = {
  withHandlers: (handlers: Record<string, (event: unknown) => void>) => SumsubMobileSdkBuilder;
  withDebug: (enabled: boolean) => SumsubMobileSdkBuilder;
  withLocale: (locale: string) => SumsubMobileSdkBuilder;
  withPreferredDocumentDefinitions: (
    preferredDocumentDefinitions: Record<string, { idDocType: string; country: string }>,
  ) => SumsubMobileSdkBuilder;
  build: () => { launch: () => Promise<unknown> };
};

type SumsubMobileSdkModule = {
  init: (accessToken: string, tokenExpirationHandler: () => Promise<string>) => SumsubMobileSdkBuilder;
};

export type SumsubDevHealthResponse = {
  ok: boolean;
};

export type SumsubTokenDiagnostics = {
  backendUrl: string;
  uid: string | null;
  httpStatus: number | null;
  usedLocalBackend: boolean;
  hasAccessToken: boolean;
};

type JsonParseResult = {
  payload: unknown;
  parseError: string | null;
};

declare global {
  interface Window {
    snsWebSdk?: {
      init: (
        accessToken: string,
        tokenExpirationHandler: () => Promise<string>,
      ) => {
        withConf: (config: Record<string, unknown>) => {
          withOptions: (options: Record<string, unknown>) => {
            on: (event: string, handler: (payload: unknown) => void) => unknown;
            onMessage?: (handler: (type: string, payload: unknown) => void) => unknown;
            build: () => { launch: (selector: string) => void };
          };
        };
      };
    };
  }
}

const createAccessTokenCallable = httpsCallable<Record<string, never>, CreateSumsubAccessTokenResponse>(
  cloudFunctions,
  "createSumsubAccessToken",
);
const syncVerifiedSelfieCallable = httpsCallable<Record<string, never>, {
  synced?: boolean;
  verifiedSelfieUrl?: string | null;
  reason?: string | null;
}>(
  cloudFunctions,
  "syncSumsubVerifiedSelfie",
);
const publicApiUrl = appConfig.urls.sumsubApiUrl;
const devApiUrl = appConfig.urls.sumsubDevApiUrl;
const restApiUrl = publicApiUrl ?? (appConfig.isDevelopment ? devApiUrl : undefined);
const sumsubConsoleLog = console.log.bind(console);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const getStringField = (value: unknown, field: string) => {
  if (!isRecord(value)) {
    return null;
  }

  const fieldValue = value[field];
  return typeof fieldValue === "string" && fieldValue.trim().length > 0 ? fieldValue : null;
};

const getNestedPayload = (value: unknown) => {
  if (!isRecord(value) || !isRecord(value.payload)) {
    return null;
  }

  return value.payload;
};

const getSumsubAccessTokenFromPayload = (value: unknown) => {
  const nestedPayload = getNestedPayload(value);
  const candidates = [
    { source: "accessToken", value: getStringField(value, "accessToken") },
    { source: "token", value: getStringField(value, "token") },
    { source: "payload.accessToken", value: getStringField(nestedPayload, "accessToken") },
    { source: "payload.token", value: getStringField(nestedPayload, "token") },
  ];
  const match = candidates.find((candidate) => candidate.value);

  return {
    token: match?.value ?? null,
    source: match?.source ?? null,
    detectedFields: candidates.filter((candidate) => Boolean(candidate.value)).map((candidate) => candidate.source),
  };
};

const maskToken = (value: string | null) => {
  if (!value) {
    return null;
  }

  return `${value.slice(0, 6)}...${value.slice(-4)}`;
};

const getErrorMessage = (value: unknown) => {
  if (!isRecord(value)) {
    return null;
  }

  const candidates = [value.message, value.error, value.description];
  const match = candidates.find((candidate) => typeof candidate === "string" && candidate.trim().length > 0);
  return typeof match === "string" ? match : null;
};

const parseJsonBody = (rawBody: string): JsonParseResult => {
  if (!rawBody.trim()) {
    return {
      payload: null,
      parseError: null,
    };
  }

  try {
    return {
      payload: JSON.parse(rawBody),
      parseError: null,
    };
  } catch (error) {
    return {
      payload: null,
      parseError: error instanceof Error ? error.message : String(error),
    };
  }
};

const sanitizeSumsubAccessTokenPayload = (value: unknown) => {
  if (!isRecord(value)) {
    return null;
  }

  const nestedPayload = getNestedPayload(value);
  return {
    keys: Object.keys(value),
    success: typeof value.success === "boolean" ? value.success : null,
    message: typeof value.message === "string" ? value.message : null,
    userId: typeof value.userId === "string" ? value.userId : null,
    externalUserId: typeof value.externalUserId === "string" ? value.externalUserId : null,
    applicantId: typeof value.applicantId === "string" ? value.applicantId : null,
    levelName: typeof value.levelName === "string" ? value.levelName : null,
    token: maskToken(getStringField(value, "token")),
    accessToken: maskToken(getStringField(value, "accessToken")),
    payloadKeys: nestedPayload ? Object.keys(nestedPayload) : [],
    payloadToken: maskToken(getStringField(nestedPayload, "token")),
    payloadAccessToken: maskToken(getStringField(nestedPayload, "accessToken")),
  };
};

const buildKycTokenDebugV3Error = (input: {
  endpoint: string;
  status: number | null;
  detectedFields: string[];
  responseBody?: string | null;
  parseError?: string | null;
}) => {
  const debugDetails = [
    "KYC TOKEN DEBUG V3",
    `status=${input.status ?? "null"}`,
    `detectedFields=${input.detectedFields.length > 0 ? input.detectedFields.join(",") : "none"}`,
    `endpoint=${input.endpoint}`,
    input.parseError ? `jsonParseError=${input.parseError}` : null,
    input.responseBody ? `responseBody=${input.responseBody.slice(0, 900)}` : null,
  ].filter(Boolean).join("\n");

  logSumsubDebug("[QCHANGA:sumsub] access token debug details", debugDetails);

  return debugDetails;
};

const developmentBuildRequiredMessage =
  "Para iniciar Sumsub necesitás abrir la app desde una Development Build, no desde Expo Go.";

const logSumsubDebug = (...args: unknown[]) => {
  if (appConfig.enableDebugLogs || restApiUrl) {
    sumsubConsoleLog(...args);
  }
};

const isNativeSumsubSdkAvailable = () => Platform.OS !== "web" && Boolean(NativeModules.SNSMobileSDKModule);

const getNativeSumsubSdk = () => {
  if (!isNativeSumsubSdkAvailable()) {
    throw new Error(developmentBuildRequiredMessage);
  }

  return require("@sumsub/react-native-mobilesdk-module") as SumsubMobileSdkModule;
};

const loadSumsubWebSdkScript = async () => {
  if (Platform.OS !== "web") {
    throw new Error("Sumsub MobileSDK requiere development build/EAS Build; Expo Go no puede cargar modulos nativos.");
  }

  if (typeof document === "undefined") {
    throw new Error("WebSDK de Sumsub solo puede iniciarse en entorno web.");
  }

  if (window.snsWebSdk) {
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://static.sumsub.com/idensic/static/sns-websdk-builder.js"]',
    );

    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(), { once: true });
      existingScript.addEventListener("error", () => reject(new Error("No se pudo cargar Sumsub WebSDK.")), {
        once: true,
      });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://static.sumsub.com/idensic/static/sns-websdk-builder.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("No se pudo cargar Sumsub WebSDK."));
    document.body.appendChild(script);
  });
};

const ensureSumsubContainer = () => {
  const containerId = "sumsub-websdk-container";
  const existing = document.getElementById(containerId);

  if (existing) {
    existing.innerHTML = "";
    return `#${containerId}`;
  }

  const container = document.createElement("div");
  container.id = containerId;
  container.style.position = "fixed";
  container.style.inset = "0";
  container.style.zIndex = "9999";
  container.style.overflow = "auto";
  container.style.background = "#ffffff";
  document.body.appendChild(container);

  return `#${containerId}`;
};

export const sumsubKycClient = {
  getDiagnosticsConfig() {
    return {
      apiUrl: publicApiUrl ?? null,
      devApiUrl: devApiUrl ?? null,
      effectiveApiUrl: restApiUrl ?? null,
      accessTokenUrl: restApiUrl ? `${restApiUrl}/sumsub/access-token` : null,
      isDev: appConfig.isDevelopment,
      isNativeSdkAvailable: isNativeSumsubSdkAvailable(),
    };
  },

  async createSumsubAccessToken() {
    if (restApiUrl) {
      if (appConfig.isDevelopment && !devApiUrl && !publicApiUrl) {
        throw new Error("EXPO_PUBLIC_SUMSUB_DEV_API_URL está undefined. Reiniciá Expo con la variable configurada.");
      }

      const uid = auth.currentUser?.uid ?? null;
      const requestUid = uid ?? (appConfig.isDevelopment ? "dev-local-user" : null);
      const finalUrl = `${restApiUrl}/sumsub/access-token`;

      logSumsubDebug("[QCHANGA:sumsub] using REST KYC backend", {
        backendMode: publicApiUrl ? "public" : "development",
        hasApiUrl: Boolean(restApiUrl),
        apiUrl: restApiUrl,
        finalUrl,
        configuredPublicApiUrl: publicApiUrl ?? null,
        configuredDevApiUrl: devApiUrl ?? null,
        uid,
        requestUid,
      });

      if (!requestUid) {
        throw new Error("No hay usuario Firebase autenticado para iniciar Sumsub.");
      }

      let idToken: string | undefined;
      try {
        idToken = await auth.currentUser?.getIdToken();
      } catch (error) {
        logSumsubDebug("[QCHANGA:sumsub] firebase getIdToken failed", {
          uid: requestUid,
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }

      if (!idToken) {
        logSumsubDebug("[QCHANGA:sumsub] firebase getIdToken returned null", {
          uid: requestUid,
          hasCurrentUser: Boolean(auth.currentUser),
        });
        throw new Error("No hay sesion Firebase para iniciar Sumsub.");
      }

      logSumsubDebug("[QCHANGA:sumsub] firebase id token available", {
        uid: requestUid,
        hasIdToken: Boolean(idToken),
        idTokenLength: idToken.length,
      });

      logSumsubDebug("[QCHANGA:sumsub] final access-token endpoint", {
        url: finalUrl,
        expectedUrl: "https://qchanga.onrender.com/sumsub/access-token",
        matchesExpectedRenderUrl: finalUrl === "https://qchanga.onrender.com/sumsub/access-token",
      });

      const requestHeaders = {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      };

      logSumsubDebug("[QCHANGA:sumsub] access-token request", {
        url: finalUrl,
        method: "POST",
        sendsAuthorizationBearer: requestHeaders.Authorization.startsWith("Bearer "),
        authorizationHeaderLength: requestHeaders.Authorization.length,
        contentType: requestHeaders["Content-Type"],
        body: { uid: requestUid },
      });

      let response: Response;
      try {
        response = await fetch(finalUrl, {
          method: "POST",
          headers: requestHeaders,
          body: JSON.stringify({ uid: requestUid }),
        });
      } catch (error) {
        logSumsubDebug("[QCHANGA:sumsub] access-token fetch failed", {
          url: finalUrl,
          message: error instanceof Error ? error.message : String(error),
          name: error instanceof Error ? error.name : null,
        });
        throw new Error(
          `Fetch /sumsub/access-token falló: ${error instanceof Error ? error.message : String(error)}`,
        );
      }

      const rawBody = await response.text();
      const { payload, parseError } = parseJsonBody(rawBody);
      const payloadRecord = isRecord(payload) ? payload : null;
      const tokenResult = getSumsubAccessTokenFromPayload(payload);

      logSumsubDebug("[QCHANGA:sumsub] access-token response", {
        url: finalUrl,
        httpStatus: response.status,
        ok: response.ok,
        responseBody: rawBody,
        jsonParseError: parseError,
        json: sanitizeSumsubAccessTokenPayload(payload),
        success: typeof payloadRecord?.success === "boolean" ? payloadRecord.success : null,
        hasAccessToken: Boolean(tokenResult.token),
        accessTokenSource: tokenResult.source,
        detectedTokenFields: tokenResult.detectedFields,
        userId: typeof payloadRecord?.userId === "string" ? payloadRecord.userId : null,
        externalUserId: typeof payloadRecord?.externalUserId === "string" ? payloadRecord.externalUserId : null,
        applicantId: typeof payloadRecord?.applicantId === "string" ? payloadRecord.applicantId : null,
        levelName: typeof payloadRecord?.levelName === "string" ? payloadRecord.levelName : null,
        message: typeof payloadRecord?.message === "string" ? payloadRecord.message : null,
      });

      const responseUserId = typeof payloadRecord?.userId === "string" ? payloadRecord.userId : null;
      const responseExternalUserId =
        typeof payloadRecord?.externalUserId === "string" ? payloadRecord.externalUserId : null;

      if (
        uid &&
        ((responseUserId && responseUserId !== uid) || (responseExternalUserId && responseExternalUserId !== uid))
      ) {
        throw new Error("Sumsub devolvió un userId distinto al usuario autenticado. Verificación bloqueada.");
      }

      const accessToken = tokenResult.token;

      if (!response.ok || !accessToken) {
        const backendMessage = getErrorMessage(payload);
        logSumsubDebug("[QCHANGA:sumsub] access token missing or backend error", {
          uid: requestUid,
          httpStatus: response.status,
          hasAccessToken: Boolean(accessToken),
          detectedTokenFields: tokenResult.detectedFields,
          responseBody: rawBody,
          jsonParseError: parseError,
          responseJson: sanitizeSumsubAccessTokenPayload(payload),
        });
        throw new Error(
          backendMessage
            ? `HTTP ${response.status}: ${backendMessage}`
            : buildKycTokenDebugV3Error({
                endpoint: finalUrl,
                status: response.status,
                detectedFields: tokenResult.detectedFields,
                responseBody: rawBody,
                parseError,
              }),
        );
      }

      logSumsubDebug("[QCHANGA:sumsub] access token received", {
        uid: requestUid,
        hasAccessToken: Boolean(accessToken),
        accessTokenSource: tokenResult.source,
        accessTokenPreview: maskToken(accessToken),
        responseUserId,
        responseExternalUserId,
        responseApplicantId: typeof payloadRecord?.applicantId === "string" ? payloadRecord.applicantId : null,
      });

      return accessToken;
    }

    logSumsubDebug("[QCHANGA:sumsub] calling firebase function createSumsubAccessToken", {
      uid: auth.currentUser?.uid ?? null,
    });
    const response = await createAccessTokenCallable({});
    const uid = auth.currentUser?.uid ?? null;
    const tokenResult = getSumsubAccessTokenFromPayload(response.data);
    logSumsubDebug("[QCHANGA:sumsub] firebase function token response", {
      uid,
      hasAccessToken: Boolean(tokenResult.token),
      accessTokenSource: tokenResult.source,
      detectedTokenFields: tokenResult.detectedFields,
      userId: response.data.userId ?? null,
      externalUserId: response.data.externalUserId ?? null,
      applicantId: response.data.applicantId ?? null,
      levelName: response.data.levelName ?? null,
    });

    if (!uid) {
      throw new Error("No hay usuario Firebase autenticado para iniciar Sumsub.");
    }

    if (
      (response.data.userId && response.data.userId !== uid) ||
      (response.data.externalUserId && response.data.externalUserId !== uid)
    ) {
      throw new Error("Sumsub devolvió un userId distinto al usuario autenticado. Verificación bloqueada.");
    }

    if (!tokenResult.token) {
      throw new Error(
        buildKycTokenDebugV3Error({
          endpoint: "firebase-functions:createSumsubAccessToken",
          status: null,
          detectedFields: tokenResult.detectedFields,
        }),
      );
    }

    return tokenResult.token;
  },

  async createSumsubAccessTokenWithDiagnostics() {
    const config = this.getDiagnosticsConfig();
    const uid = auth.currentUser?.uid ?? null;

    if (restApiUrl) {
      logSumsubDebug("[QCHANGA:sumsub] using REST KYC backend", {
        backendMode: publicApiUrl ? "public" : "development",
        hasBackendUrl: Boolean(restApiUrl),
        backendUrl: restApiUrl,
        accessTokenUrl: `${restApiUrl}/sumsub/access-token`,
        configuredPublicApiUrl: publicApiUrl ?? null,
        configuredDevApiUrl: devApiUrl ?? null,
        uid,
      });
    } else {
      logSumsubDebug("[QCHANGA:sumsub] using firebase callable", {
        uid,
        hasApiUrl: Boolean(config.apiUrl),
        hasDevApiUrl: Boolean(config.devApiUrl),
      });
    }

    const accessToken = await this.createSumsubAccessToken();

    return {
      accessToken,
      diagnostics: {
        backendUrl: restApiUrl ?? "firebase-functions:createSumsubAccessToken",
        uid,
        httpStatus: restApiUrl ? 200 : null,
        usedLocalBackend: Boolean(restApiUrl && !publicApiUrl),
        hasAccessToken: Boolean(accessToken),
      } satisfies SumsubTokenDiagnostics,
    };
  },

  async checkLocalBackendHealth() {
    if (!restApiUrl) {
      throw new Error("EXPO_PUBLIC_SUMSUB_DEV_API_URL está undefined.");
    }

    const finalUrl = `${restApiUrl}/health`;

    logSumsubDebug("[QCHANGA:sumsub] final health endpoint", {
      hasUrl: Boolean(finalUrl),
      url: finalUrl,
    });

    const response = await fetch(finalUrl);
    const rawBody = await response.text();
    const { payload, parseError } = parseJsonBody(rawBody);
    const payloadRecord = isRecord(payload) ? payload : null;

    logSumsubDebug("[QCHANGA:sumsub] health response", {
      httpStatus: response.status,
      responseBody: rawBody,
      jsonParseError: parseError,
      ok: payloadRecord?.ok === true,
    });

    if (!response.ok || !payloadRecord || payloadRecord.ok !== true) {
      throw new Error(`Health check fallo. HTTP ${response.status}`);
    }

    return payload as SumsubDevHealthResponse;
  },

  async getSumsubStatusAfterSdk() {
    if (!restApiUrl) {
      logSumsubDebug("[QCHANGA:sumsub] skipping REST status check", {
        isDev: appConfig.isDevelopment,
        hasApiUrl: Boolean(publicApiUrl),
        hasDevApiUrl: Boolean(devApiUrl),
      });
      return null;
    }

    const uid = auth.currentUser?.uid ?? null;
    const idToken = await auth.currentUser?.getIdToken();

    if (!uid) {
      throw new Error("No hay usuario Firebase autenticado para consultar el estado de Sumsub.");
    }

    if (!idToken) {
      throw new Error("No hay sesion Firebase para consultar el estado de Sumsub.");
    }

    const finalUrl = `${restApiUrl}/sumsub/status`;

    logSumsubDebug("[QCHANGA:sumsub] status endpoint", {
      uid,
      hasIdToken: Boolean(idToken),
    });

    const response = await fetch(finalUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ uid }),
    });
    const payload = await response.json().catch(() => null);

    logSumsubDebug("[QCHANGA:sumsub] status response", {
      uid,
      httpStatus: response.status,
      hasPayload: Boolean(payload),
      verificationStatus: payload && typeof payload.verificationStatus === "string" ? payload.verificationStatus : null,
      kycStatus: payload && typeof payload.kycStatus === "string" ? payload.kycStatus : null,
      isIdentityVerified: payload && typeof payload.isIdentityVerified === "boolean" ? payload.isIdentityVerified : null,
      canWork: payload && typeof payload.canWork === "boolean" ? payload.canWork : null,
      verifiedAt: payload && "verifiedAt" in payload ? payload.verifiedAt : null,
      approvalDecision: payload && typeof payload === "object" && "approvalDecision" in payload ? payload.approvalDecision : null,
      payload,
    });

    const responseUserId = payload && typeof payload.userId === "string" ? payload.userId : null;
    const responseExternalUserId =
      payload && typeof payload.externalUserId === "string" ? payload.externalUserId : null;

    if ((responseUserId && responseUserId !== uid) || (responseExternalUserId && responseExternalUserId !== uid)) {
      throw new Error("Sumsub devolvió un estado de otro usuario. Verificación bloqueada.");
    }

    if (!response.ok) {
      throw new Error(
        payload && typeof payload.message === "string"
          ? payload.message
          : "No se pudo consultar el estado de Sumsub.",
      );
    }

    return payload as SumsubStatusResponse;
  },

  async syncVerifiedSelfie() {
    const uid = auth.currentUser?.uid ?? null;

    if (!uid) {
      throw new Error("No hay usuario Firebase autenticado para sincronizar la selfie.");
    }

    if (restApiUrl) {
      const idToken = await auth.currentUser?.getIdToken();

      if (!idToken) {
        throw new Error("No hay sesion Firebase para sincronizar la selfie.");
      }

      const response = await fetch(`${restApiUrl}/sumsub/sync-selfie`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ uid }),
      });
      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          payload && typeof payload.message === "string"
            ? payload.message
            : "No se pudo sincronizar la selfie verificada.",
        );
      }

      return payload as {
        success?: boolean;
        synced?: boolean;
        verifiedSelfieUrl?: string | null;
        reason?: string | null;
      };
    }

    const response = await syncVerifiedSelfieCallable({});
    return response.data;
  },

  async launchSumsubFlow() {
    const { accessToken } = await this.createSumsubAccessTokenWithDiagnostics();
    logSumsubDebug("[QCHANGA:sumsub] launching SDK with access token", {
      hasAccessToken: Boolean(accessToken),
      isNativeSdkAvailable: isNativeSumsubSdkAvailable(),
      platform: Platform.OS,
    });
    return this.launchSumsubFlowWithAccessToken(accessToken);
  },

  async launchSumsubFlowWithAccessToken(accessToken: string) {
    if (Platform.OS !== "web") {
      logSumsubDebug("[QCHANGA:sumsub] opening native Sumsub SDK", {
        hasAccessToken: Boolean(accessToken),
        isNativeSdkAvailable: isNativeSumsubSdkAvailable(),
      });
      const snsMobileSdk = getNativeSumsubSdk()
        .init(accessToken, () => this.createSumsubAccessToken())
        .withHandlers({
          onStatusChanged: (event) => {
            logSumsubDebug("[QCHANGA:sumsub] mobile status", event);
          },
          onEvent: (event) => {
            logSumsubDebug("[QCHANGA:sumsub] mobile event", event);
          },
          onLog: (event) => {
            logSumsubDebug("[QCHANGA:sumsub] mobile log", event);
          },
        })
        .withDebug(appConfig.enableDebugLogs)
        .withLocale("es")
        // Sumsub RN 1.44.0 does not expose JS flags for manual crop/review
        // such as disableManualCrop, disableReview or autoCapture. The most
        // automatic document flow is controlled by the Sumsub verification
        // level; here we only preselect the expected document when supported.
        .withPreferredDocumentDefinitions({
          IDENTITY: {
            idDocType: "ID_CARD",
            country: "ARG",
          },
        })
        .build();

      const result = await snsMobileSdk.launch();
      logSumsubDebug("[QCHANGA:sumsub] native SDK launch completed", {
        hasResult: Boolean(result),
      });
      return result;
    }

    await loadSumsubWebSdkScript();

    if (!window.snsWebSdk) {
      throw new Error("Sumsub WebSDK no quedo disponible.");
    }

    const selector = ensureSumsubContainer();
    const instance = window.snsWebSdk
      .init(accessToken, () => this.createSumsubAccessToken())
      .withConf({
        lang: "es",
        theme: "light",
      })
      .withOptions({
        addViewportTag: false,
        adaptIframeHeight: true,
      });

    instance.on("idCheck.onStepCompleted", () => undefined);
    instance.on("idCheck.onError", () => undefined);
    instance.build().launch(selector);
  },
};
