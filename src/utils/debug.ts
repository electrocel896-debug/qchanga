import { appConfig } from "@/config/env";

const DEBUG = appConfig.enableDebugLogs;

export const debugLog = (scope: string, message: string, data?: any) => {
  if (!DEBUG) return;

  if (data) {
    console.log(`[QCHANGA:${scope}] ${message}`, data);
  } else {
    console.log(`[QCHANGA:${scope}] ${message}`);
  }
};

export const debugError = (scope: string, message: string, error: unknown, data?: any) => {
  if (!DEBUG) return;

  const normalizedError =
    error instanceof Error
      ? {
          errorCode: (error as Error & { code?: string }).code ?? null,
          errorMessage: error.message,
        }
      : {
          errorCode: null,
          errorMessage: String(error),
        };

  if (data) {
    console.error(`[QCHANGA:${scope}] ${message}`, {
      ...data,
      ...normalizedError,
    });
  } else {
    console.error(`[QCHANGA:${scope}] ${message}`, normalizedError);
  }
};
