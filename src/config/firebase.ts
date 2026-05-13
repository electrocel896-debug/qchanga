import { initializeApp, getApps, getApp } from "firebase/app";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { Persistence, getAuth, initializeAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";
import { getStorage } from "firebase/storage";

const firebaseConfig = {
  apiKey: "AIzaSyBagWr89KWR798Z4bQMJi2HJWfzihosuCc",
  authDomain: "qchanga-fbc0b.firebaseapp.com",
  projectId: "qchanga-fbc0b",
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: "947720061788",
  appId: "1:947720061788:web:14b13e45338c5b47de3799",
};

console.log("firebaseConfig production check", firebaseConfig);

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
