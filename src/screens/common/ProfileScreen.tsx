import { useCallback, useEffect, useRef, useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useFocusEffect } from "@react-navigation/native";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { NotificationBell } from "@/components/NotificationBell";
import { ProfileAvatar } from "@/components/common/ProfileAvatar";
import { AppBackground } from "@/components/ui/AppBackground";
import { Button } from "@/components/ui/Button";
import { PremiumDialog } from "@/components/ui/PremiumDialog";
import { useAuth } from "@/hooks/useAuth";
import { ratingService } from "@/services/ratingService";
import {
  COUNTRY_PHONE_CODES,
  CountryPhoneCode,
  DEFAULT_PHONE_COUNTRY,
  detectPhoneCountry,
  splitPhoneLocal,
  userService,
} from "@/services/userService";
import { colors } from "@/theme/colors";
import { darkGlassCard, glassSurface, premiumContainer, webGradientBackground, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Review, UserProfile } from "@/types/entities";
import { SharedProfileNavigationProp } from "@/types/navigation";
import { hasVerifiedIdentityPhoto } from "@/utils/profileAvatar";

const isWeb = Platform.OS === "web";
const findAppModeNavigation = (navigation: SharedProfileNavigationProp) => {
  let parentNavigation = navigation.getParent();

  while (parentNavigation) {
    const routeNames = parentNavigation.getState().routeNames;

    if (routeNames.includes("ClientFlow") || routeNames.includes("WorkerFlow")) {
      return parentNavigation;
    }

    parentNavigation = parentNavigation.getParent();
  }

  return undefined;
};

const deleteReasonOptions = [
  "Ya no uso la app",
  "No encontré changas",
  "Tuve un problema con otro usuario",
  "No me siento conforme con el servicio",
  "Me preocupa la privacidad de mis datos",
  "Otro motivo",
];

const REPUTATION_MOTIVATION_TEXT =
  "Las mejores calificaciones te ayudan a conseguir más changas y generar mayor confianza.";

const splitStreetAddress = (address?: string | null) => {
  const normalized = address?.trim().replace(/\s+/g, " ") ?? "";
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

const buildStreetAddress = (street: string, streetNumber: string) =>
  [street.trim(), streetNumber.trim()].filter(Boolean).join(" ");

export const ProfileScreen = () => {
  const navigation = useNavigation<SharedProfileNavigationProp>();
  const { firebaseUser, profile, logout, isSubmitting, refreshProfile } = useAuth();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [reviewerProfiles, setReviewerProfiles] = useState<Record<string, UserProfile | null>>({});
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [isEditInfoOpen, setIsEditInfoOpen] = useState(false);
  const [editFullName, setEditFullName] = useState("");
  const [editFirstName, setEditFirstName] = useState("");
  const [editLastName, setEditLastName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editPhoneCountry, setEditPhoneCountry] = useState<CountryPhoneCode>(DEFAULT_PHONE_COUNTRY);
  const [isPhoneCountryOpen, setIsPhoneCountryOpen] = useState(false);
  const [editCity, setEditCity] = useState("");
  const [editStreet, setEditStreet] = useState("");
  const [editStreetNumber, setEditStreetNumber] = useState("");
  const [editPostalCode, setEditPostalCode] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editDni, setEditDni] = useState("");
  const [isSavingInfo, setIsSavingInfo] = useState(false);
  const [profileUpdateSuccess, setProfileUpdateSuccess] = useState<string | null>(null);
  const [isDeleteReasonOpen, setIsDeleteReasonOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteReasonDetail, setDeleteReasonDetail] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [showEditHelp, setShowEditHelp] = useState(false);
  const [feedbackDialog, setFeedbackDialog] = useState<string | null>(null);
  const reputationErrorLoggedForUserRef = useRef<string | null>(null);
  const currentUserId = firebaseUser?.uid || profile?.id || null;

  const loadReviews = useCallback(async (userId: string, dniNormalized?: string) => {
    setReviewsLoading(true);

    try {
      setReviewsError(null);
      const nextReviews = await ratingService.listReceived(userId, dniNormalized);
      setReviews((currentReviews) => {
        const currentKey = currentReviews.map((review) => review.id).join("|");
        const nextKey = nextReviews.map((review) => review.id).join("|");
        return currentKey === nextKey ? currentReviews : nextReviews;
      });
    } catch (error) {
      if (reputationErrorLoggedForUserRef.current !== userId) {
        reputationErrorLoggedForUserRef.current = userId;
        console.warn("[QCHANGA:profile:reputation:failed]", error instanceof Error ? error.message : error);
      }
      setReviews([]);
      setReviewsError("No se pudo cargar la reputación.");
    } finally {
      setReviewsLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    if (!currentUserId) {
      setReviews([]);
      setReviewsLoading(false);
      return () => {
        mounted = false;
      };
    }

    const loadCurrentUserReviews = async () => {
      setReviewsLoading(true);

      try {
        setReviewsError(null);
        const nextReviews = await ratingService.listReceived(currentUserId);

        if (!mounted) {
          return;
        }

        setReviews((currentReviews) => {
          const currentKey = currentReviews.map((review) => review.id).join("|");
          const nextKey = nextReviews.map((review) => review.id).join("|");
          return currentKey === nextKey ? currentReviews : nextReviews;
        });
      } catch (error) {
        if (mounted) {
          console.error("[PROFILE_REVIEWS_LOAD_FAILED]", error);
          setReviews([]);
          setReviewsError("No se pudo cargar la reputación.");
        }
      } finally {
        if (mounted) {
          setReviewsLoading(false);
        }
      }
    };

    void loadCurrentUserReviews();

    return () => {
      mounted = false;
    };
  }, [currentUserId]);

  useFocusEffect(
    useCallback(() => {
      const appModeNavigation = findAppModeNavigation(navigation);
      appModeNavigation?.setOptions({ headerShown: false });

      return () => {
        appModeNavigation?.setOptions({
          headerShown: false,
        });
      };
    }, [navigation, profile?.role]),
  );

  const navigateToModeSelection = () => {
    const appModeNavigation = findAppModeNavigation(navigation);

    if (!appModeNavigation) {
      if (navigation.canGoBack()) {
        navigation.goBack();
      }
      return;
    }

    appModeNavigation.reset({
      index: 0,
      routes: [{ name: "ModeSelection" }],
    });
  };

  const handleEditInformationPress = () => {
    openEditInfo();
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      return;
    }
  };

  const navigateToSupport = () => {
    navigation.navigate("Support");
  };

  const openEditInfo = () => {
    const nameParts = profile?.fullName?.trim().split(/\s+/).filter(Boolean) ?? [];
    const addressParts = {
      street: profile?.street?.trim() || splitStreetAddress(profile?.address).street,
      streetNumber: profile?.streetNumber?.trim() || splitStreetAddress(profile?.address).streetNumber,
    };
    setEditFullName(profile?.fullName?.trim() ?? "");
    setEditFirstName(nameParts[0] ?? "");
    setEditLastName(nameParts.slice(1).join(" "));
    const nextPhoneCountry = detectPhoneCountry(profile?.phone, profile?.phoneCountryCode, profile?.countryCode);
    setEditPhoneCountry(nextPhoneCountry);
    setEditPhone(splitPhoneLocal(profile?.phone, nextPhoneCountry.dialCode));
    setEditCity(profile?.city ?? "");
    setEditStreet(addressParts.street);
    setEditStreetNumber(addressParts.streetNumber);
    setEditPostalCode(profile?.postalCode ?? "");
    setEditBio(profile?.bio ?? "");
    setEditDni(profile?.dni ?? "");
    setProfileUpdateSuccess(null);
    setIsEditInfoOpen(true);
  };

  const handleSaveInfo = async () => {
    setIsSavingInfo(true);
    setProfileUpdateSuccess(null);

    try {
      if (!firebaseUser?.uid) {
        throw new Error("No hay una sesión activa.");
      }

      if (isIdentityLocked) {
        const address = buildStreetAddress(editStreet, editStreetNumber);
        await userService.updateOwnContactInfo({
          fullName: editFullName,
          phone: editPhone,
          phoneCountryCode: editPhoneCountry.dialCode,
          countryCode: editPhoneCountry.countryCode,
          city: editCity,
          address,
          street: editStreet,
          streetNumber: editStreetNumber,
          postalCode: editPostalCode,
          bio: editBio,
        });
      } else {
        const normalizedFullName = editFullName.trim();
        const nameParts = normalizedFullName.split(/\s+/).filter(Boolean);
        const firstName = nameParts[0] ?? editFirstName;
        const lastName = nameParts.slice(1).join(" ") || editLastName;
        const address = buildStreetAddress(editStreet, editStreetNumber);
        await userService.updateOwnBasicProfile({
          firstName,
          lastName,
          phone: editPhone,
          phoneCountryCode: editPhoneCountry.dialCode,
          countryCode: editPhoneCountry.countryCode,
          address,
          street: editStreet,
          streetNumber: editStreetNumber,
          dni: editDni,
          city: editCity,
          postalCode: editPostalCode,
          bio: editBio,
        });
      }
      await refreshProfile(firebaseUser.uid);
      setIsEditInfoOpen(false);
      setProfileUpdateSuccess("Cambios guardados.");
    } catch (error) {
      console.error("[QCHANGA:profile:update:failed]", error);
      setFeedbackDialog("No se pudieron guardar los cambios. Intenta nuevamente.");
    } finally {
      setIsSavingInfo(false);
    }
  };

  const openDeleteAccount = () => {
    setDeleteReason("");
    setDeleteReasonDetail("");
    setIsDeleteConfirmOpen(false);
    setIsDeleteReasonOpen(true);
  };

  const handleContinueDelete = () => {
    if (!deleteReason) {
      return;
    }

    setIsDeleteReasonOpen(false);
    setIsDeleteConfirmOpen(true);
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deleteReason) {
      return;
    }

    setIsDeletingAccount(true);

    try {
      await userService.markCurrentAccountDeleted({
        deleteReason,
        deleteReasonDetail: deleteReason === "Otro motivo" ? deleteReasonDetail : null,
      });
      setIsDeleteConfirmOpen(false);
      await logout();
    } catch (error) {
      console.error("[QCHANGA:account:delete:failed]", error);
      setFeedbackDialog("No se pudo eliminar la cuenta. Intenta nuevamente.");
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const displayName =
    profile?.fullName ||
    (profile as { name?: string } | null)?.name ||
    firebaseUser?.displayName ||
    "";
  const displayPhone =
    profile?.phone?.trim() ||
    [profile?.phoneCountryCode, profile?.phoneLocal].filter(Boolean).join(" ").trim() ||
    "";
  const isOwnProfile = Boolean(profile?.id && firebaseUser?.uid && profile.id === firebaseUser.uid);
  const zoneLabel = profile?.city?.trim() || "Zona no cargada";
  const isVerifiedAccount = profile?.verificationStatus === "approved" && profile?.isIdentityVerified === true;
  const hasVerifiedPhoto = hasVerifiedIdentityPhoto(profile);
  const isIdentityLocked =
    profile?.role === "worker" ||
    profile?.verificationStatus === "approved" ||
    profile?.isIdentityVerified === true;
  const maskedDni = profile?.dni ? profile.dni.replace(/\d(?=\d{4})/g, "*") : undefined;
  const verificationStatusLabel =
    profile?.verificationStatus === "approved"
      ? "approved"
      : profile?.verificationStatus === "rejected"
        ? "rejected"
        : "pending";
  const hasReputationError = Boolean(reviewsError);
  const loadedReviewsCount = reviews.length;
  const loadedAverageRating =
    loadedReviewsCount > 0
      ? reviews.reduce((total, review) => total + review.rating, 0) / loadedReviewsCount
      : null;
  const profileReviewsCount = profile?.reviewsCount ?? profile?.ratingsCount ?? 0;
  const resolvedReviewsCount = loadedReviewsCount > 0 ? loadedReviewsCount : profileReviewsCount;
  const resolvedAverageRating =
    loadedAverageRating !== null
      ? loadedAverageRating
      : typeof profile?.averageRating === "number"
        ? profile.averageRating
        : null;
  const ratingLabel =
    !hasReputationError && resolvedAverageRating !== null && resolvedReviewsCount > 0
      ? `${resolvedAverageRating.toFixed(1)} / 5`
      : "Sin calificaciones";
  const reviewsCountLabel = hasReputationError ? "0" : String(resolvedReviewsCount);
  const latestReviews = [...reviews]
    .filter((review) => review.comment?.trim())
    .sort((left, right) => String(right.createdAt ?? "").localeCompare(String(left.createdAt ?? "")))
    .slice(0, 3);
  useEffect(() => {
    let mounted = true;
    const missingReviewerIds = latestReviews
      .map((review) => review.fromUserId)
      .filter((reviewerId) => reviewerId && typeof reviewerProfiles[reviewerId] === "undefined");

    if (missingReviewerIds.length === 0) {
      return () => {
        mounted = false;
      };
    }

    void Promise.all(
      Array.from(new Set(missingReviewerIds)).map(async (reviewerId) => {
        try {
          const reviewerProfile = await userService.getPublicProfile(reviewerId);
          return [reviewerId, reviewerProfile] as const;
        } catch {
          return [reviewerId, null] as const;
        }
      }),
    ).then((loadedProfiles) => {
      if (!mounted) {
        return;
      }

      setReviewerProfiles((current) => ({
        ...current,
        ...Object.fromEntries(loadedProfiles),
      }));
    });

    return () => {
      mounted = false;
    };
  }, [latestReviews, reviewerProfiles]);
  const editInfoModal = (
    <Modal transparent visible={isEditInfoOpen} animationType="fade" onRequestClose={() => setIsEditInfoOpen(false)}>
      <Pressable style={styles.editModalBackdrop} onPress={() => setIsEditInfoOpen(false)}>
        <Pressable style={styles.editModalCard} onPress={(event) => event.stopPropagation()}>
          <ScrollView contentContainerStyle={styles.editModalScrollContent} showsVerticalScrollIndicator>
            <View style={styles.editModalHeader}>
              <Text style={styles.webSectionTitle}>Editar información</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Ayuda sobre información verificada"
                onPress={() => setShowEditHelp((current) => !current)}
                style={({ pressed }) => [styles.editHelpButton, showEditHelp && styles.editHelpButtonActive, pressed && styles.webPressed]}
              >
                <Text style={styles.editHelpButtonText}>?</Text>
              </Pressable>
            </View>
            {showEditHelp ? (
              <View style={styles.inlineHelpBox}>
                <Text style={styles.inlineHelpText}>
                  Podés modificar tu nombre visible, teléfono, zona de changas, dirección aproximada, código postal y experiencia/descripción.
                  {"\n\n"}
                  Los datos utilizados para verificar tu identidad, como DNI, fecha de nacimiento, nacionalidad, selfie y fotos del DNI, no pueden modificarse desde la app por seguridad.
                  {"\n\n"}
                  Si necesitás corregir algún dato de identidad verificada, comunicate con soporte.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setShowEditHelp(false)}
                  style={({ pressed }) => [styles.inlineHelpHideButton, pressed && styles.webPressed]}
                >
                  <Text style={styles.inlineHelpHideText}>Ocultar ayuda</Text>
                </Pressable>
              </View>
            ) : null}
            <Text style={styles.editModalInfoText}>
              Por seguridad, los datos de identidad verificada no pueden modificarse desde la app.
            </Text>
            <View style={styles.editField}>
              <Text style={styles.rowLabel}>Nombre completo</Text>
              <TextInput value={editFullName} onChangeText={setEditFullName} style={styles.editInput} />
            </View>
            {!isIdentityLocked ? (
              <>
                <LockedProfileField label="Email" value={profile?.email} />
                <View style={styles.editField}>
                  <Text style={styles.rowLabel}>DNI</Text>
                  <TextInput value={editDni} onChangeText={setEditDni} keyboardType="numeric" style={styles.editInput} />
                </View>
              </>
            ) : null}
            <View style={styles.editField}>
              <Text style={styles.rowLabel}>Teléfono</Text>
                <View style={styles.editPhoneRow}>
                <Pressable style={styles.editPhonePrefix} onPress={() => setIsPhoneCountryOpen(true)}>
                  <Text style={styles.editPhonePrefixText}>{editPhoneCountry.flag} {editPhoneCountry.dialCode}</Text>
                </Pressable>
                <TextInput
                  value={editPhone}
                  onChangeText={(nextValue) => setEditPhone(nextValue.replace(/\D/g, ""))}
                  keyboardType="phone-pad"
                  style={[styles.editInput, styles.editPhoneInput]}
                />
              </View>
            </View>
            <View style={styles.editField}>
              <Text style={styles.rowLabel}>Zona de changas</Text>
              <TextInput value={editCity} onChangeText={setEditCity} style={styles.editInput} />
            </View>
            <View style={styles.editField}>
              <Text style={styles.rowLabel}>Dirección aproximada</Text>
              <View style={styles.editAddressRow}>
                <View style={styles.editStreetField}>
                  <TextInput
                    value={editStreet}
                    onChangeText={setEditStreet}
                    placeholder="Ej: Calle 6"
                    style={styles.editInput}
                  />
                </View>
                <View style={styles.editStreetNumberField}>
                  <TextInput
                    value={editStreetNumber}
                    onChangeText={setEditStreetNumber}
                    placeholder="676"
                    keyboardType="numeric"
                    style={styles.editInput}
                  />
                </View>
              </View>
            </View>
            <View style={styles.editField}>
              <Text style={styles.rowLabel}>Código postal</Text>
              <TextInput
                value={editPostalCode}
                onChangeText={(nextValue) => setEditPostalCode(nextValue.replace(/\D/g, "").slice(0, 8))}
                keyboardType="numeric"
                style={styles.editInput}
              />
            </View>
            {profile?.role === "worker" || profile?.bio ? (
              <View style={styles.editField}>
                <Text style={styles.rowLabel}>Experiencia / descripción</Text>
                <TextInput
                  value={editBio}
                  onChangeText={setEditBio}
                  multiline
                  style={[styles.editInput, styles.editBioInput]}
                />
              </View>
            ) : null}
            <View style={styles.editModalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsEditInfoOpen(false)}
                disabled={isSavingInfo}
                style={({ pressed }) => [styles.editSecondaryButton, pressed && styles.webPressed]}
              >
                <Text style={styles.editSecondaryButtonText}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleSaveInfo()}
                disabled={isSavingInfo}
                style={({ pressed }) => [styles.editPrimaryButton, pressed && styles.webPressed]}
              >
                <Text style={styles.editPrimaryButtonText}>{isSavingInfo ? "Guardando..." : "Guardar cambios"}</Text>
              </Pressable>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
  const phoneCountryModal = (
    <Modal transparent visible={isPhoneCountryOpen} animationType="fade" onRequestClose={() => setIsPhoneCountryOpen(false)}>
      <Pressable style={styles.editModalBackdrop} onPress={() => setIsPhoneCountryOpen(false)}>
        <Pressable style={styles.countryModalCard} onPress={(event) => event.stopPropagation()}>
          <Text style={styles.deleteModalTitle}>Seleccionar país</Text>
          <ScrollView>
            {COUNTRY_PHONE_CODES.map((country) => (
              <Pressable
                key={country.countryCode}
                style={styles.countryOption}
                onPress={() => {
                  setEditPhoneCountry(country);
                  setIsPhoneCountryOpen(false);
                }}
              >
                <Text style={styles.countryOptionText}>{country.flag} {country.name}</Text>
                <Text style={styles.countryDialText}>{country.dialCode}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Button title="Cancelar" variant="secondary" onPress={() => setIsPhoneCountryOpen(false)} />
        </Pressable>
      </Pressable>
    </Modal>
  );
  const accountDeleteModals = (
    <>
      <Modal transparent visible={isDeleteReasonOpen} animationType="fade" onRequestClose={() => setIsDeleteReasonOpen(false)}>
        <Pressable style={styles.editModalBackdrop} onPress={() => setIsDeleteReasonOpen(false)}>
          <Pressable style={styles.editModalCard} onPress={(event) => event.stopPropagation()}>
            <Text style={styles.deleteModalTitle}>Eliminar cuenta</Text>
            <Text style={styles.deleteModalText}>Antes de continuar, contanos por qué querés eliminar tu cuenta.</Text>
            <View style={styles.deleteReasonsList}>
              {deleteReasonOptions.map((reason) => {
                const selected = deleteReason === reason;

                return (
                  <Pressable
                    key={reason}
                    accessibilityRole="button"
                    onPress={() => setDeleteReason(reason)}
                    style={({ pressed }) => [
                      styles.deleteReasonOption,
                      selected && styles.deleteReasonOptionSelected,
                      pressed && styles.webPressed,
                    ]}
                  >
                    <Text style={[styles.deleteReasonText, selected && styles.deleteReasonTextSelected]}>{reason}</Text>
                  </Pressable>
                );
              })}
            </View>
            {deleteReason === "Otro motivo" ? (
              <TextInput
                value={deleteReasonDetail}
                onChangeText={setDeleteReasonDetail}
                multiline
                style={[styles.editInput, styles.deleteReasonInput]}
              />
            ) : null}
            <View style={styles.editModalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setIsDeleteReasonOpen(false)}
                style={({ pressed }) => [styles.editSecondaryButton, pressed && styles.webPressed]}
              >
                <Text style={styles.editSecondaryButtonText}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={handleContinueDelete}
                disabled={!deleteReason}
                style={({ pressed }) => [
                  styles.editPrimaryButton,
                  !deleteReason && styles.disabledButton,
                  pressed && styles.webPressed,
                ]}
              >
                <Text style={styles.editPrimaryButtonText}>Continuar</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal transparent visible={isDeleteConfirmOpen} animationType="fade" onRequestClose={() => setIsDeleteConfirmOpen(false)}>
        <Pressable style={styles.editModalBackdrop} onPress={() => setIsDeleteConfirmOpen(false)}>
          <Pressable style={styles.editModalCard} onPress={(event) => event.stopPropagation()}>
            <Text style={styles.deleteModalTitle}>Confirmar eliminación</Text>
            <Text style={styles.deleteModalText}>
              Tu cuenta será desactivada. Tu reputación, calificaciones e historial necesario para seguridad de la
              comunidad podrán conservarse.
            </Text>
            <View style={styles.editModalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setIsDeleteConfirmOpen(false);
                  setIsDeleteReasonOpen(true);
                }}
                disabled={isDeletingAccount}
                style={({ pressed }) => [styles.editSecondaryButton, pressed && styles.webPressed]}
              >
                <MaterialCommunityIcons name="chevron-left" size={28} color={colors.primary} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleConfirmDeleteAccount()}
                disabled={isDeletingAccount}
                style={({ pressed }) => [styles.deleteConfirmButton, pressed && styles.webPressed]}
              >
                <Text style={styles.deleteConfirmButtonText}>Eliminar cuenta</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
  const feedbackDialogModal = (
    <PremiumDialog
      visible={feedbackDialog !== null}
      title="No pudimos completar la accion"
      message={feedbackDialog ?? ""}
      confirmLabel="Entendido"
      onClose={() => setFeedbackDialog(null)}
    />
  );
  const logoutConfirmDialog = (
    <PremiumDialog
      visible={isLogoutConfirmOpen}
      title="Cerrar sesión"
      message="¿Querés cerrar sesión?"
      confirmLabel="Confirmar"
      cancelLabel="Cancelar"
      onClose={() => setIsLogoutConfirmOpen(false)}
      onConfirm={() => void handleLogout()}
    />
  );
  if (isWeb) {
    return (
      <SafeAreaView style={styles.webSafeArea}>
        <AppBackground />
        <ScrollView style={styles.webScroll} contentContainerStyle={styles.webContainer}>
          <View style={[styles.webHero, webPremiumShadow]}>
            <View style={styles.webHeroTitleRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Volver"
                onPress={navigateToModeSelection}
                style={({ pressed }) => [styles.backTextButton, pressed && styles.webPressed]}
              >
                <MaterialCommunityIcons name="chevron-left" size={30} color={colors.primary} />
              </Pressable>
              <Text style={styles.webTitle}>Perfil</Text>
              {profile ? <NotificationBell /> : null}
            </View>
            <Text style={styles.webSubtitle}>Gestioná tu información pública, reputación y accesos de cuenta.</Text>
          </View>

          <View style={[styles.webCard, styles.webProfileCard]}>
            <View style={styles.webProfileInfo}>
              <ProfileAvatar profile={profile} name={displayName} size={isWeb ? 64 : 58} />
              <View style={styles.webProfileText}>
                <Text style={styles.webName}>{profile?.fullName || "Sin nombre cargado"}</Text>
                <Text style={styles.webProfileMeta}>{zoneLabel}</Text>
                {hasVerifiedPhoto ? <Text style={styles.verifiedPhotoLabel}>Foto verificada por identidad</Text> : null}
              </View>
            </View>
          </View>

          <View style={styles.webColumns}>
            <View style={[styles.webCard, styles.webReputationCard]}>
              <View style={styles.reputationHeader}>
                <Text style={styles.webSectionTitle}>Reputación</Text>
                <View style={styles.reputationAccentPill}>
                  <Text style={styles.reputationAccentText}>{REPUTATION_MOTIVATION_TEXT}</Text>
                </View>
              </View>
              <Text style={styles.ratingBig}>{ratingLabel}</Text>
              <View style={styles.webStarsRow}>
                {["1", "2", "3", "4", "5"].map((item) => (
                  <MaterialCommunityIcons key={item} name="star" size={20} color={colors.accent} />
                ))}
              </View>
              <View style={styles.darkStatRow}>
                <Text style={styles.darkStatLabel}>Reseñas recibidas</Text>
                <Text style={styles.darkStatValue}>{reviewsCountLabel}</Text>
              </View>
              {reviewsLoading ? <Text style={styles.meta}>Cargando reseñas...</Text> : null}
              {hasReputationError ? (
                <Text style={styles.meta}>Reputación no disponible en este momento.</Text>
              ) : null}
              {!reviewsLoading && !hasReputationError && latestReviews.length === 0 ? (
                <Text style={styles.meta}>
                  {resolvedReviewsCount > 0
                    ? `${resolvedReviewsCount} ${resolvedReviewsCount === 1 ? "reseña recibida" : "reseñas recibidas"}`
                    : "Todavía no recibiste reseñas."}
                </Text>
              ) : null}
              {!reviewsLoading && !hasReputationError && latestReviews.length > 0 ? (
                <View style={styles.reviewList}>
                  {latestReviews.map((review) => (
                    <ReviewPreview key={review.id} review={review} reviewerProfile={reviewerProfiles[review.fromUserId]} />
                  ))}
                </View>
              ) : null}
            </View>

            <View style={styles.webRightColumn}>
              <View style={styles.webCard}>
                <View style={styles.webCardHeaderRow}>
                  <Text style={styles.webSectionTitle}>Información pública</Text>
                  <Pressable
                    accessibilityRole="button"
                    onPress={handleEditInformationPress}
                    style={({ pressed }) => [styles.webEditButton, pressed && styles.webPressed]}
                  >
                    <Text style={styles.webEditButtonText}>Editar información</Text>
                  </Pressable>
                </View>
                {profileUpdateSuccess ? <Text style={styles.success}>{profileUpdateSuccess}</Text> : null}
                <ProfileRow label="Nombre" value={displayName} />
                <ProfileRow label="Zona" value={zoneLabel} />
                <ProfileRow label="Teléfono" value={displayPhone} />
                <ProfileRow
                  label="Calificación"
                  value={ratingLabel}
                />
                {profile?.bio ? <ProfileRow label="Descripción" value={profile.bio} /> : null}
              </View>
            </View>
          </View>
          <View style={styles.accountSection}>
            <Pressable
              accessibilityRole="button"
              onPress={navigateToSupport}
              style={({ pressed }) => [styles.accountActionItem, pressed && styles.webPressed]}
            >
              <Text style={styles.accountActionText}>Ir a Soporte</Text>
              <MaterialCommunityIcons name="chevron-right" size={24} color={colors.mutedText} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setIsLogoutConfirmOpen(true)}
              disabled={isSubmitting}
              style={({ pressed }) => [
                styles.accountActionItem,
                isSubmitting && styles.disabledButton,
                pressed && styles.webPressed,
              ]}
            >
              <Text style={styles.accountActionText}>{isSubmitting ? "Cerrando sesión..." : "Cerrar sesión"}</Text>
              <MaterialCommunityIcons name="chevron-right" size={24} color={colors.mutedText} />
            </Pressable>
          </View>
        </ScrollView>
        {editInfoModal}
        {phoneCountryModal}
        {accountDeleteModals}
        {logoutConfirmDialog}
        {feedbackDialogModal}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.mobileSafeArea}>
      <AppBackground />
      <ScrollView contentContainerStyle={styles.mobileContainer}>
        <View style={styles.mobileHero}>
          <View style={styles.mobileTitleRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Volver"
              onPress={navigateToModeSelection}
              style={({ pressed }) => [styles.backTextButton, pressed && styles.webPressed]}
            >
              <MaterialCommunityIcons name="chevron-left" size={30} color={colors.primary} />
            </Pressable>
            <Text style={styles.mobileTitle}>Perfil</Text>
            {profile ? <NotificationBell /> : null}
          </View>
          <Text style={styles.mobileSubtitle}>Gestioná tu información pública, reputación y accesos de cuenta.</Text>
        </View>

      <View style={[styles.mobileCard, styles.mobileProfileCard]}>
        <View style={styles.header}>
          <ProfileAvatar profile={profile} name={displayName} size={58} />
          <View style={styles.headerContent}>
            <Text style={styles.name}>{profile?.fullName || "Sin nombre cargado"}</Text>
            <Text style={styles.meta}>{zoneLabel}</Text>
            {hasVerifiedPhoto ? <Text style={styles.verifiedPhotoLabel}>Foto verificada por identidad</Text> : null}
          </View>
        </View>
      </View>

      <View style={styles.mobileInfoRow}>
        <View style={[styles.mobileCard, styles.mobileCompactCard, styles.mobileInfoCard]}>
          <View style={styles.mobileReputationHeader}>
            <Text style={styles.sectionTitle}>Reputación</Text>
            <View style={styles.reputationAccentPill}>
              <Text style={styles.reputationAccentText}>{REPUTATION_MOTIVATION_TEXT}</Text>
            </View>
          </View>
          <Text style={styles.ratingBig}>{ratingLabel}</Text>
          <View style={styles.webStarsRow}>
            {["1", "2", "3", "4", "5"].map((item) => (
              <MaterialCommunityIcons key={item} name="star" size={18} color={colors.accent} />
            ))}
          </View>
          <ProfileRow label="Reseñas recibidas" value={reviewsCountLabel} />
          {reviewsLoading ? <Text style={styles.meta}>Cargando reseñas...</Text> : null}
          {hasReputationError ? <Text style={styles.meta}>Reputación no disponible.</Text> : null}
          {!reviewsLoading && !hasReputationError && latestReviews.length === 0 ? (
            <Text style={styles.meta}>
              {resolvedReviewsCount > 0
                ? `${resolvedReviewsCount} ${resolvedReviewsCount === 1 ? "reseña recibida" : "reseñas recibidas"}`
                : "Todavía no recibiste reseñas."}
            </Text>
          ) : null}
          {!reviewsLoading && !hasReputationError && latestReviews.length > 0 ? (
            <View style={styles.reviewList}>
              {latestReviews.map((review) => (
                <ReviewPreview key={review.id} review={review} reviewerProfile={reviewerProfiles[review.fromUserId]} />
              ))}
            </View>
          ) : null}
        </View>

        <View style={[styles.mobileCard, styles.mobileCompactCard, styles.mobileInfoCard]}>
          <View style={styles.mobileCardHeaderRow}>
            <Text style={styles.sectionTitle}>Información pública</Text>
            <Pressable
              accessibilityRole="button"
              onPress={handleEditInformationPress}
              style={({ pressed }) => [styles.webEditButton, pressed && styles.webPressed]}
            >
              <Text style={styles.webEditButtonText}>Editar</Text>
            </Pressable>
          </View>
          <ProfileRow label="Nombre" value={displayName} />
          <ProfileRow label="Zona" value={zoneLabel} />
          <ProfileRow label="Teléfono" value={displayPhone} />
          <ProfileRow
            label="Calificación"
            value={ratingLabel}
          />
          {profile?.bio ? <ProfileRow label="Descripción" value={profile.bio} /> : null}
        </View>
      </View>
      <View style={styles.accountSection}>
        <Pressable
          accessibilityRole="button"
          onPress={navigateToSupport}
          style={({ pressed }) => [styles.accountActionItem, pressed && styles.webPressed]}
        >
          <Text style={styles.accountActionText}>Ir a Soporte</Text>
          <MaterialCommunityIcons name="chevron-right" size={24} color={colors.mutedText} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setIsLogoutConfirmOpen(true)}
          disabled={isSubmitting}
          style={({ pressed }) => [
            styles.accountActionItem,
            isSubmitting && styles.disabledButton,
            pressed && styles.webPressed,
          ]}
        >
          <Text style={styles.accountActionText}>{isSubmitting ? "Cerrando sesión..." : "Cerrar sesión"}</Text>
          <MaterialCommunityIcons name="chevron-right" size={24} color={colors.mutedText} />
        </Pressable>
      </View>
      </ScrollView>
      {editInfoModal}
      {phoneCountryModal}
      {accountDeleteModals}
      {logoutConfirmDialog}
      {feedbackDialogModal}
    </SafeAreaView>
  );
};

const ProfileRow = ({ label, value }: { label: string; value?: string }) => {
  const shouldHideValue = !value || value.trim().length === 0 || /^https?:\/\//i.test(value.trim());

  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{shouldHideValue ? "Sin dato" : value}</Text>
    </View>
  );
};

const ReviewPreview = ({ review, reviewerProfile }: { review: Review; reviewerProfile?: UserProfile | null }) => {
  const reviewerLabel = reviewerProfile?.fullName?.trim() || (review.reviewerRole === "client" ? "Solicitante" : "Changero");
  const comment = review.comment.trim();

  return (
    <View style={styles.reviewPreview}>
      <View style={styles.reviewPreviewHeader}>
        <ProfileAvatar profile={reviewerProfile} name={reviewerLabel} size={36} />
        <View style={styles.reviewPreviewTitleBlock}>
          <Text style={styles.reviewReviewer}>{reviewerLabel}</Text>
          <View style={styles.reviewStarsRow}>
            {["1", "2", "3", "4", "5"].map((item, index) => (
              <MaterialCommunityIcons
                key={item}
                name="star"
                size={15}
                color={index < Math.round(review.rating) ? colors.accent : "rgba(148,163,184,0.35)"}
              />
            ))}
          </View>
        </View>
        <Text style={styles.reviewRating}>{review.rating.toFixed(1)}</Text>
      </View>
      {comment ? <Text style={styles.reviewComment} numberOfLines={3}>{comment}</Text> : null}
    </View>
  );
};

const LockedProfileField = ({ label, value }: { label: string; value?: string }) => {
  const shouldHideValue = !value || value.trim().length === 0 || /^https?:\/\//i.test(value.trim());

  return (
    <View style={styles.lockedField}>
      <View style={styles.lockedFieldHeader}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.lockedHint}>No editable</Text>
      </View>
      <Text style={styles.lockedFieldValue}>{shouldHideValue ? "Sin dato" : value}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  mobileSafeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  globalOrangeGlow: {
    position: "absolute",
    top: -90,
    right: -80,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "rgba(255,140,0,0.18)",
  },
  globalVioletGlow: {
    position: "absolute",
    top: 130,
    left: -110,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: "rgba(109,74,255,0.14)",
  },
  globalBlueGlow: {
    position: "absolute",
    bottom: -120,
    right: -100,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: "rgba(37,99,255,0.12)",
  },
  mobileContainer: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    paddingBottom: 16,
    gap: 9,
  },
  mobileTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  mobileHero: {
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 3,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.90)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.26,
    shadowRadius: 38,
    shadowOffset: {
      width: 0,
      height: 14,
    },
    elevation: 14,
  },
  mobileTitle: {
    flex: 1,
    fontSize: 26,
    lineHeight: 31,
    fontWeight: "800",
    color: colors.primary,
  },
  mobileSubtitle: {
    ...secondaryItalic,
    maxWidth: 620,
    color: "rgba(7,26,70,0.62)",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
  },
  mobileCard: {
    borderRadius: 18,
    paddingVertical: 11,
    paddingHorizontal: 12,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1.5,
    borderColor: "rgba(91,61,245,0.28)",
    gap: 8,
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.36,
    shadowRadius: 52,
    shadowOffset: {
      width: 0,
      height: 22,
    },
    elevation: 20,
  },
  mobileProfileCard: {
    minHeight: 74,
    justifyContent: "center",
  },
  mobileInfoRow: {
    flexDirection: "column",
    gap: 9,
  },
  mobileInfoCard: {
    width: "100%",
  },
  mobileCompactCard: {
    overflow: "hidden",
  },
  mobileCardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  webSafeArea: {
    flex: 1,
    backgroundColor: colors.background,
    overflow: "hidden",
    ...webGradientBackground,
  },
  webScroll: {
    backgroundColor: "transparent",
  },
  webContainer: {
    ...premiumContainer,
    maxWidth: 940,
    width: "100%",
    alignSelf: "center",
    paddingHorizontal: 26,
    paddingVertical: 12,
    paddingBottom: 22,
    gap: 10,
    overflow: "hidden",
  },
  webHeroTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  backTextButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.10)",
    alignSelf: "flex-start",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 8,
  },
  webTitle: {
    flex: 1,
    color: colors.primary,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: "800",
  },
  webHero: {
    minHeight: 92,
    borderRadius: 22,
    paddingHorizontal: 20,
    paddingVertical: 14,
    justifyContent: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.90)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.26,
    shadowRadius: 38,
    shadowOffset: {
      width: 0,
      height: 16,
    },
    elevation: 14,
  },
  webSubtitle: {
    ...secondaryItalic,
    maxWidth: 720,
    color: "rgba(7,26,70,0.62)",
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "600",
  },
  webCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1.5,
    borderColor: "rgba(91,61,245,0.28)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.38,
    shadowRadius: 56,
    shadowOffset: {
      width: 0,
      height: 24,
    },
    elevation: 22,
    ...webPremiumShadow,
    gap: 8,
  },
  webCompactCard: {
    maxHeight: 240,
    overflow: "hidden",
  },
  webProfileCard: {
    minHeight: 82,
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 16,
    overflow: "hidden",
    justifyContent: "center",
  },
  webProfileInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    zIndex: 1,
  },
  webProfileText: {
    flex: 1,
    gap: 4,
  },
  webName: {
    color: colors.primary,
    fontWeight: "800",
    fontSize: 23,
    lineHeight: 28,
  },
  webProfileMeta: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  webColumns: {
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "stretch",
    gap: 10,
  },
  webRightColumn: {
    flex: 1,
    minWidth: 300,
    flexBasis: 0,
  },
  webReputationCard: {
    minWidth: 300,
    flexBasis: 0,
    flexGrow: 1,
    borderTopWidth: 4,
    backgroundColor: "rgba(255,255,255,0.92)",
    ...darkGlassCard,
    borderTopColor: colors.accent,
  },
  webActivityCard: {
    minHeight: 72,
    marginTop: 0,
  },
  webSectionTitle: {
    color: colors.primary,
    fontWeight: "800",
    fontSize: 17,
    lineHeight: 22,
    marginBottom: 0,
  },
  reputationHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  mobileReputationHeader: {
    gap: 6,
  },
  reputationAccentPill: {
    flexShrink: 1,
    maxWidth: 360,
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: colors.orangeSoft,
    borderWidth: 1,
    borderColor: "rgba(255,140,0,0.20)",
  },
  reputationAccentText: {
    color: colors.accent,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "800",
  },
  ratingBig: {
    color: colors.primary,
    fontSize: 26,
    lineHeight: 31,
    fontWeight: "900",
  },
  darkStatRow: {
    borderRadius: 12,
    padding: 9,
    backgroundColor: colors.blueSoft,
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.10)",
    gap: 4,
  },
  darkStatLabel: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 12,
    fontWeight: "800",
  },
  darkStatValue: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: "900",
  },
  webStarsRow: {
    flexDirection: "row",
    gap: 3,
    marginBottom: 0,
  },
  webStar: {
    color: "#CBD5E1",
    fontSize: 18,
    lineHeight: 22,
  },
  webCardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  webEditButton: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.blueSoft,
    borderWidth: 1,
    borderColor: "rgba(10,46,107,0.12)",
  },
  webEditButtonText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: "800",
  },
  webPressed: {
    opacity: 0.82,
  },
  editModalBackdrop: {
    flex: 1,
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(6,26,61,0.22)",
  },
  editModalCard: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "85%",
    borderRadius: 30,
    padding: 22,
    backgroundColor: "#F6E7D2",
    borderWidth: 1,
    borderColor: "rgba(255,145,0,0.28)",
    gap: 14,
    shadowColor: "#C77718",
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: {
      width: 0,
      height: 18,
    },
    elevation: 14,
    ...glassSurface,
    ...webPremiumShadow,
    boxShadow: "0 20px 46px rgba(199,119,24,0.16), 0 10px 24px rgba(15,23,42,0.08), inset 0 0 42px rgba(255,255,255,0.34), inset 0 -26px 46px rgba(239,214,178,0.46)",
  },
  countryModalCard: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "80%",
    borderRadius: 30,
    padding: 22,
    backgroundColor: "#F6E7D2",
    borderWidth: 1,
    borderColor: "rgba(255,145,0,0.28)",
    gap: 12,
    shadowColor: "#C77718",
    shadowOpacity: 0.18,
    shadowRadius: 30,
    shadowOffset: {
      width: 0,
      height: 18,
    },
    elevation: 14,
    ...glassSurface,
    ...webPremiumShadow,
    boxShadow: "0 20px 46px rgba(199,119,24,0.16), 0 10px 24px rgba(15,23,42,0.08), inset 0 0 42px rgba(255,255,255,0.34), inset 0 -26px 46px rgba(239,214,178,0.46)",
  },
  countryOption: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "rgba(77,124,255,0.18)",
  },
  countryOptionText: {
    color: colors.text,
    fontWeight: "600",
  },
  countryDialText: {
    color: colors.primary,
    fontWeight: "800",
  },
  editModalScrollContent: {
    gap: 14,
    paddingBottom: 24,
  },
  editModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  editHelpButton: {
    marginRight: 12,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: "rgba(255,255,255,0.86)",
    position: "relative",
    zIndex: 10,
  },
  editHelpButtonText: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: "900",
    lineHeight: 20,
  },
  editHelpButtonActive: {
    borderColor: colors.accent,
    backgroundColor: "rgba(255,140,0,0.16)",
  },
  inlineHelpBox: {
    borderWidth: 1,
    borderColor: "#FFB84D",
    borderRadius: 12,
    padding: 12,
    backgroundColor: "rgba(255,140,0,0.12)",
    gap: 10,
  },
  inlineHelpText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 19,
  },
  inlineHelpHideButton: {
    alignSelf: "flex-start",
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  inlineHelpHideText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: "900",
  },
  editModalInfoText: {
    color: colors.mutedText,
    fontSize: 14,
    fontWeight: "600",
    lineHeight: 20,
  },
  editField: {
    gap: 6,
  },
  lockedFieldsGrid: {
    gap: 8,
  },
  lockedField: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "rgba(77,124,255,0.12)",
    borderWidth: 1,
    borderColor: "rgba(77,124,255,0.20)",
    gap: 4,
  },
  lockedFieldHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  lockedHint: {
    color: colors.mutedText,
    fontSize: 11,
    fontWeight: "700",
  },
  accountSection: {
    marginTop: 0,
    gap: 8,
  },
  accountActionItem: {
    minHeight: 48,
    borderRadius: 14,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.10)",
    shadowColor: "#0B1F44",
    shadowOpacity: 0.16,
    shadowRadius: 24,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 6,
    ...webPremiumShadow,
  },
  accountActionText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: "800",
    lineHeight: 18,
  },
  lockedFieldValue: {
    color: colors.text,
    fontWeight: "600",
  },
  editInput: {
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.12)",
    paddingHorizontal: 12,
    color: "#10231F",
    backgroundColor: "rgba(255,255,255,0.86)",
  },
  editAddressRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "flex-start",
  },
  editStreetField: {
    flexGrow: 1,
    flexBasis: "72%",
    minWidth: 190,
  },
  editStreetNumberField: {
    flexGrow: 1,
    flexBasis: "22%",
    minWidth: 82,
  },
  editBioInput: {
    minHeight: 96,
    paddingTop: 12,
    textAlignVertical: "top",
  },
  editPhoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  editPhonePrefix: {
    minHeight: 46,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.12)",
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.86)",
  },
  editPhonePrefixText: {
    color: colors.text,
    fontWeight: "800",
  },
  editPhoneInput: {
    flex: 1,
  },
  editModalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
  editSecondaryButton: {
    minHeight: 44,
    borderRadius: 16,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(91,61,245,0.24)",
  },
  editSecondaryButtonText: {
    color: "#64748B",
    fontWeight: "800",
  },
  editPrimaryButton: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
  },
  editPrimaryButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  deleteAccountSection: {
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(229,57,53,0.20)",
  },
  deleteAccountButton: {
    alignSelf: "flex-start",
    minHeight: 42,
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: colors.danger,
  },
  deleteAccountText: {
    color: colors.danger,
    fontSize: 14,
    fontWeight: "500",
    lineHeight: 20,
  },
  deleteModalTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: "800",
    lineHeight: 26,
  },
  deleteModalText: {
    color: colors.mutedText,
    lineHeight: 21,
  },
  deleteReasonsList: {
    gap: 8,
  },
  deleteReasonOption: {
    minHeight: 40,
    borderRadius: 12,
    paddingHorizontal: 12,
    alignItems: "flex-start",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.86)",
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.12)",
  },
  deleteReasonOptionSelected: {
    borderColor: colors.danger,
    backgroundColor: "rgba(229,57,53,0.16)",
  },
  deleteReasonText: {
    color: colors.text,
    fontWeight: "600",
  },
  deleteReasonTextSelected: {
    color: colors.danger,
  },
  deleteReasonInput: {
    minHeight: 86,
    textAlignVertical: "top",
    paddingVertical: 10,
  },
  deleteConfirmButton: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.danger,
  },
  deleteConfirmButtonText: {
    color: "#FFFFFF",
    fontWeight: "800",
  },
  disabledButton: {
    opacity: 0.5,
  },
  header: {
    flexDirection: "row",
    gap: spacing.sm,
    alignItems: "center",
  },
  avatarCircle: {
    width: isWeb ? 58 : 52,
    height: isWeb ? 58 : 52,
    borderRadius: isWeb ? 29 : 26,
    backgroundColor: "rgba(30,94,255,0.26)",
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
  avatarText: {
    color: colors.primaryBlue,
    fontSize: isWeb ? 21 : 19,
    fontWeight: "900",
    textAlign: "center",
  },
  headerContent: {
    flex: 1,
    gap: 2,
  },
  name: {
    color: colors.text,
    fontWeight: "800",
    fontSize: 19,
    lineHeight: 23,
  },
  meta: {
    ...secondaryItalic,
    color: "#4B5563",
    fontWeight: "600",
    fontSize: 13,
    lineHeight: 17,
  },
  error: {
    color: colors.danger,
  },
  success: {
    color: colors.success,
    fontWeight: "700",
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "800",
    marginBottom: 2,
  },
  row: {
    gap: 2,
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderRadius: 11,
    backgroundColor: "rgba(248,250,255,0.84)",
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.08)",
  },
  rowLabel: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 11,
    fontWeight: "800",
  },
  rowValue: {
    color: colors.primary,
    fontWeight: "800",
    fontSize: 13,
    lineHeight: 17,
  },
  reviewList: {
    gap: 7,
    marginTop: 0,
  },
  reviewPreview: {
    borderRadius: 14,
    padding: 9,
    gap: 6,
    backgroundColor: "rgba(248,250,255,0.88)",
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.08)",
  },
  reviewPreviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  reviewAvatar: {
    width: 28,
    height: 28,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.orangeSoft,
    borderWidth: 1,
    borderColor: "rgba(255,140,0,0.18)",
  },
  reviewAvatarText: {
    color: colors.accent,
    fontWeight: "900",
  },
  reviewPreviewTitleBlock: {
    flex: 1,
    gap: 2,
  },
  reviewReviewer: {
    color: colors.primary,
    fontWeight: "900",
  },
  reviewStarsRow: {
    flexDirection: "row",
    gap: 2,
  },
  reviewRating: {
    color: colors.primary,
    fontWeight: "900",
  },
  reviewComment: {
    ...secondaryItalic,
    color: colors.text,
    fontWeight: "600",
    fontSize: 13,
    lineHeight: 17,
  },
  verifiedPhotoLabel: {
    color: colors.primaryBlue,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
  },
  reviewItem: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.xs,
    gap: 2,
  },
});




