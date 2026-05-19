const LOCAL_URL_PATTERN = /^(https?:\/\/)?(localhost|127\.0\.0\.1|10\.0\.2\.2|0\.0\.0\.0)(:\d+)?(\/|$)/i;
const PRIVATE_LAN_URL_PATTERN = /^(https?:\/\/)?(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)(\d{1,3}\.)?\d{1,3}/i;

const readFlag = (value: string | undefined, defaultValue = false) => {
  if (value === undefined || value.trim().length === 0) {
    return defaultValue;
  }

  return value.trim().toLowerCase() === "true";
};

const appEnv = (process.env.EXPO_PUBLIC_APP_ENV ?? (__DEV__ ? "development" : "production")).toLowerCase();
const isProduction = appEnv === "production";
const isDevelopment = appEnv !== "production";

const normalizeUrl = (value: string | undefined) => {
  const nextValue = value?.trim();

  if (!nextValue) {
    return undefined;
  }

  return nextValue.replace(/\/$/, "");
};

const rejectProductionLocalUrl = (name: string, value: string | undefined) => {
  if (!isProduction || !value) {
    return value;
  }

  if (LOCAL_URL_PATTERN.test(value) || PRIVATE_LAN_URL_PATTERN.test(value)) {
    throw new Error(`${name} no puede apuntar a localhost/LAN en production.`);
  }

  return value;
};

export const appConfig = {
  env: appEnv,
  isProduction,
  isDevelopment,
  enableDebugLogs: isDevelopment && readFlag(process.env.EXPO_PUBLIC_ENABLE_DEBUG_LOGS, __DEV__),
  showKycDebug: isDevelopment && readFlag(process.env.EXPO_PUBLIC_SHOW_KYC_DEBUG),
  devBypassVerification: isDevelopment && readFlag(process.env.EXPO_PUBLIC_DEV_BYPASS_VERIFICATION),
  firebase: {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  },
  cloudinary: {
    cloudName: process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME,
    uploadPreset: process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET,
  },
  urls: {
    apiBaseUrl: rejectProductionLocalUrl(
      "EXPO_PUBLIC_QCHANGA_API_BASE_URL",
      normalizeUrl(process.env.EXPO_PUBLIC_QCHANGA_API_BASE_URL),
    ),
    paymentsApiUrl: rejectProductionLocalUrl(
      "EXPO_PUBLIC_PAYMENTS_API_URL",
      normalizeUrl(process.env.EXPO_PUBLIC_PAYMENTS_API_URL),
    ),
    sumsubApiUrl: rejectProductionLocalUrl(
      "EXPO_PUBLIC_SUMSUB_API_URL",
      normalizeUrl(process.env.EXPO_PUBLIC_SUMSUB_API_URL),
    ),
    sumsubDevApiUrl: isDevelopment
      ? rejectProductionLocalUrl(
          "EXPO_PUBLIC_SUMSUB_DEV_API_URL",
          normalizeUrl(process.env.EXPO_PUBLIC_SUMSUB_DEV_API_URL),
        )
      : undefined,
  },
};
