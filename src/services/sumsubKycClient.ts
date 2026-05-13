import { NativeModules, Platform } from "react-native";
import { httpsCallable } from "firebase/functions";

import { auth, cloudFunctions } from "@/config/firebase";

type CreateSumsubAccessTokenResponse = {
  accessToken?: string;
  token?: string;
  success?: boolean;
  userId?: string;
  levelName?: string;
};

type SumsubMobileSdkBuilder = {
  withHandlers: (handlers: Record<string, (event: unknown) => void>) => SumsubMobileSdkBuilder;
  withDebug: (enabled: boolean) => SumsubMobileSdkBuilder;
  withLocale: (locale: string) => SumsubMobileSdkBuilder;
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
const devApiUrl = process.env.EXPO_PUBLIC_SUMSUB_DEV_API_URL?.replace(/\/$/, "");
const developmentBuildRequiredMessage =
  "Para iniciar Sumsub necesitás abrir la app desde una Development Build, no desde Expo Go.";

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
      devApiUrl: devApiUrl ?? null,
      isDev: __DEV__,
      isNativeSdkAvailable: isNativeSumsubSdkAvailable(),
    };
  },

  async createSumsubAccessToken() {
    if (__DEV__) {
      if (!devApiUrl) {
        throw new Error("EXPO_PUBLIC_SUMSUB_DEV_API_URL está undefined. Reiniciá Expo con la variable configurada.");
      }

      const uid = auth.currentUser?.uid ?? null;

      console.log("[QCHANGA:sumsub] local backend url", devApiUrl);
      console.log("[QCHANGA:sumsub] uid", uid);

      const idToken = await auth.currentUser?.getIdToken();

      if (!idToken) {
        throw new Error("No hay sesion Firebase para iniciar Sumsub.");
      }

      const finalUrl = `${devApiUrl}/sumsub/access-token`;

      console.log("[QCHANGA:sumsub] final access-token url", finalUrl);

      const response = await fetch(finalUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
        },
      });
      const payload = await response.json().catch(() => null);

      console.log("[QCHANGA:sumsub] http status", response.status);
      console.log("[QCHANGA:sumsub] response summary", {
        success: payload && typeof payload.success === "boolean" ? payload.success : null,
        hasAccessToken: Boolean(
          payload && (typeof payload.accessToken === "string" || typeof payload.token === "string"),
        ),
        userId: payload && typeof payload.userId === "string" ? payload.userId : null,
        levelName: payload && typeof payload.levelName === "string" ? payload.levelName : null,
        message: payload && typeof payload.message === "string" ? payload.message : null,
      });

      const accessToken =
        payload && typeof payload.token === "string"
          ? payload.token
          : payload && typeof payload.accessToken === "string"
            ? payload.accessToken
            : null;

      if (!response.ok || !accessToken) {
        throw new Error(
          payload && typeof payload.message === "string"
            ? payload.message
            : "No se pudo obtener accessToken local de Sumsub.",
        );
      }

      return accessToken;
    }

    const response = await createAccessTokenCallable({});
    return response.data.token ?? response.data.accessToken;
  },

  async createSumsubAccessTokenWithDiagnostics() {
    const config = this.getDiagnosticsConfig();
    const uid = auth.currentUser?.uid ?? null;

    if (__DEV__ && devApiUrl) {
      console.log("[QCHANGA:sumsub] using local dev backend", {
        backendUrl: devApiUrl,
        uid,
      });
    } else {
      console.log("[QCHANGA:sumsub] using firebase callable", {
        uid,
        hasDevApiUrl: Boolean(config.devApiUrl),
      });
    }

    const accessToken = await this.createSumsubAccessToken();

    return {
      accessToken,
      diagnostics: {
        backendUrl: devApiUrl ?? "firebase-functions:createSumsubAccessToken",
        uid,
        httpStatus: __DEV__ && devApiUrl ? 200 : null,
        usedLocalBackend: Boolean(__DEV__ && devApiUrl),
        hasAccessToken: Boolean(accessToken),
      } satisfies SumsubTokenDiagnostics,
    };
  },

  async checkLocalBackendHealth() {
    if (!devApiUrl) {
      throw new Error("EXPO_PUBLIC_SUMSUB_DEV_API_URL está undefined.");
    }

    const finalUrl = `${devApiUrl}/health`;

    console.log("[QCHANGA:sumsub] final health url", finalUrl);

    const response = await fetch(finalUrl);
    const payload = await response.json().catch(() => null);

    console.log("[QCHANGA:sumsub] health status", response.status);
    console.log("[QCHANGA:sumsub] health response", payload);

    if (!response.ok || !payload || payload.ok !== true) {
      throw new Error(`Health check fallo. HTTP ${response.status}`);
    }

    return payload as SumsubDevHealthResponse;
  },

  async launchSumsubFlow() {
    const { accessToken } = await this.createSumsubAccessTokenWithDiagnostics();
    return this.launchSumsubFlowWithAccessToken(accessToken);
  },

  async launchSumsubFlowWithAccessToken(accessToken: string) {
    if (Platform.OS !== "web") {
      const snsMobileSdk = getNativeSumsubSdk()
        .init(accessToken, () => this.createSumsubAccessToken())
        .withHandlers({
          onStatusChanged: (event) => {
            console.log("[QCHANGA:sumsub] mobile status", event);
          },
          onEvent: (event) => {
            console.log("[QCHANGA:sumsub] mobile event", event);
          },
          onLog: (event) => {
            console.log("[QCHANGA:sumsub] mobile log", event);
          },
        })
        .withDebug(__DEV__)
        .withLocale("es")
        .build();

      return snsMobileSdk.launch();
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
