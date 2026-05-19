import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import TextRecognition from "@react-native-ml-kit/text-recognition";

import { getCategoryLabel, JOB_CATEGORIES } from "@/constants/categories";
import { FormTextField } from "@/components/forms/FormTextField";
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { storageService } from "@/services/storageService";
import {
  COUNTRY_PHONE_CODES,
  CountryPhoneCode,
  DEFAULT_PHONE_COUNTRY,
  detectPhoneCountry,
  splitPhoneLocal,
  UpdateUserProfileInput,
  userService,
} from "@/services/userService";
import { colors } from "@/theme/colors";
import { glassSurface, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { SharedEditProfileNavigationProp } from "@/types/navigation";
import { profileSchema, ProfileFormValues } from "@/validation/profile.schemas";

const genderOptions = [
  { label: "Femenino", value: "femenino" },
  { label: "Masculino", value: "masculino" },
  { label: "No binario", value: "no_binario" },
  { label: "Prefiero no decir", value: "prefiero_no_decir" },
] as const;

const imageMediaTypes: ImagePicker.MediaType[] = ["images"];
const DEV_ALLOW_DNI_UPLOAD_WITHOUT_OCR = __DEV__;
const invalidDniImageMessage = "La imagen no parece un DNI. Sacá una foto clara del documento.";
const invalidDniOcrMessage = "La imagen no parece ser un DNI válido";
const unavailableDniOcrMessage = "La validación de DNI no está disponible en esta versión.";
const dniOcrKeywords = ["REPUBLICA ARGENTINA", "DOCUMENTO NACIONAL DE IDENTIDAD", "DNI"];

const postalCodeCityFallback: Record<string, string> = {
    "7107": "Santa Teresita",
    "7105": "San Clemente del Tuyú",
    "7106": "Las Toninas",
    "7111": "Mar de Ajó",
    "7113": "San Bernardo",
    "7112": "Costa Azul",
    "7108": "Mar del Tuyú",
    "7109": "Costa del Este",
    "7116": "Aguas Verdes",
    "7167": "Pinamar",
    "7165": "Villa Gesell",
    "7600": "Mar del Plata",
};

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

async function resolveCityFromPostalCode(postalCode: string): Promise<string> {
  const normalized = postalCode.replace(/\D/g, "").trim();

  if (normalized.length < 4) {
    return "";
  }

  const url =
    "https://nominatim.openstreetmap.org/search?" +
    `postalcode=${encodeURIComponent(normalized)}` +
    `&country=${encodeURIComponent("Argentina")}` +
    "&format=json" +
    "&addressdetails=1" +
    "&limit=1";

  try {
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      return postalCodeCityFallback[normalized] ?? "";
    }

    const data = await response.json();

    if (!Array.isArray(data) || data.length === 0) {
      return postalCodeCityFallback[normalized] ?? "";
    }

    const address = data[0]?.address ?? {};
    const resolvedCity =
      address.city ||
      address.town ||
      address.village ||
      address.municipality ||
      address.county ||
      "";

    return resolvedCity || postalCodeCityFallback[normalized] || "";
  } catch {
    return postalCodeCityFallback[normalized] ?? "";
  }
}

const normalizeOcrText = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();

const validateDniImage = (asset: ImagePicker.ImagePickerAsset) => {
  const { width, height } = asset;
  const aspectRatio = width && height ? width / height : null;

  if (__DEV__) {
    console.warn("[QCHANGA:dev] DNI image validation skipped", {
      width,
      height,
      aspectRatio,
    });
    return;
  }

  if (!width || !height) {
    throw new Error(invalidDniImageMessage);
  }

  const productionAspectRatio = width / height;
  const looksLikeHorizontalDocument = width > height && productionAspectRatio >= 1.3 && productionAspectRatio <= 2.2;

  if (width <= 800 || !looksLikeHorizontalDocument) {
    throw new Error(invalidDniImageMessage);
  }
};

const isOcrUnavailableError = (error: unknown) =>
  error instanceof Error &&
  (error.message.includes("doesn't seem to be linked") ||
    error.message.includes("not using Expo managed workflow") ||
    error.message.includes("NativeModule") ||
    error.message.includes("TextRecognition"));

const validateDniText = async (asset: ImagePicker.ImagePickerAsset) => {
  if (!asset.uri) {
    throw new Error(invalidDniOcrMessage);
  }

  try {
    const result = await TextRecognition.recognize(asset.uri);
    const normalizedText = normalizeOcrText(result.text ?? "");
    const hasDniKeyword = dniOcrKeywords.some((keyword) => normalizedText.includes(keyword));

    console.log("DNI OCR TEXT:", result.text);
    console.log("DNI OCR VALID:", hasDniKeyword);

    if (!hasDniKeyword) {
      throw new Error(invalidDniOcrMessage);
    }
  } catch (error) {
    console.log("DNI OCR ERROR", error);

    if (error instanceof Error && error.message === invalidDniOcrMessage) {
      throw error;
    }

    if (isOcrUnavailableError(error)) {
      if (DEV_ALLOW_DNI_UPLOAD_WITHOUT_OCR) {
        console.warn("[QCHANGA:dev] DNI OCR no disponible en Expo Go; subida permitida solo en desarrollo");
        return;
      }

      throw new Error(unavailableDniOcrMessage);
    }

    throw new Error(invalidDniOcrMessage);
  }
};

export const EditProfileScreen = () => {
  const navigation = useNavigation<SharedEditProfileNavigationProp>();
  const { profile, refreshProfile } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingDniPhoto, setIsUploadingDniPhoto] = useState(false);
  const [isUploadingSelfie, setIsUploadingSelfie] = useState(false);
  const [dniPhotoUploadProgress, setDniPhotoUploadProgress] = useState<number | null>(null);
  const [selfieUploadProgress, setSelfieUploadProgress] = useState<number | null>(null);
  const [selectedPhoneCountry, setSelectedPhoneCountry] = useState<CountryPhoneCode>(DEFAULT_PHONE_COUNTRY);
  const [isPhoneCountryOpen, setIsPhoneCountryOpen] = useState(false);
  const [postalCode, setPostalCode] = useState("");
  const [city, setCity] = useState("");
  const [isResolvingCity, setIsResolvingCity] = useState(false);
  const [cityLookupError, setCityLookupError] = useState("");
  const [isCityManuallyEdited, setIsCityManuallyEdited] = useState(false);

  const resolver = useMemo(() => zodResolver(profileSchema), []);

  const {
    control,
    handleSubmit,
    watch,
    reset,
    setValue,
    formState: { errors },
  } = useForm<ProfileFormValues>({
    resolver,
    defaultValues: {
      fullName: "",
      phone: "",
      nationality: "",
      dni: "",
      address: "",
      street: "",
      streetNumber: "",
      postalCode: "",
      city: "",
      birthDate: "",
      age: 18,
      gender: "prefiero_no_decir",
      profilePhotoUrl: "",
      dniPhotoUrl: "",
      dniBackPhotoUrl: "",
      selfieUrl: "",
      bio: "",
      categories: [],
    },
  });

  const selectedCategories = watch("categories");
  const dniPhotoUrl = watch("dniPhotoUrl");
  const dniBackPhotoUrl = watch("dniBackPhotoUrl");
  const selfieUrl = watch("selfieUrl");
  const isWorkerProfile = profile?.role === "worker";
  const isIdentityLocked =
    profile?.role === "worker" ||
    profile?.verificationStatus === "approved" ||
    profile?.isIdentityVerified === true;

  useEffect(() => {
    if (!profile) {
      return;
    }

    const addressParts = {
      street: profile.street?.trim() || splitStreetAddress(profile.address).street,
      streetNumber: profile.streetNumber?.trim() || splitStreetAddress(profile.address).streetNumber,
    };

    reset({
      fullName: profile.fullName,
      phone: splitPhoneLocal(profile.phone, profile.phoneCountryCode),
      nationality: profile.nationality,
      dni: profile.dni,
      address: buildStreetAddress(addressParts.street, addressParts.streetNumber),
      street: addressParts.street,
      streetNumber: addressParts.streetNumber,
      postalCode: profile.postalCode ?? "",
      city: profile.city ?? "",
      birthDate: profile.birthDate ?? "",
      age: profile.age ?? 18,
      gender:
        profile.gender === "femenino" ||
        profile.gender === "masculino" ||
        profile.gender === "no_binario" ||
        profile.gender === "prefiero_no_decir"
          ? profile.gender
          : "prefiero_no_decir",
      profilePhotoUrl: profile.profilePhotoUrl,
      dniPhotoUrl: profile.dniPhotoUrl,
      dniBackPhotoUrl: profile.dniBackPhotoUrl,
      selfieUrl: profile.selfieUrl,
      bio: profile.bio,
      categories: profile.categories,
    });
    setPostalCode(profile.postalCode ?? "");
    setCity(profile.city ?? "");
    setCityLookupError("");
    setIsCityManuallyEdited(false);
    setSelectedPhoneCountry(detectPhoneCountry(profile.phone, profile.phoneCountryCode, profile.countryCode));
  }, [profile, reset]);

  useEffect(() => {
    if (isCityManuallyEdited) {
      setIsResolvingCity(false);
      return;
    }

    if (postalCode.length < 4) {
      setIsResolvingCity(false);
      setCityLookupError("");
      setCity("");
      setValue("city", "", { shouldDirty: true, shouldValidate: true });

      return;
    }

    let isActive = true;

    const timeoutId = setTimeout(() => {
      setIsResolvingCity(true);
      setCityLookupError("");

      void resolveCityFromPostalCode(postalCode)
        .then((resolvedCity) => {
          if (!isActive) {
            return;
          }

          setCity(resolvedCity);
          setValue("city", resolvedCity, { shouldDirty: true, shouldValidate: true });

          if (!resolvedCity) {
            setCityLookupError("No pudimos detectar la ciudad. Podés escribirla manualmente.");
          }
        })
        .catch(() => {
          if (!isActive) {
            return;
          }

          setCityLookupError("No pudimos detectar la ciudad. Podés escribirla manualmente.");
        })
        .finally(() => {
          if (isActive) {
            setIsResolvingCity(false);
          }
        });
    }, 650);

    return () => {
      isActive = false;
      clearTimeout(timeoutId);
    };
  }, [isCityManuallyEdited, postalCode, setValue]);

  const handlePostalCodeChange = (value: string) => {
    const normalized = value.replace(/\D/g, "").slice(0, 8);
    setPostalCode(normalized);
    setValue("postalCode", normalized, { shouldDirty: true, shouldValidate: true });
    setCityLookupError("");
    setIsCityManuallyEdited(false);
  };

  const handleCityChange = (nextCity: string) => {
    setIsCityManuallyEdited(true);
    setCity(nextCity);
    setValue("city", nextCity, { shouldDirty: true, shouldValidate: true });
  };

  const toggleCategory = (category: ProfileFormValues["categories"][number]) => {
    const exists = selectedCategories.includes(category);
    const nextCategories = exists
      ? selectedCategories.filter((item) => item !== category)
      : [...selectedCategories, category];

    setValue("categories", nextCategories, { shouldValidate: true });
  };

  const uploadProfileImage = async (
    asset: ImagePicker.ImagePickerAsset,
    kind: "dni" | "dni-back" | "selfie",
  ) => {
    if (isIdentityLocked) {
      throw new Error("Por seguridad, los datos de identidad verificada no pueden modificarse desde la app.");
    }

    if (!profile?.id) {
      throw new Error("No se encontro un perfil activo para subir la imagen.");
    }

    const setProgress = kind === "dni" || kind === "dni-back" ? setDniPhotoUploadProgress : setSelfieUploadProgress;
    setProgress(0);

    const downloadUrl = await storageService.uploadProfileImage({
      userId: profile.id,
      asset,
      kind,
      onProgress: setProgress,
    });

    const fieldName =
      kind === "dni"
          ? "dniPhotoUrl"
          : kind === "dni-back"
            ? "dniBackPhotoUrl"
            : "selfieUrl";

    setValue(fieldName, downloadUrl, {
      shouldDirty: true,
      shouldValidate: true,
    });

    if (kind === "selfie") {
      setValue("profilePhotoUrl", downloadUrl, {
        shouldDirty: true,
        shouldValidate: true,
      });
    }

    console.log("EditProfile:image-url:set", {
      kind,
      field: fieldName,
      url: downloadUrl,
    });
  };

  const handlePickDniPhoto = async () => {
    console.log("CLICK SUBIR DNI");
    setSubmitError(null);
    setIsUploadingDniPhoto(true);

    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();

      if (!permission.granted) {
        throw new Error("Necesitamos permiso de cámara para tomar la foto del DNI.");
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: imageMediaTypes,
        allowsEditing: false,
        quality: 0.7,
        base64: false,
      });

      console.log("RESULT PICKER", result);

      if (result.canceled) {
        console.log("PICKER CANCELADO");
        return;
      }

      if (!result.assets || result.assets.length === 0) {
        console.log("SIN ASSETS");
        return;
      }

      const asset = result.assets[0];

      console.log("ASSET", asset);
      console.log("URI SELECCIONADA", asset.uri);

      if (!asset.uri) {
        throw new Error("La foto del DNI no tiene una URI valida.");
      }

      console.log("image:uri", asset.uri);
      console.log("image:asset", asset);
      console.log("EditProfile:image-picker:dni-photo", {
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
      });
      validateDniImage(asset);
      await validateDniText(asset);
      console.log("ANTES DE UPLOAD");
      await uploadProfileImage(asset, "dni");
      console.log("DESPUES DE UPLOAD");
    } catch (error) {
      console.log("ERROR SUBIR DNI", error);
      setSubmitError(error instanceof Error ? error.message : "No se pudo subir la foto del DNI.");
    } finally {
      setIsUploadingDniPhoto(false);
      setDniPhotoUploadProgress(null);
    }
  };

  const handlePickDniBackPhoto = async () => {
    setSubmitError(null);
    setIsUploadingDniPhoto(true);

    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();

      if (!permission.granted) {
        throw new Error("Necesitamos permiso de cámara para tomar la foto del dorso del DNI.");
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: imageMediaTypes,
        allowsEditing: false,
        quality: 0.7,
        base64: false,
      });

      if (!result.canceled && result.assets?.length > 0) {
        const asset = result.assets[0];

        if (!asset.uri) {
          throw new Error("La foto del dorso del DNI no tiene una URI valida.");
        }

        validateDniImage(asset);
        await uploadProfileImage(asset, "dni-back");
      }
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo subir el dorso del DNI.");
    } finally {
      setIsUploadingDniPhoto(false);
      setDniPhotoUploadProgress(null);
    }
  };

  const handleTakeSelfie = async () => {
    setSubmitError(null);
    setIsUploadingSelfie(true);

    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();

      if (!permission.granted) {
        throw new Error("Necesitamos permiso de camara para tomar la selfie.");
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: imageMediaTypes,
        allowsEditing: false,
        quality: 0.7,
        base64: false,
        cameraType: ImagePicker.CameraType.front,
      });

      if (!result.canceled && result.assets?.length > 0) {
        const asset = result.assets[0];

        if (!asset.uri) {
          throw new Error("La selfie no tiene una URI valida.");
        }

        console.log("image:uri", asset.uri);
        console.log("image:asset", asset);
        console.log("EditProfile:image-picker:selfie", {
          uri: asset.uri,
          width: asset.width,
          height: asset.height,
        });
        await uploadProfileImage(asset, "selfie");
      }
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo subir la selfie.");
    } finally {
      setIsUploadingSelfie(false);
      setSelfieUploadProgress(null);
    }
  };

  const onSubmit = async (values: ProfileFormValues) => {
    if (!profile) {
      setSubmitError("No se encontro un perfil activo para editar.");
      return;
    }

    setSubmitError(null);
    setIsSaving(true);

    try {
      const normalizedCategories = Array.from(new Set(values.categories)).filter(Boolean);
      const normalizedSelfieUrl = values.selfieUrl?.trim() ?? "";
      const fullAddress = buildStreetAddress(values.street, values.streetNumber);

      const payload: UpdateUserProfileInput = {
        fullName: isIdentityLocked ? profile.fullName : values.fullName.trim(),
        phone: values.phone.trim(),
        phoneCountryCode: selectedPhoneCountry.dialCode,
        countryCode: selectedPhoneCountry.countryCode,
        nationality: isIdentityLocked ? profile.nationality : values.nationality?.trim() ?? "",
        dni: isIdentityLocked ? profile.dni : values.dni,
        address: fullAddress,
        street: values.street.trim(),
        streetNumber: values.streetNumber.trim(),
        postalCode: values.postalCode.trim(),
        city: values.city.trim(),
        birthDate: isIdentityLocked ? profile.birthDate ?? "" : values.birthDate?.trim() ?? "",
        age: isIdentityLocked ? profile.age : Number(values.age),
        gender: isIdentityLocked ? profile.gender : values.gender,
        profilePhotoUrl: isIdentityLocked ? profile.profilePhotoUrl : normalizedSelfieUrl,
        dniPhotoUrl: isIdentityLocked ? profile.dniPhotoUrl : values.dniPhotoUrl?.trim() ?? "",
        dniFrontUrl: isIdentityLocked ? profile.dniFrontUrl ?? profile.dniPhotoUrl : values.dniPhotoUrl?.trim() ?? "",
        dniBackPhotoUrl: isIdentityLocked ? profile.dniBackPhotoUrl : values.dniBackPhotoUrl?.trim() ?? "",
        dniBackUrl: isIdentityLocked ? profile.dniBackUrl ?? profile.dniBackPhotoUrl : values.dniBackPhotoUrl?.trim() ?? "",
        selfieUrl: isIdentityLocked ? profile.selfieUrl : normalizedSelfieUrl,
        bio: values.bio?.trim() ?? "",
        categories: isIdentityLocked ? profile.categories : normalizedCategories,
      };

      await userService.updateProfile(profile.id, payload);

      await refreshProfile(profile.id);
      navigation.goBack();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo guardar el perfil.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Screen
      title="Editar perfil"
      subtitle={
        isIdentityLocked
          ? "Por seguridad, los datos de identidad verificada no pueden modificarse desde la app."
          : "Actualiza los datos basicos de tu cuenta."
      }
      contentMaxWidth={860}
    >
      {!isIdentityLocked ? <FormTextField control={control} name="fullName" label="Nombre completo" /> : null}
      <Controller
        control={control}
        name="phone"
        render={({ field: { value, onChange }, fieldState: { error } }) => (
          <View style={styles.block}>
            <Text style={styles.label}>Teléfono</Text>
            <View style={styles.phoneRow}>
              <Pressable style={styles.phonePrefix} onPress={() => setIsPhoneCountryOpen(true)}>
                <Text style={styles.phonePrefixText}>{selectedPhoneCountry.flag} {selectedPhoneCountry.dialCode}</Text>
              </Pressable>
              <TextInput
                value={value}
                onChangeText={(nextValue) => onChange(nextValue.replace(/\D/g, ""))}
                keyboardType="numeric"
                style={styles.phoneInput}
              />
            </View>
            {error ? <Text style={styles.error}>{error.message}</Text> : null}
          </View>
        )}
      />
      <View style={styles.block}>
        <Text style={styles.label}>Direccion</Text>
        <View style={styles.addressRow}>
          <Controller
            control={control}
            name="street"
            render={({ field: { value, onChange, onBlur }, fieldState: { error } }) => (
              <View style={styles.addressStreetField}>
                <TextInput
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="Calle"
                  style={styles.textInput}
                />
                {error ? <Text style={styles.error}>{error.message}</Text> : null}
              </View>
            )}
          />
          <Controller
            control={control}
            name="streetNumber"
            render={({ field: { value, onChange, onBlur }, fieldState: { error } }) => (
              <View style={styles.addressNumberField}>
                <TextInput
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="Numero"
                  keyboardType="numeric"
                  style={styles.textInput}
                />
                {error ? <Text style={styles.error}>{error.message}</Text> : null}
              </View>
            )}
          />
        </View>
      </View>
      {!isIdentityLocked ? <FormTextField control={control} name="dni" label="DNI" keyboardType="numeric" /> : null}
      <Controller
        control={control}
        name="postalCode"
        render={({ fieldState: { error } }) => (
          <View style={styles.block}>
            <Text style={styles.label}>Código postal</Text>
            <TextInput
              value={postalCode}
              onChangeText={handlePostalCodeChange}
              keyboardType="numeric"
              style={styles.textInput}
            />
            {error ? <Text style={styles.error}>{error.message}</Text> : null}
            {isResolvingCity ? <Text style={styles.helperText}>Buscando ciudad...</Text> : null}
          </View>
        )}
      />
      <Controller
        control={control}
        name="city"
        render={({ fieldState: { error } }) => (
          <View style={styles.block}>
            <Text style={styles.label}>Ciudad</Text>
            <TextInput
              value={city}
              onChangeText={handleCityChange}
              style={styles.textInput}
            />
            {error ? <Text style={styles.error}>{error.message}</Text> : null}
            {cityLookupError ? <Text style={styles.helperText}>{cityLookupError}</Text> : null}
          </View>
        )}
      />

      {!isIdentityLocked ? <View style={styles.block}>
        <Text style={styles.label}>Foto frente del DNI</Text>
        {dniPhotoUrl ? <Image source={{ uri: dniPhotoUrl }} style={styles.previewImage} /> : null}
        <Button
          title={isUploadingDniPhoto ? "Subiendo frente..." : "Seleccionar frente del DNI"}
          variant="secondary"
          onPress={() => void handlePickDniPhoto()}
          disabled={isUploadingDniPhoto || isSaving}
        />
        {dniPhotoUploadProgress !== null ? (
          <Text style={styles.helperText}>Subiendo DNI: {dniPhotoUploadProgress}%</Text>
        ) : null}
        {errors.dniPhotoUrl ? <Text style={styles.error}>{errors.dniPhotoUrl.message}</Text> : null}
      </View> : null}

      {!isIdentityLocked ? <View style={styles.block}>
        <Text style={styles.label}>Foto dorso del DNI</Text>
        {dniBackPhotoUrl ? <Image source={{ uri: dniBackPhotoUrl }} style={styles.previewImage} /> : null}
        <Button
          title={isUploadingDniPhoto ? "Subiendo dorso..." : "Seleccionar dorso del DNI"}
          variant="secondary"
          onPress={() => void handlePickDniBackPhoto()}
          disabled={isUploadingDniPhoto || isSaving}
        />
        {errors.dniBackPhotoUrl ? <Text style={styles.error}>{errors.dniBackPhotoUrl.message}</Text> : null}
      </View> : null}

      {!isIdentityLocked ? <View style={styles.block}>
        <Text style={styles.label}>Foto selfie</Text>
        {selfieUrl ? <Image source={{ uri: selfieUrl }} style={styles.previewImage} /> : null}
        <Button
          title={isUploadingSelfie ? "Subiendo selfie..." : "Seleccionar selfie"}
          variant="secondary"
          onPress={() => void handleTakeSelfie()}
          disabled={isUploadingSelfie || isSaving}
        />
        {selfieUploadProgress !== null ? (
          <Text style={styles.helperText}>Subiendo selfie: {selfieUploadProgress}%</Text>
        ) : null}
        {errors.selfieUrl ? <Text style={styles.error}>{errors.selfieUrl.message}</Text> : null}
      </View> : null}

      {isIdentityLocked && profile.avatarSource === "kyc_selfie" ? (
        <View style={styles.block}>
          <Text style={styles.label}>Foto de perfil</Text>
          <Text style={styles.helperText}>Foto verificada por identidad</Text>
          <Text style={styles.helperText}>
            Para cambiarla necesitás pasar nuevamente por verificación o contactar a soporte.
          </Text>
        </View>
      ) : null}

      {isWorkerProfile && !isIdentityLocked ? <Controller
        control={control}
        name="gender"
        render={({ field: { value, onChange } }) => (
          <View style={styles.block}>
            <Text style={styles.label}>Genero</Text>
            <View style={styles.optionsRow}>
              {genderOptions.map((option) => (
                <Pressable
                  key={option.value}
                  onPress={() => onChange(option.value)}
                  style={[styles.choice, value === option.value && styles.choiceActive]}
                >
                  <Text style={[styles.choiceLabel, value === option.value && styles.choiceLabelActive]}>
                    {option.label}
                  </Text>
                </Pressable>
              ))}
            </View>
            {errors.gender ? <Text style={styles.error}>{errors.gender.message}</Text> : null}
          </View>
        )}
      /> : null}

      {isWorkerProfile ? <FormTextField control={control} name="bio" label="Experiencia / descripcion (opcional)" multiline /> : null}

      {isWorkerProfile && !isIdentityLocked ? <Controller
        control={control}
        name="categories"
        render={() => (
          <View style={styles.block}>
            <Text style={styles.label}>Categorias</Text>
            <View style={styles.optionsRow}>
              {JOB_CATEGORIES.map((category) => {
                const active = selectedCategories.includes(category);

                return (
                  <Pressable
                    key={category}
                    onPress={() => toggleCategory(category)}
                    style={[styles.choice, active && styles.choiceActive]}
                  >
                    <Text style={[styles.choiceLabel, active && styles.choiceLabelActive]}>
                      {getCategoryLabel(category)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {errors.categories ? <Text style={styles.error}>{errors.categories.message}</Text> : null}
          </View>
        )}
      /> : null}

      {submitError ? <Text style={styles.error}>{submitError}</Text> : null}
      <Button
        title={isSaving ? "Guardando..." : "Guardar cambios"}
        onPress={handleSubmit(onSubmit)}
        disabled={isSaving}
      />
      <CountryPhonePicker
        visible={isPhoneCountryOpen}
        onClose={() => setIsPhoneCountryOpen(false)}
        onSelect={(country) => {
          setSelectedPhoneCountry(country);
          setIsPhoneCountryOpen(false);
        }}
      />
    </Screen>
  );
};

const CountryPhonePicker = ({
  visible,
  onClose,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (country: CountryPhoneCode) => void;
}) => (
  <Modal transparent visible={visible} animationType="fade" onRequestClose={onClose}>
    <Pressable style={styles.countryModalBackdrop} onPress={onClose}>
      <Pressable style={styles.countryModalCard} onPress={(event) => event.stopPropagation()}>
        <Text style={styles.countryModalTitle}>Seleccionar país</Text>
        <ScrollView>
          {COUNTRY_PHONE_CODES.map((country) => (
            <Pressable key={country.countryCode} style={styles.countryOption} onPress={() => onSelect(country)}>
              <Text style={styles.countryOptionText}>{country.flag} {country.name}</Text>
              <Text style={styles.countryDialText}>{country.dialCode}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Button title="Cancelar" variant="secondary" onPress={onClose} />
      </Pressable>
    </Pressable>
  </Modal>
);

const styles = StyleSheet.create({
  block: {
    gap: spacing.sm,
  },
  label: {
    color: colors.text,
    fontWeight: "600",
  },
  optionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  phonePrefix: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  phonePrefixText: {
    color: colors.text,
    fontWeight: "700",
  },
  phoneInput: {
    flex: 1,
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    color: colors.text,
  },
  addressRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  addressStreetField: {
    flex: 1,
    minWidth: 0,
  },
  addressNumberField: {
    width: 118,
  },
  textInput: {
    minHeight: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    color: colors.text,
  },
  countryModalBackdrop: {
    flex: 1,
    padding: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(6,26,61,0.22)",
  },
  countryModalCard: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "80%",
    borderRadius: 30,
    padding: spacing.md,
    gap: spacing.sm,
    backgroundColor: "#F6E7D2",
    borderWidth: 1,
    borderColor: "rgba(255,145,0,0.28)",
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
  countryModalTitle: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: "800",
  },
  countryOption: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  countryOptionText: {
    color: colors.text,
    fontWeight: "600",
  },
  countryDialText: {
    color: colors.primary,
    fontWeight: "800",
  },
  previewImage: {
    width: 120,
    height: 120,
    borderRadius: 12,
    backgroundColor: colors.border,
  },
  documentPreviewImage: {
    width: "100%",
    height: 180,
    borderRadius: 12,
    backgroundColor: colors.border,
  },
  choice: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: 999,
  },
  choiceActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  choiceLabel: {
    color: colors.text,
    fontWeight: "600",
  },
  choiceLabelActive: {
    color: colors.surface,
  },
  error: {
    color: colors.danger,
  },
  success: {
    color: colors.success,
    fontWeight: "600",
  },
  helperText: {
    ...secondaryItalic,
    color: colors.mutedText,
  },
});



