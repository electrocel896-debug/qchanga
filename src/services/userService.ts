import {
  DocumentData,
  QueryDocumentSnapshot,
  Timestamp,
  WriteBatch,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";

import { db } from "@/config/firebase";
import { auth } from "@/config/firebase";
import { normalizeJobCategory } from "@/constants/categories";
import { UserProfile, UserRole } from "@/types/entities";
import { debugError, debugLog } from "@/utils/debug";

export type CreateUserProfileInput = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  phoneCountryCode?: string;
  countryCode?: string;
  address?: string;
  nationality?: string;
  dni?: string;
  termsAccepted?: boolean;
  termsAcceptedAt?: string | null;
  termsVersion?: string;
};

type CreateUserProfileWithDniInput = CreateUserProfileInput & {
  nationality: string;
  dni: string;
};

type DniIndexRecord = {
  dni: string;
  dniNormalized: string;
  userId: string;
  email: string;
  createdAt: Timestamp;
};

type PublicProfileData = Pick<
  UserProfile,
  | "id"
  | "fullName"
  | "role"
  | "profilePhotoUrl"
  | "bio"
  | "city"
  | "categories"
  | "averageRating"
  | "ratingsCount"
  | "reviewsCount"
>;

const splitStreetAddress = (address?: unknown) => {
  const normalized = typeof address === "string" ? address.trim().replace(/\s+/g, " ") : "";
  const match = normalized.match(/^(.*\S)\s+(\d+[A-Za-z]?)$/);

  if (!match) {
    return {
      street: normalized,
      streetNumber: "",
    };
  }

  return {
    street: match[1].trim(),
    streetNumber: match[2].trim(),
  };
};

export type UpdateUserProfileInput = Pick<
  UserProfile,
  | "fullName"
  | "phone"
  | "nationality"
  | "dni"
  | "dniNormalized"
  | "address"
  | "street"
  | "streetNumber"
  | "birthDate"
  | "age"
  | "gender"
  | "profilePhotoUrl"
  | "dniFrontUrl"
  | "dniPhotoUrl"
  | "dniBackUrl"
  | "dniBackPhotoUrl"
  | "selfieUrl"
  | "bio"
  | "categories"
  | "postalCode"
  | "city"
> & {
  phoneCountryCode?: string;
  countryCode?: string;
};

const mapUserProfile = (snapshot: QueryDocumentSnapshot<DocumentData> | DocumentData, id?: string) => {
  const data = "data" in snapshot ? snapshot.data() : snapshot;
  const addressParts = splitStreetAddress(data.address);
  const street = typeof data.street === "string" && data.street.trim() ? data.street.trim() : addressParts.street;
  const streetNumber =
    typeof data.streetNumber === "string" && data.streetNumber.trim()
      ? data.streetNumber.trim()
      : addressParts.streetNumber;
  const address =
    typeof data.address === "string" && data.address.trim()
      ? data.address.trim()
      : [street, streetNumber].filter(Boolean).join(" ");

  return {
    id: id ?? data.id,
    fullName: data.fullName ?? "",
    email: data.email ?? "",
    role: data.role === "client" || data.role === "worker" || data.role === "admin" ? data.role : "client",
    verificationStatus:
      data.verificationStatus === "pending" ||
      data.verificationStatus === "approved" ||
      data.verificationStatus === "rejected" ||
      data.verificationStatus === "not_started"
        ? data.verificationStatus
        : "pending",
    pushToken: typeof data.pushToken === "string" ? data.pushToken : null,
    canHire: data.canHire === false ? false : true,
    canWork: data.canWork === true,
    canPostJobs: data.canPostJobs === true,
    isIdentityVerified: data.isIdentityVerified === true,
    kycProvider: typeof data.kycProvider === "string" ? data.kycProvider : null,
    kycSessionId: typeof data.kycSessionId === "string" ? data.kycSessionId : null,
    kycStatus:
      data.kycStatus === "pending" ||
      data.kycStatus === "in_review" ||
      data.kycStatus === "approved" ||
      data.kycStatus === "rejected" ||
      data.kycStatus === "expired"
        ? data.kycStatus
        : null,
    kycScore: typeof data.kycScore === "number" ? data.kycScore : null,
    phone: data.phone ?? "",
    phoneCountryCode: data.phoneCountryCode ?? ARGENTINA_PHONE_PREFIX,
    phoneLocal: data.phoneLocal ?? splitArgentinaPhone(data.phone),
    countryCode: data.countryCode ?? ARGENTINA_COUNTRY_CODE,
    nationality: data.nationality ?? "",
    dni: data.dni ?? "",
    dniNormalized: data.dniNormalized ?? (typeof data.dni === "string" ? normalizeDni(data.dni) : ""),
    address,
    street,
    streetNumber,
    currentLatitude: typeof data.currentLatitude === "number" ? data.currentLatitude : null,
    currentLongitude: typeof data.currentLongitude === "number" ? data.currentLongitude : null,
    isAvailable: typeof data.isAvailable === "boolean" ? data.isAvailable : false,
    workRadiusKm: typeof data.workRadiusKm === "number" ? data.workRadiusKm : null,
    age: typeof data.age === "number" ? data.age : null,
    gender: data.gender ?? "",
    profilePhotoUrl: data.profilePhotoUrl ?? "",
    dniPhotoUrl: data.dniPhotoUrl ?? "",
    dniFrontUrl: data.dniFrontUrl ?? data.dniPhotoUrl ?? "",
    dniBackPhotoUrl: data.dniBackPhotoUrl ?? "",
    dniBackUrl: data.dniBackUrl ?? data.dniBackPhotoUrl ?? "",
    selfieUrl: data.selfieUrl ?? "",
    rejectionReason: typeof data.rejectionReason === "string" ? data.rejectionReason : null,
    bio: data.bio ?? "",
    isActive: Boolean(data.isActive),
    accountStatus:
      data.accountStatus === "deleted" || data.accountStatus === "deactivated" ? data.accountStatus : "active",
    termsAccepted: data.termsAccepted === true,
    termsAcceptedAt:
      typeof data.termsAcceptedAt === "string"
        ? data.termsAcceptedAt
        : data.termsAcceptedAt?.toDate?.()?.toISOString?.() ?? null,
    termsVersion: typeof data.termsVersion === "string" ? data.termsVersion : null,
    deletedAt: data.deletedAt?.toDate?.()?.toISOString?.() ?? null,
    deleteReason: typeof data.deleteReason === "string" ? data.deleteReason : null,
    deleteReasonDetail: typeof data.deleteReasonDetail === "string" ? data.deleteReasonDetail : null,
    disabled: data.disabled === true,
    blocked: Boolean(data.blocked),
    blockedAt: data.blockedAt?.toDate?.()?.toISOString?.() ?? null,
    verifiedAt: data.verifiedAt?.toDate?.()?.toISOString?.() ?? null,
    birthDate: data.birthDate ?? "",
    isAdult: Boolean(data.isAdult),
    postalCode: data.postalCode ?? "",
    city: data.city ?? "",
    categories: Array.isArray(data.categories)
      ? data.categories.map((category: unknown) => normalizeJobCategory(String(category)))
      : [],
    averageRating: typeof data.averageRating === "number" ? data.averageRating : 0,
    ratingsCount: typeof data.ratingsCount === "number" ? data.ratingsCount : 0,
    reviewsCount: typeof data.reviewsCount === "number" ? data.reviewsCount : 0,
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? null,
    updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? null,
  } satisfies UserProfile;
};

const normalizeString = (value?: string | null) => value?.trim() ?? "";

export const normalizeDni = (dni: string) => dni.replace(/\D/g, "");
export const ARGENTINA_COUNTRY_CODE = "AR";
export const ARGENTINA_PHONE_PREFIX = "+54";
export const COUNTRY_PHONE_CODES = [
  { countryCode: "AR", name: "Argentina", flag: "🇦🇷", dialCode: "+54" },
  { countryCode: "UY", name: "Uruguay", flag: "🇺🇾", dialCode: "+598" },
  { countryCode: "PY", name: "Paraguay", flag: "🇵🇾", dialCode: "+595" },
  { countryCode: "BR", name: "Brasil", flag: "🇧🇷", dialCode: "+55" },
  { countryCode: "CL", name: "Chile", flag: "🇨🇱", dialCode: "+56" },
  { countryCode: "BO", name: "Bolivia", flag: "🇧🇴", dialCode: "+591" },
  { countryCode: "PE", name: "Perú", flag: "🇵🇪", dialCode: "+51" },
  { countryCode: "CO", name: "Colombia", flag: "🇨🇴", dialCode: "+57" },
  { countryCode: "VE", name: "Venezuela", flag: "🇻🇪", dialCode: "+58" },
  { countryCode: "MX", name: "México", flag: "🇲🇽", dialCode: "+52" },
  { countryCode: "US", name: "Estados Unidos", flag: "🇺🇸", dialCode: "+1" },
  { countryCode: "ES", name: "España", flag: "🇪🇸", dialCode: "+34" },
] as const;
export type CountryPhoneCode = (typeof COUNTRY_PHONE_CODES)[number];
export const DEFAULT_PHONE_COUNTRY = COUNTRY_PHONE_CODES[0];
export const normalizePhoneLocal = (phone: string) => phone.replace(/\D/g, "");
export const buildPhoneNumber = (phone: string, dialCode = ARGENTINA_PHONE_PREFIX) => `${dialCode}${normalizePhoneLocal(phone)}`;
export const detectPhoneCountry = (phone?: string | null, phoneCountryCode?: string | null, countryCode?: string | null) =>
  COUNTRY_PHONE_CODES.find((item) => item.countryCode === countryCode) ??
  COUNTRY_PHONE_CODES.find((item) => item.dialCode === phoneCountryCode) ??
  COUNTRY_PHONE_CODES.find((item) => phone?.startsWith(item.dialCode)) ??
  DEFAULT_PHONE_COUNTRY;
export const splitPhoneLocal = (phone?: string | null, dialCode?: string | null) => {
  const country = detectPhoneCountry(phone, dialCode);
  return normalizePhoneLocal(phone?.startsWith(country.dialCode) ? phone.slice(country.dialCode.length) : phone ?? "");
};
export const normalizeArgentinaPhoneLocal = splitPhoneLocal;
export const buildArgentinaPhone = buildPhoneNumber;
export const splitArgentinaPhone = splitPhoneLocal;
export const DNI_VALIDATION_MESSAGE = "Ingresá un DNI válido, solo números, de 7 u 8 dígitos.";
export const isValidDniFormat = (dni: string) => /^\d{7,8}$/.test(dni);
export const assertValidDniFormat = (dni: string) => {
  if (!isValidDniFormat(dni)) {
    throw new Error(DNI_VALIDATION_MESSAGE);
  }
};

const defaultProfileValues = {
  address: "",
  currentLatitude: null,
  currentLongitude: null,
  isAvailable: false,
  workRadiusKm: 10,
  age: null,
  gender: "",
  profilePhotoUrl: "",
  dniPhotoUrl: "",
  dniFrontUrl: "",
  dniBackPhotoUrl: "",
  dniBackUrl: "",
  selfieUrl: "",
  rejectionReason: null,
  bio: "",
  nationality: "",
  role: "client" as UserRole,
  verificationStatus: "pending" as const,
  pushToken: null,
  canHire: true,
  canWork: false,
  canPostJobs: true,
  isIdentityVerified: false,
  kycProvider: null,
  kycSessionId: null,
  kycStatus: "pending" as const,
  kycScore: null,
  isActive: true,
  accountStatus: "active" as const,
  termsAccepted: false,
  termsAcceptedAt: null,
  termsVersion: null,
  deletedAt: null,
  deleteReason: null,
  deleteReasonDetail: null,
  disabled: false,
  blocked: false,
  blockedAt: null,
  verifiedAt: null,
  birthDate: "",
  isAdult: true,
  postalCode: "",
  city: "",
  categories: [] as string[],
  averageRating: 0,
  ratingsCount: 0,
  reviewsCount: 0,
};

const buildInitialProfileData = ({
  id,
  fullName,
  email,
  phone,
  phoneCountryCode,
  countryCode,
  address,
  nationality,
  dni,
  termsAccepted,
  termsAcceptedAt,
  termsVersion,
}: CreateUserProfileInput) => {
  const selectedCountry = detectPhoneCountry(null, phoneCountryCode, countryCode);

  return {
  ...defaultProfileValues,
  id,
  fullName: normalizeString(fullName),
  email: normalizeString(email).toLowerCase(),
  phone: buildPhoneNumber(phone, selectedCountry.dialCode),
  phoneCountryCode: selectedCountry.dialCode,
  phoneLocal: normalizePhoneLocal(phone),
  countryCode: selectedCountry.countryCode,
  address: normalizeString(address),
  nationality: normalizeString(nationality),
  dni: normalizeString(dni),
  dniNormalized: dni ? normalizeDni(dni) : "",
  termsAccepted: termsAccepted === true,
  termsAcceptedAt: termsAccepted === true ? termsAcceptedAt ?? new Date().toISOString() : null,
  termsVersion: termsAccepted === true ? termsVersion ?? "v1.0" : null,
  createdAt: serverTimestamp(),
  updatedAt: serverTimestamp(),
  };
};

const buildPublicProfileData = (profile: {
  id: string;
  fullName?: unknown;
  role?: unknown;
  profilePhotoUrl?: unknown;
  bio?: unknown;
  city?: unknown;
  categories?: unknown;
  averageRating?: unknown;
  ratingsCount?: unknown;
  reviewsCount?: unknown;
}): PublicProfileData => ({
  id: profile.id,
  fullName: typeof profile.fullName === "string" ? normalizeString(profile.fullName) : "",
  role: profile.role === "worker" || profile.role === "admin" ? profile.role : "client",
  profilePhotoUrl: typeof profile.profilePhotoUrl === "string" ? normalizeString(profile.profilePhotoUrl) : "",
  bio: typeof profile.bio === "string" ? normalizeString(profile.bio) : "",
  city: typeof profile.city === "string" ? normalizeString(profile.city) : "",
  categories: Array.isArray(profile.categories)
    ? profile.categories.map((category: unknown) => normalizeJobCategory(String(category)))
    : [],
  averageRating: typeof profile.averageRating === "number" ? profile.averageRating : 0,
  ratingsCount: typeof profile.ratingsCount === "number" ? profile.ratingsCount : 0,
  reviewsCount: typeof profile.reviewsCount === "number" ? profile.reviewsCount : 0,
});

const mapPublicProfile = (snapshot: QueryDocumentSnapshot<DocumentData> | DocumentData, id?: string) => {
  const data = "data" in snapshot ? snapshot.data() : snapshot;

  return {
    ...defaultProfileValues,
    id: id ?? data.id,
    fullName: data.fullName ?? "",
    email: "",
    phone: "",
    nationality: "",
    dni: "",
    address: "",
    role: data.role === "client" || data.role === "worker" || data.role === "admin" ? data.role : "client",
    profilePhotoUrl: data.profilePhotoUrl ?? "",
    bio: data.bio ?? "",
    city: data.city ?? "",
    categories: Array.isArray(data.categories)
      ? data.categories.map((category: unknown) => normalizeJobCategory(String(category)))
      : [],
    averageRating: typeof data.averageRating === "number" ? data.averageRating : 0,
    ratingsCount: typeof data.ratingsCount === "number" ? data.ratingsCount : 0,
    reviewsCount: typeof data.reviewsCount === "number" ? data.reviewsCount : 0,
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? null,
    updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? null,
  } satisfies UserProfile;
};

const buildDniIndexData = (dni: string, userId: string, email: string): DniIndexRecord => ({
  dni: normalizeString(dni),
  dniNormalized: normalizeDni(dni),
  userId,
  email: normalizeString(email).toLowerCase(),
  createdAt: Timestamp.now(),
});

const getReputationByIdentity = async (dniNormalized: string) => {
  if (!dniNormalized) {
    return {
      averageRating: 0,
      reviewsCount: 0,
      ratingsCount: 0,
    };
  }

  const snapshot = await getDocs(query(collection(db, "ratings"), where("toDniNormalized", "==", dniNormalized)));
  const reviews = snapshot.docs
    .map((item) => item.data())
    .filter((item) => typeof item.rating === "number");
  const reviewsCount = reviews.length;
  const averageRating =
    reviewsCount > 0
      ? Number((reviews.reduce((total, review) => total + review.rating, 0) / reviewsCount).toFixed(2))
      : 0;

  return {
    averageRating,
    reviewsCount,
    ratingsCount: reviewsCount,
  };
};

const backfillRatingIdentity = async (userId: string, dniNormalized: string) => {
  if (!dniNormalized) {
    return;
  }

  const snapshot = await getDocs(query(collection(db, "ratings"), where("toUserId", "==", userId)));

  if (snapshot.empty) {
    return;
  }

  const batch = writeBatch(db);

  snapshot.docs.forEach((ratingSnapshot) => {
    batch.set(doc(db, "ratings", ratingSnapshot.id), {
      toDniNormalized: dniNormalized,
      identityKey: dniNormalized,
    }, { merge: true });
  });

  await batch.commit();
};

export const userService = {
  async createInitialProfile({
    id,
    fullName,
    email,
    phone,
    phoneCountryCode,
    countryCode,
    address,
    nationality,
    dni,
    termsAccepted,
    termsAcceptedAt,
    termsVersion,
  }: CreateUserProfileInput) {
    try {
      const dniNormalized = dni ? normalizeDni(dni) : "";
      if (dni && dniNormalized) {
        assertValidDniFormat(dni);
        const existingDniIndex = await this.getDniIndex(dniNormalized);

        if (existingDniIndex?.userId && existingDniIndex.userId !== id) {
          const existingProfile = await this.getProfile(existingDniIndex.userId);

          if (
            existingProfile &&
            existingProfile.accountStatus !== "deleted" &&
            existingProfile.accountStatus !== "deactivated"
          ) {
            throw new Error("Este DNI ya está registrado en otra cuenta.");
          }
        }
      }
      const identityReputation = await getReputationByIdentity(dniNormalized);
      debugLog("userService", "createInitialProfile:start", { id, email });
      const profileData = {
        ...buildInitialProfileData({
          id,
          fullName,
          email,
          phone,
          phoneCountryCode,
          countryCode,
          address,
          nationality,
          dni,
          termsAccepted,
          termsAcceptedAt,
          termsVersion,
        }),
        ...identityReputation,
      };

      try {
        console.log("[REGISTER] writing user document");
        await setDoc(doc(db, "users", id), profileData);
      } catch (error) {
        console.error("[REGISTER] writing user document failed", error);
        throw error;
      }

      try {
        console.log("[REGISTER] writing public profile document");
        await setDoc(doc(db, "publicProfiles", id), {
          ...buildPublicProfileData(profileData),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        console.error("[REGISTER] writing public profile document failed", error);
        throw error;
      }

      if (dni && dniNormalized) {
        try {
          console.log("[REGISTER] writing dniIndex");
          await setDoc(doc(db, "dniIndex", dniNormalized), buildDniIndexData(dni, id, email));
        } catch (error) {
          console.error("[REGISTER] writing dniIndex failed", error);
          throw error;
        }
      }
    } catch (error) {
      debugError("userService", "createInitialProfile:failed", error, { id, email });
      throw error;
    }
  },

  async getDniIndex(dni: string) {
    const normalizedDni = normalizeDni(dni);

    if (!/^\d{7,8}$/.test(normalizedDni)) {
      throw new Error("El DNI debe tener 7 u 8 numeros.");
    }

    try {
      const snapshot = await getDoc(doc(db, "dniIndex", normalizedDni));

      if (!snapshot.exists()) {
        return null;
      }

      const data = snapshot.data();

      return {
        dni: typeof data.dni === "string" ? data.dni : normalizedDni,
        dniNormalized: typeof data.dniNormalized === "string" ? data.dniNormalized : normalizedDni,
        userId: typeof data.userId === "string" ? data.userId : "",
        email: typeof data.email === "string" ? data.email : "",
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt : Timestamp.now(),
      } satisfies DniIndexRecord;
    } catch (error) {
      debugError("userService", "getDniIndex:failed", error, { dni: normalizedDni });
      throw error;
    }
  },

  async createProfileWithDniIndex({ id, fullName, email, phone, nationality, dni }: CreateUserProfileWithDniInput) {
    assertValidDniFormat(dni);
    const normalizedDni = normalizeDni(dni);

    const profileRef = doc(db, "users", id);
    const dniIndexRef = doc(db, "dniIndex", normalizedDni);

    try {
      const existingDniIndex = await getDoc(dniIndexRef);

      if (existingDniIndex.exists()) {
        const existingUserId = existingDniIndex.data().userId;

        if (existingUserId && existingUserId !== id) {
          const existingProfile = await getDoc(doc(db, "users", existingUserId));
          const existingAccountStatus = existingProfile.exists() ? existingProfile.data().accountStatus : null;

          if (existingAccountStatus !== "deleted" && existingAccountStatus !== "deactivated") {
            throw new Error("Este DNI ya está registrado en otra cuenta.");
          }
        }
      }

      const batch: WriteBatch = writeBatch(db);
      const identityReputation = await getReputationByIdentity(normalizedDni);

      batch.set(profileRef, {
        ...buildInitialProfileData({
          id,
          fullName,
          email,
          phone,
          nationality,
          dni,
        }),
        ...identityReputation,
      });
      batch.set(doc(db, "publicProfiles", id), {
        ...buildPublicProfileData({
          ...defaultProfileValues,
          id,
          fullName,
          ...identityReputation,
        }),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(dniIndexRef, buildDniIndexData(dni, id, email), { merge: true });

      await batch.commit();
    } catch (error) {
      debugError("userService", "createProfileWithDniIndex:failed", error, { id, dni: normalizedDni });
      throw error;
    }
  },

  async getProfile(userId: string) {
    try {
      const snapshot = await getDoc(doc(db, "users", userId));

      if (!snapshot.exists()) {
        debugLog("userService", "getProfile:not-found", { userId });
        return null;
      }

      return mapUserProfile(snapshot.data(), snapshot.id);
    } catch (error) {
      debugError("userService", "getProfile:failed", error, { userId });
      throw error;
    }
  },

  async getPublicProfile(userId: string) {
    try {
      const snapshot = await getDoc(doc(db, "publicProfiles", userId));

      if (!snapshot.exists()) {
        debugLog("userService", "getPublicProfile:not-found", { userId });
        return null;
      }

      return mapPublicProfile(snapshot.data(), snapshot.id);
    } catch (error) {
      debugError("userService", "getPublicProfile:failed", error, { userId });
      throw error;
    }
  },

  async publishPublicProfile(profile: UserProfile) {
    try {
      const batch = writeBatch(db);

      batch.set(doc(db, "publicProfiles", profile.id), {
        ...buildPublicProfileData(profile),
        updatedAt: serverTimestamp(),
      }, { merge: true });

      if (profile.dni && profile.email) {
        const dniNormalized = profile.dniNormalized || normalizeDni(profile.dni);

        batch.set(doc(db, "dniIndex", dniNormalized), {
          dni: normalizeString(profile.dni),
          dniNormalized,
          userId: profile.id,
          email: normalizeString(profile.email).toLowerCase(),
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }

      await batch.commit();
    } catch (error) {
      debugError("userService", "publishPublicProfile:failed", error, { userId: profile.id });
      throw error;
    }
  },

  async updateProfile(userId: string, data: UpdateUserProfileInput) {
    assertValidDniFormat(data.dni);
    const normalizedDni = normalizeDni(data.dni);

    const currentProfile = await this.getProfile(userId);

    if (!currentProfile) {
      throw new Error("No se encontro tu perfil.");
    }

    const currentDniNormalized = currentProfile.dniNormalized || normalizeDni(currentProfile.dni);

    if (currentDniNormalized && normalizedDni !== currentDniNormalized) {
      throw new Error("El DNI no se puede cambiar.");
    }

    const existingDniIndex = await this.getDniIndex(normalizedDni);

    if (existingDniIndex?.userId && existingDniIndex.userId !== userId) {
      const existingProfile = await this.getProfile(existingDniIndex.userId);

      if (
        existingProfile &&
        existingProfile.accountStatus !== "deleted" &&
        existingProfile.accountStatus !== "deactivated"
      ) {
        throw new Error("Este DNI ya está registrado en otra cuenta.");
      }
    }

    const normalizedSelfieUrl = data.selfieUrl?.trim() ?? "";
    const normalizedProfilePhotoUrl = data.profilePhotoUrl?.trim() ?? "";
    const isWorkerProfile = currentProfile.role === "worker";
    const street = data.street?.trim() ?? "";
    const streetNumber = data.streetNumber?.trim() ?? "";
    const address = data.address?.trim() || [street, streetNumber].filter(Boolean).join(" ");

    const payload: UpdateUserProfileInput = {
      fullName: data.fullName.trim(),
      phone: buildPhoneNumber(data.phone, detectPhoneCountry(null, data.phoneCountryCode, data.countryCode).dialCode),
      nationality: data.nationality.trim(),
      dni: data.dni.trim(),
      dniNormalized: normalizedDni,
      address,
      street,
      streetNumber,
      birthDate: data.birthDate?.trim() ?? "",
      age: typeof data.age === "number" ? data.age : null,
      gender: data.gender?.trim() ?? "",
      profilePhotoUrl: normalizedProfilePhotoUrl || currentProfile.profilePhotoUrl,
      dniPhotoUrl: data.dniPhotoUrl?.trim() ?? "",
      dniFrontUrl: data.dniFrontUrl?.trim() ?? data.dniPhotoUrl?.trim() ?? "",
      dniBackPhotoUrl: data.dniBackPhotoUrl?.trim() ?? "",
      dniBackUrl: data.dniBackUrl?.trim() ?? data.dniBackPhotoUrl?.trim() ?? "",
      selfieUrl: normalizedSelfieUrl,
      bio: data.bio?.trim() ?? "",
      categories: Array.isArray(data.categories)
        ? data.categories.map((category: unknown) => normalizeJobCategory(String(category)))
        : [],
      postalCode: data.postalCode?.trim() ?? "",
      city: data.city?.trim() ?? "",
    };
    const identityReputation = await getReputationByIdentity(normalizedDni);

    try {
      debugLog("userService", "updateProfile:start", {
        userId,
        categoriesCount: payload.categories.length,
      });
      const nextProfile = {
        ...currentProfile,
        ...payload,
        ...identityReputation,
        role: isWorkerProfile ? "worker" : currentProfile.role ?? "client",
      };
      const batch = writeBatch(db);

      batch.update(doc(db, "users", userId), {
        ...payload,
        phoneCountryCode: detectPhoneCountry(null, data.phoneCountryCode, data.countryCode).dialCode,
        phoneLocal: splitPhoneLocal(payload.phone, data.phoneCountryCode),
        countryCode: detectPhoneCountry(null, data.phoneCountryCode, data.countryCode).countryCode,
        ...identityReputation,
        role: nextProfile.role,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, "dniIndex", normalizedDni), buildDniIndexData(payload.dni, userId, currentProfile.email), { merge: true });
      batch.set(doc(db, "publicProfiles", userId), {
        ...buildPublicProfileData(nextProfile),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      await batch.commit();
      await backfillRatingIdentity(userId, normalizedDni);
      const nextIdentityReputation = await getReputationByIdentity(normalizedDni);

      if (nextIdentityReputation.reviewsCount !== identityReputation.reviewsCount) {
        const reputationPayload = {
          ...nextIdentityReputation,
          updatedAt: serverTimestamp(),
        };
        await updateDoc(doc(db, "users", userId), reputationPayload);
        await setDoc(doc(db, "publicProfiles", userId), reputationPayload, { merge: true });
      }
    } catch (error) {
      debugError("userService", "updateProfile:failed", error, { userId });
      throw error;
    }
  },

  async updateRole(userId: string, role: Exclude<UserRole, "admin">) {
    try {
      await updateDoc(doc(db, "users", userId), {
        role,
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, "publicProfiles", userId), {
        role,
        updatedAt: serverTimestamp(),
      }, { merge: true });
    } catch (error) {
      debugError("userService", "updateRole:failed", error, { userId, role });
      throw error;
    }
  },

  async acceptTerms(userId: string, termsVersion: string) {
    const termsAcceptedAt = new Date().toISOString();

    try {
      await updateDoc(doc(db, "users", userId), {
        termsAccepted: true,
        termsAcceptedAt,
        termsVersion,
        updatedAt: serverTimestamp(),
      });

      return {
        termsAccepted: true,
        termsAcceptedAt,
        termsVersion,
      };
    } catch (error) {
      debugError("userService", "acceptTerms:failed", error, { userId, termsVersion });
      throw error;
    }
  },

  async updateOwnContactInfo({
    fullName,
    phone,
    city,
    address,
    street,
    streetNumber,
    postalCode,
    bio,
    phoneCountryCode,
    countryCode,
  }: {
    fullName?: string;
    phone: string;
    city: string;
    address?: string;
    street?: string;
    streetNumber?: string;
    postalCode?: string;
    bio?: string;
    phoneCountryCode?: string;
    countryCode?: string;
  }) {
    const uid = auth.currentUser?.uid;

    if (!uid) {
      throw new Error("No hay una sesi activa.");
    }

    const selectedCountry = detectPhoneCountry(null, phoneCountryCode, countryCode);
    const normalizedFullName = fullName?.trim();
    const payload = {
      ...(normalizedFullName ? { fullName: normalizedFullName } : {}),
      phone: buildPhoneNumber(phone, selectedCountry.dialCode),
      phoneCountryCode: selectedCountry.dialCode,
      phoneLocal: normalizePhoneLocal(phone),
      countryCode: selectedCountry.countryCode,
      city: city.trim(),
      address: address?.trim() ?? "",
      street: street?.trim() ?? "",
      streetNumber: streetNumber?.trim() ?? "",
      postalCode: postalCode?.trim() ?? "",
      bio: bio?.trim() ?? "",
      updatedAt: serverTimestamp(),
    };

    try {
      await updateDoc(doc(db, "users", uid), payload);
      await setDoc(doc(db, "publicProfiles", uid), {
        ...(normalizedFullName ? { fullName: normalizedFullName } : {}),
        city: payload.city,
        bio: payload.bio,
        updatedAt: serverTimestamp(),
      }, { merge: true });
    } catch (error) {
      debugError("userService", "updateOwnContactInfo:failed", error, { uid });
      throw error;
    }
  },

  async updateOwnBasicProfile({
    firstName,
    lastName,
    phone,
    address,
    street,
    streetNumber,
    dni,
    city,
    postalCode,
    bio,
    phoneCountryCode,
    countryCode,
  }: {
    firstName: string;
    lastName: string;
    phone: string;
    address: string;
    street?: string;
    streetNumber?: string;
    dni: string;
    city: string;
    postalCode?: string;
    bio?: string;
    phoneCountryCode?: string;
    countryCode?: string;
  }) {
    const uid = auth.currentUser?.uid;

    if (!uid) {
      throw new Error("No hay una sesi activa.");
    }

    const currentProfile = await this.getProfile(uid);

    if (!currentProfile) {
      throw new Error("No se encontro tu perfil.");
    }

    if (currentProfile.verificationStatus === "approved" && currentProfile.isIdentityVerified === true) {
      await this.updateOwnContactInfo({ phone, city, address, street, streetNumber, postalCode, bio, phoneCountryCode, countryCode });
      return;
    }

    const normalizedDni = normalizeDni(dni);
    assertValidDniFormat(normalizedDni);

    const existingDniIndex = await this.getDniIndex(normalizedDni);

    if (existingDniIndex?.userId && existingDniIndex.userId !== uid) {
      const existingProfile = await this.getProfile(existingDniIndex.userId);

      if (
        existingProfile &&
        existingProfile.accountStatus !== "deleted" &&
        existingProfile.accountStatus !== "deactivated"
      ) {
        throw new Error("Este DNI ya está registrado en otra cuenta.");
      }
    }

    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
    const identityReputation = await getReputationByIdentity(normalizedDni);
    const selectedCountry = detectPhoneCountry(null, phoneCountryCode, countryCode);
    const userPayload = {
      fullName,
      phone: buildPhoneNumber(phone, selectedCountry.dialCode),
      phoneCountryCode: selectedCountry.dialCode,
      phoneLocal: normalizePhoneLocal(phone),
      countryCode: selectedCountry.countryCode,
      address: address.trim(),
      street: street?.trim() ?? "",
      streetNumber: streetNumber?.trim() ?? "",
      dni: dni.trim(),
      dniNormalized: normalizedDni,
      city: city.trim(),
      postalCode: postalCode?.trim() ?? "",
      bio: bio?.trim() ?? "",
      ...identityReputation,
      updatedAt: serverTimestamp(),
    };

    try {
      const batch = writeBatch(db);

      batch.update(doc(db, "users", uid), userPayload);
      batch.set(doc(db, "publicProfiles", uid), {
        fullName,
        city: userPayload.city,
        bio: userPayload.bio,
        ...identityReputation,
        updatedAt: serverTimestamp(),
      }, { merge: true });
      batch.set(doc(db, "dniIndex", normalizedDni), {
        dni: dni.trim(),
        dniNormalized: normalizedDni,
        userId: uid,
        email: currentProfile.email.trim().toLowerCase(),
        updatedAt: serverTimestamp(),
      }, { merge: true });
      await batch.commit();
      await backfillRatingIdentity(uid, normalizedDni);
    } catch (error) {
      debugError("userService", "updateOwnBasicProfile:failed", error, { uid });
      throw error;
    }
  },

  async markCurrentAccountDeleted({
    deleteReason,
    deleteReasonDetail,
  }: {
    deleteReason: string;
    deleteReasonDetail?: string | null;
  }) {
    const uid = auth.currentUser?.uid;

    if (!uid) {
      throw new Error("No hay una sesi activa.");
    }

    try {
      await updateDoc(doc(db, "users", uid), {
        accountStatus: "deleted",
        isActive: false,
        disabled: true,
        canWork: false,
        canPostJobs: false,
        deleteReason,
        deleteReasonDetail: deleteReasonDetail?.trim() ? deleteReasonDetail.trim() : null,
        deletedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, "publicProfiles", uid), {
        accountStatus: "deleted",
        updatedAt: serverTimestamp(),
      }, { merge: true });
    } catch (error) {
      debugError("userService", "markCurrentAccountDeleted:failed", error, { uid });
      throw error;
    }
  },

  async updatePushToken(userId: string, pushToken: string) {
    try {
      await updateDoc(doc(db, "users", userId), {
        pushToken,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      debugError("userService", "updatePushToken:failed", error, { userId });
      throw error;
    }
  },
};
