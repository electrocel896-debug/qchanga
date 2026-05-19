import { initializeApp, getApps, getApp } from "firebase/app";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { Persistence, getAuth, initializeAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";
import { getStorage } from "firebase/storage";

import { appConfig } from "@/config/env";

const firebaseConfig = {
  apiKey: appConfig.firebase.apiKey,
  authDomain: appConfig.firebase.authDomain,
  projectId: appConfig.firebase.projectId,
  storageBucket: appConfig.firebase.storageBucket,
  messagingSenderId: appConfig.firebase.messagingSenderId,
  appId: appConfig.firebase.appId,
};

const missingFirebaseKeys = Object.entries(firebaseConfig)
  .filter(([, value]) => !value || String(value).trim().length === 0)
  .map(([key]) => key);

if (missingFirebaseKeys.length > 0) {
  throw new Error(
    `Faltan variables de entorno de Firebase: ${missingFirebaseKeys.join(", ")}.`,
  );
}

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

const authModule = require("firebase/auth") as typeof import("firebase/auth") & {
  getReactNativePersistence?: (storage: typeof AsyncStorage) => unknown;
};

const authInstance = (() => {
  if (Platform.OS === "web") {
    return getAuth(app);
  }

  try {
    const persistence = authModule.getReactNativePersistence?.(AsyncStorage) as
      | Persistence
      | Persistence[]
      | undefined;

    if (!persistence) {
      return getAuth(app);
    }

    return initializeAuth(app, {
      persistence,
    });
  } catch {
    return getAuth(app);
  }
})();

export const auth = authInstance;
export const db = getFirestore(app);
export const cloudFunctions = getFunctions(app);
export const storage = getStorage(app);
