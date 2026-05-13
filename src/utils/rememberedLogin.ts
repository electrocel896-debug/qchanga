import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

const REMEMBERED_LOGIN_KEY = "qchanga.rememberedLoginIdentifier";

export const rememberedLogin = {
  async get() {
    if (Platform.OS === "web") {
      return window.localStorage.getItem(REMEMBERED_LOGIN_KEY);
    }

    return AsyncStorage.getItem(REMEMBERED_LOGIN_KEY);
  },

  async set(identifier: string) {
    const normalizedIdentifier = identifier.trim();

    if (Platform.OS === "web") {
      window.localStorage.setItem(REMEMBERED_LOGIN_KEY, normalizedIdentifier);
      return;
    }

    await AsyncStorage.setItem(REMEMBERED_LOGIN_KEY, normalizedIdentifier);
  },

  async remove() {
    if (Platform.OS === "web") {
      window.localStorage.removeItem(REMEMBERED_LOGIN_KEY);
      return;
    }

    await AsyncStorage.removeItem(REMEMBERED_LOGIN_KEY);
  },
};
