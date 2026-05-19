import { UserProfile } from "@/types/entities";

type AvatarProfile = Pick<
  UserProfile,
  | "profilePhotoUrl"
  | "profilePhotoURL"
  | "photoURL"
  | "verifiedSelfieUrl"
  | "selfieUrl"
  | "avatarSource"
  | "isIdentityVerified"
  | "verificationStatus"
  | "role"
>;

export const getProfileAvatarUrl = (profile?: Partial<AvatarProfile> | null) => {
  const profilePhotoUrl =
    profile?.profilePhotoUrl?.trim() ||
    profile?.profilePhotoURL?.trim() ||
    profile?.photoURL?.trim() ||
    "";
  const verifiedSelfieUrl = profile?.verifiedSelfieUrl?.trim();
  const selfieUrl = profile?.selfieUrl?.trim();
  const isVerifiedWorker =
    profile?.role === "worker" &&
    profile?.verificationStatus === "approved" &&
    profile?.isIdentityVerified === true;

  if (profilePhotoUrl) {
    return profilePhotoUrl;
  }

  if (verifiedSelfieUrl) {
    return verifiedSelfieUrl;
  }

  if (isVerifiedWorker && profile?.avatarSource === "kyc_selfie" && selfieUrl) {
    return selfieUrl;
  }

  return "";
};

export const hasVerifiedIdentityPhoto = (profile?: Partial<AvatarProfile> | null) =>
  profile?.role === "worker" &&
  profile?.verificationStatus === "approved" &&
  profile?.isIdentityVerified === true &&
  profile?.avatarSource === "kyc_selfie" &&
  Boolean(getProfileAvatarUrl(profile));
