import { UserProfile } from "@/types/entities";

const hasValue = (value?: string | null) => Boolean(value && value.trim().length > 0);

export const isProfileComplete = (profile?: UserProfile | null) => {
  if (!profile) {
    return false;
  }

  return (
    hasValue(profile.fullName) &&
    hasValue(profile.dni) &&
    hasValue(profile.phone) &&
    hasValue(profile.dniPhotoUrl) &&
    hasValue(profile.dniBackPhotoUrl) &&
    hasValue(profile.selfieUrl)
  );
};
