import { Image, Platform, StyleProp, StyleSheet, Text, View, ViewStyle } from "react-native";

import { colors } from "@/theme/colors";
import { UserProfile } from "@/types/entities";
import { getInitials } from "@/utils/getInitials";
import { getProfileAvatarUrl } from "@/utils/profileAvatar";

type Props = {
  profile?: Partial<UserProfile> | null;
  name?: string | null;
  size?: number;
  style?: StyleProp<ViewStyle>;
};

export const ProfileAvatar = ({ profile, name, size = 52, style }: Props) => {
  const displayName = name?.trim() || profile?.fullName?.trim() || "";
  const imageUrl = getProfileAvatarUrl(profile);
  const borderRadius = Math.max(14, Math.round(size * 0.32));

  return (
    <View style={[styles.avatar, { width: size, height: size, borderRadius }, style]}>
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} style={styles.image} resizeMode="cover" />
      ) : (
        <Text style={[styles.initials, { fontSize: Math.max(14, Math.round(size * 0.34)) }]}>
          {getInitials(displayName)}
        </Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  avatar: {
    backgroundColor: colors.blueSoft,
    borderWidth: 2,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    shadowColor: "#0B1F44",
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 8,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  initials: {
    color: colors.primaryBlue,
    fontWeight: "900",
    textAlign: "center",
    lineHeight: Platform.OS === "web" ? undefined : 22,
  },
});
