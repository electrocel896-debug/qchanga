import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm } from "react-hook-form";
import * as ImagePicker from "expo-image-picker";
import * as Location from "expo-location";

import { FormTextField } from "@/components/forms/FormTextField";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { PremiumDialog } from "@/components/ui/PremiumDialog";
import { Screen } from "@/components/ui/Screen";
import { getCategoryLabel, JOB_CATEGORY_OPTIONS } from "@/constants/categories";
import { PAYMENT_METHODS } from "@/constants/job";
import { calculateEstimatedTotal, getHourlyRateForCategory } from "@/constants/rates";
import { useAuth } from "@/hooks/useAuth";
import { AddressSuggestion, geocodingService } from "@/services/geocodingService";
import { CreateJobInput, jobService } from "@/services/jobService";
import { storageService } from "@/services/storageService";
import { colors } from "@/theme/colors";
import { cardFloatingStrong, glassSurface, webStrongShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { JobCategory } from "@/types/entities";
import { ClientStackScreenProps } from "@/types/navigation";
import { CreateJobFormValues, createJobSchema } from "@/validation/job.schemas";

const paymentMethodLabels: Record<(typeof PAYMENT_METHODS)[number], string> = {
  cash: "Efectivo",
  transfer: "Transfer.",
  to_agree: "Ambos",
};

const PUBLISH_INFO_MESSAGE =
  "Cuando aceptes a un postulante, se habilitara un chat privado para coordinar la changa.\n\nDesde la app podras iniciar y finalizar la changa mediante un contador de tiempo.\n\nAl finalizar, Q´CHANGA mostrara un valor estimado segun el tiempo registrado como referencia entre las partes.";

const CATEGORY_FORM_CONTENT: Record<
  JobCategory,
  {
    help: string;
    titlePlaceholder: string;
    descriptionPlaceholder: string;
  }
> = {
  limpieza: {
    help: "Usá esta categoría para limpieza de hogares, patios, locales, oficinas o espacios puntuales.",
    titlePlaceholder: "Ej: Limpieza de patio",
    descriptionPlaceholder: "Contá qué espacio hay que limpiar, tamaño aproximado y detalles importantes.",
  },
  jardineria: {
    help: "Usá esta categoría para cortar pasto, podar, limpiar terrenos, mantener jardines o tareas similares.",
    titlePlaceholder: "Ej: Cortar pasto y limpiar jardín",
    descriptionPlaceholder: "Contá qué tareas hay que hacer, tamaño del lugar y si hay herramientas disponibles.",
  },
  pintura: {
    help: "Usá esta categoría para changas relacionadas con pintura, retoques, paredes, rejas, puertas o mantenimiento similar.",
    titlePlaceholder: "Ej: Pintar una habitación",
    descriptionPlaceholder: "Contá qué hay que pintar, medidas aproximadas, estado de la superficie y materiales disponibles.",
  },
  plomeria: {
    help: "Usá esta categoría para pérdidas de agua, canillas, baños, cañerías, destapes o arreglos similares.",
    titlePlaceholder: "Ej: Reparar una pérdida de agua",
    descriptionPlaceholder: "Contá cuál es el problema, dónde ocurre y si se necesitan materiales.",
  },
  albanileria: {
    help: "Usá esta categoría para arreglos de paredes, revoques, pisos, humedad, pequeñas reparaciones o mantenimiento similar.",
    titlePlaceholder: "Ej: Reparar una pared",
    descriptionPlaceholder: "Contá qué arreglo hace falta, medidas aproximadas, estado del lugar y materiales disponibles.",
  },
  mudanzas: {
    help: "Usá esta categoría para mover muebles, cajas, electrodomésticos o ayudar con traslados puntuales.",
    titlePlaceholder: "Ej: Ayuda para mover muebles",
    descriptionPlaceholder: "Contá qué hay que mover, desde dónde, hasta dónde y si hay escaleras o ascensor.",
  },
  cuidado_adultos: {
    help: "Usá esta categoría para acompañamiento, asistencia puntual, compras, traslados simples o cuidado por horas.",
    titlePlaceholder: "Ej: Acompañamiento por unas horas",
    descriptionPlaceholder: "Contá qué tipo de acompañamiento se necesita, horarios y detalles importantes.",
  },
  cuidado_ninos: {
    help: "Usá esta categoría para cuidado por horas, acompañamiento, retiro de actividades o apoyo puntual en el hogar.",
    titlePlaceholder: "Ej: Cuidado por la tarde",
    descriptionPlaceholder: "Contá horarios, cantidad de niños, edades y detalles importantes.",
  },
  tareas_generales: {
    help: "Usá esta categoría para arreglos simples, ayuda en casa, mantenimiento liviano o tareas variadas.",
    titlePlaceholder: "Ej: Arreglos varios en casa",
    descriptionPlaceholder: "Contá qué tareas hay que hacer, prioridad, lugar y si hay materiales disponibles.",
  },
  mandados: {
    help: "Usá esta categoría para compras, retiros, entregas cercanas, trámites simples o recorridos puntuales.",
    titlePlaceholder: "Ej: Hacer compras y llevarlas",
    descriptionPlaceholder: "Contá qué hay que buscar, dónde, dirección de entrega y horarios.",
  },
  otros: {
    help: "Usá esta categoría cuando la changa no encaje claramente en las opciones anteriores.",
    titlePlaceholder: "Ej: Ayuda con una tarea puntual",
    descriptionPlaceholder: "Contá con claridad qué necesitás, dónde se realiza y cualquier detalle importante.",
  },
};

const formatToday = () => {
  const today = new Date();
  const day = String(today.getDate()).padStart(2, "0");
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const year = today.getFullYear();

  return `${day}/${month}/${year}`;
};

const normalizeProvinceForGeocoding = (province: string) =>
  province.toLowerCase().includes("buenos aires") ? "Buenos Aires" : province.trim();

const formatCityForGeocoding = (city: string) =>
  city
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

const buildStreetAddress = (street: string, number: string) => {
  const normalizedStreet = street.trim();
  const normalizedNumber = number.trim();
  const streetLabel = /^\d+$/.test(normalizedStreet) ? `Calle ${normalizedStreet}` : normalizedStreet;
  return `${streetLabel} ${normalizedNumber}`.trim();
};

export const CreateJobScreen = () => {
  const navigation = useNavigation<ClientStackScreenProps<"CreateJob">["navigation"]>();
  const { firebaseUser, profile } = useAuth();
  const {
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors },
  } = useForm<CreateJobFormValues>({
    resolver: zodResolver(createJobSchema),
    defaultValues: {
      title: "",
      category: "" as CreateJobFormValues["category"],
      description: "",
      address: "",
      streetNumber: "",
      city: "",
      province: "Provincia de Buenos Aires",
      estimatedHours: undefined,
      paymentMethod: "cash",
    },
  });

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [selectedImages, setSelectedImages] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const [pendingCreateValues, setPendingCreateValues] = useState<CreateJobFormValues | null>(null);
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const [addressSearchError, setAddressSearchError] = useState<string | null>(null);
  const [isSearchingAddress, setIsSearchingAddress] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [selectedAddressSuggestion, setSelectedAddressSuggestion] = useState<AddressSuggestion | null>(null);
  const [selectedAddressKey, setSelectedAddressKey] = useState<string | null>(null);
  const [gpsCoordinates, setGpsCoordinates] = useState<{
    latitude: number;
    longitude: number;
    formattedAddress: string | null;
    key: string | null;
  } | null>(null);
  const [isLoadingGps, setIsLoadingGps] = useState(false);
  const selectedCategory = watch("category");
  const addressValue = watch("address");
  const streetNumberValue = watch("streetNumber");
  const cityValue = watch("city");
  const provinceValue = watch("province");
  const selectedPaymentMethod = watch("paymentMethod");
  const selectedCategoryContent = selectedCategory ? CATEGORY_FORM_CONTENT[selectedCategory] : null;
  const selectedCategoryLabel = selectedCategory ? getCategoryLabel(selectedCategory) : "";
  const currentAddressKey = [
    addressValue?.trim() ?? "",
    streetNumberValue?.trim() ?? "",
    cityValue?.trim() ?? "",
    provinceValue?.trim() ?? "",
  ].join("|");

  useEffect(() => {
    let isActive = true;
    const streetAddress = buildStreetAddress(addressValue ?? "", streetNumberValue ?? "");
    const queryText = [streetAddress, cityValue, provinceValue].filter(Boolean).join(", ");

    setAddressSearchError(null);

    if (selectedAddressKey && selectedAddressKey === currentAddressKey) {
      setAddressSuggestions([]);
      setIsSearchingAddress(false);
      return;
    }

    if ((addressValue ?? "").trim().length < 3) {
      setAddressSuggestions([]);
      setIsSearchingAddress(false);
      return;
    }

    const timeoutId = setTimeout(() => {
      setIsSearchingAddress(true);
      void geocodingService
        .searchAddressSuggestions(queryText)
        .then((suggestions) => {
          if (!isActive) {
            return;
          }

          setAddressSuggestions(suggestions);
          if (suggestions.length === 0) {
            setAddressSearchError("No encontramos sugerencias. Podes escribir la direccion manualmente.");
          }
        })
        .catch(() => {
          if (isActive) {
            setAddressSuggestions([]);
            setAddressSearchError("No pudimos buscar sugerencias. Podes publicar igual.");
          }
        })
        .finally(() => {
          if (isActive) {
            setIsSearchingAddress(false);
          }
        });

    }, 450);

    return () => {
      isActive = false;
      clearTimeout(timeoutId);
    };
  }, [addressValue, cityValue, currentAddressKey, provinceValue, selectedAddressKey, streetNumberValue]);

  const pickImages = async () => {
    setImageError(null);

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      setImageError("Necesitamos permiso para seleccionar imagenes.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 0.8,
    });

    if (!result.canceled) {
      setSelectedImages((current) => [...current, ...result.assets].slice(0, 6));
    }
  };

  const removeImage = (uri: string) => {
    setSelectedImages((current) => current.filter((image) => image.uri !== uri));
  };

  const handleSelectAddressSuggestion = (suggestion: AddressSuggestion) => {
    const addressParts = suggestion.address.trim().split(/\s+/);
    const lastPart = addressParts[addressParts.length - 1] ?? "";
    const hasNumber = /^\d+[a-zA-Z]?$/.test(lastPart);
    const street = hasNumber ? addressParts.slice(0, -1).join(" ") : suggestion.address;
    const number = hasNumber ? lastPart : streetNumberValue;
    const nextAddress = street.trim() || suggestion.address;
    const nextCity = suggestion.city || cityValue;
    const nextProvince = suggestion.province || provinceValue;
    const nextKey = [
      nextAddress.trim(),
      number?.trim() ?? "",
      nextCity?.trim() ?? "",
      nextProvince?.trim() ?? "",
    ].join("|");

    setValue("address", nextAddress, { shouldValidate: true });
    setValue("streetNumber", number ?? "", { shouldValidate: true });
    setValue("city", nextCity ?? "", { shouldValidate: true });
    setValue("province", nextProvince ?? "", { shouldValidate: true });
    setSelectedAddressSuggestion(suggestion);
    setSelectedAddressKey(nextKey);
    setGpsCoordinates(null);
    setAddressSuggestions([]);
    setAddressSearchError(null);
    setSubmitNotice(null);
  };

  const applyGpsAddressToVisibleFields = ({
    latitude,
    longitude,
    address,
    streetNumber,
    city,
    province,
    formattedAddress,
  }: {
    latitude: number;
    longitude: number;
    address: string;
    streetNumber: string;
    city: string;
    province: string;
    formattedAddress: string | null;
  }) => {
    const visibleAddress = address.trim();
    const visibleStreetNumber = streetNumber.trim();
    const visibleCity = city.trim();
    const visibleProvince = province.trim();
    setValue("address", visibleAddress, {
      shouldValidate: Boolean(visibleAddress),
      shouldDirty: true,
      shouldTouch: Boolean(visibleAddress),
    });
    setValue("streetNumber", visibleStreetNumber, {
      shouldValidate: Boolean(visibleStreetNumber),
      shouldDirty: true,
      shouldTouch: Boolean(visibleStreetNumber),
    });
    setValue("city", visibleCity, {
      shouldValidate: Boolean(visibleCity),
      shouldDirty: true,
      shouldTouch: Boolean(visibleCity),
    });
    setValue("province", visibleProvince, {
      shouldValidate: Boolean(visibleProvince),
      shouldDirty: true,
      shouldTouch: Boolean(visibleProvince),
    });
    setSelectedAddressSuggestion(null);
    setSelectedAddressKey(null);
    setGpsCoordinates({
      latitude,
      longitude,
      formattedAddress,
      key: null,
    });
    setAddressSuggestions([]);
    setAddressSearchError(null);

    console.log("[QCHANGA:createJob] gps:reverseAddress-applied", {
      latitude,
      longitude,
      rawReverseAddress: formattedAddress,
      selectedAddressKey: null,
      completedVisibleFields: {
        address: visibleAddress,
        streetNumber: visibleStreetNumber,
        city: visibleCity,
        province: visibleProvince,
      },
      emptyBecauseMissingRealData: {
        address: !visibleAddress,
        streetNumber: !visibleStreetNumber,
        city: !visibleCity,
        province: !visibleProvince,
      },
    });
  };

  const handleUseCurrentLocation = async () => {
    setSubmitError(null);
    setGpsStatus("loading");
    setSubmitNotice("Obteniendo ubicación...");
    setIsLoadingGps(true);

    try {
      const permission = await Location.requestForegroundPermissionsAsync();

      console.log("[QCHANGA:createJob] gps:permission", {
        status: permission.status,
        granted: permission.status === Location.PermissionStatus.GRANTED,
        canAskAgain: permission.canAskAgain,
      });

      if (permission.status !== Location.PermissionStatus.GRANTED) {
        setGpsCoordinates(null);
        setGpsStatus("error");
        setSubmitNotice("No tenemos permiso de ubicación. Podés completar la dirección manualmente.");
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const latitude = position.coords.latitude;
      const longitude = position.coords.longitude;

      console.log("[QCHANGA:createJob] gps:coordinates", {
        latitude,
        longitude,
        accuracy: position.coords.accuracy,
        timestamp: position.timestamp,
      });

      const reverseResult = await geocodingService.reverseGeocode(latitude, longitude);

      console.log("[QCHANGA:createJob] gps:reverse-result", {
        latitude,
        longitude,
        reverseResult,
      });

      if (!reverseResult) {
        applyGpsAddressToVisibleFields({
          latitude,
          longitude,
          address: "",
          streetNumber: "",
          city: cityValue ?? "",
          province: provinceValue ?? "",
          formattedAddress: null,
        });
        setGpsStatus("success");
        setSubmitNotice("Ubicación detectada. Completá la dirección manualmente.");
        return;
      }

      const nextAddress = reverseResult.street.trim();
      const nextNumber = reverseResult.houseNumber.trim();
      const nextCity = reverseResult.city || cityValue || "";
      const nextProvince = reverseResult.province || provinceValue || "";

      console.log("[QCHANGA:createJob] gps:visible-fields-from-reverse", {
        rawNominatimAddress: reverseResult.rawAddress ?? null,
        rawNominatimDisplayName: reverseResult.rawDisplayName ?? reverseResult.formattedAddress,
        completedVisibleFields: {
          address: nextAddress,
          streetNumber: nextNumber,
          city: nextCity,
          province: nextProvince,
        },
        emptyBecauseMissingRealData: {
          address: !nextAddress,
          streetNumber: !nextNumber,
          city: !nextCity,
          province: !nextProvince,
        },
      });

      applyGpsAddressToVisibleFields({
        latitude,
        longitude,
        address: nextAddress,
        streetNumber: nextNumber,
        city: nextCity,
        province: nextProvince,
        formattedAddress: reverseResult.formattedAddress,
      });
      setGpsStatus("success");
      setSubmitNotice("Ubicación detectada. Revisá la dirección antes de publicar.");
    } catch (error) {
      console.log("[QCHANGA:createJob] gps:failed", {
        message: error instanceof Error ? error.message : String(error),
        error,
      });
      setGpsCoordinates(null);
      setGpsStatus("error");
      setSubmitNotice("No pudimos obtener tu ubicación. Podés completar la dirección manualmente.");
    } finally {
      setIsLoadingGps(false);
    }
  };

  const requestPublishConfirmation = (values: CreateJobFormValues) => {
    setPendingCreateValues(values);
    setPublishDialogOpen(true);
  };

  const onSubmit = async (values: CreateJobFormValues) => {
    if (!profile?.id || !profile.canHire) {
      setSubmitError("Tu cuenta no esta habilitada para publicar changas.");
      return;
    }

    if (profile.blocked) {
      setSubmitError("Tu cuenta esta bloqueada y no puede crear changas.");
      return;
    }

    setSubmitError(null);
    setSubmitNotice(null);
    setIsSaving(true);

    try {
      const streetAddress = buildStreetAddress(values.address, values.streetNumber);
      const city = formatCityForGeocoding(values.city);
      const province = normalizeProvinceForGeocoding(values.province);
      const locationText = `${streetAddress}, ${city}, ${province}, Argentina`;
      const selectedCoordinates =
        selectedAddressSuggestion && selectedAddressKey === currentAddressKey
          ? selectedAddressSuggestion
          : null;
      const currentGpsCoordinates =
        gpsCoordinates && (gpsCoordinates.key === currentAddressKey || gpsCoordinates.key === null)
          ? gpsCoordinates
          : null;
      const geocodedCoordinates = selectedCoordinates
        ? null
        : currentGpsCoordinates
          ? null
          : await geocodingService.geocodeAddress(streetAddress, city, province);
      const coordinates = selectedCoordinates ?? currentGpsCoordinates ?? geocodedCoordinates;
      const formattedAddress =
        selectedCoordinates?.formattedAddress ??
        currentGpsCoordinates?.formattedAddress ??
        geocodedCoordinates?.displayName ??
        locationText;
      const locationSource = selectedCoordinates
        ? "address_suggestion"
        : currentGpsCoordinates
          ? "gps"
          : geocodedCoordinates
            ? "manual_geocoding"
            : "manual_without_coordinates";

      if (coordinates === null) {
        setSubmitNotice("No pudimos ubicar la direccion exacta, pero podes publicar igual.");
      }

      const imageUrls = await Promise.all(
        selectedImages.map((image, index) =>
          storageService.uploadJobImage({
            clientId: profile.id,
            localUri: image.uri,
            index,
          }),
        ),
      );

      const payload: CreateJobInput = {
        clientId: profile.id,
        title: values.title,
        category: values.category,
        categoryLabel: getCategoryLabel(values.category),
        description: values.description,
        latitude: coordinates?.latitude ?? null,
        longitude: coordinates?.longitude ?? null,
        location:
          coordinates !== null
            ? { lat: coordinates.latitude, lng: coordinates.longitude }
            : null,
        locationConfirmed: coordinates !== null,
        locationText,
        fullAddress: formattedAddress,
        formattedAddress,
        address: streetAddress,
        city,
        province,
        estimatedHours: values.estimatedHours,
        hourlyRate: getHourlyRateForCategory(values.category),
        estimatedTotal: calculateEstimatedTotal(values.category, values.estimatedHours),
        fixedPrice: null,
        paymentMethod: values.paymentMethod,
        paymentStatus: "pending" as const,
        paymentPreferenceId: null,
        paidAt: null,
        scheduledDate: formatToday(),
        images: imageUrls,
        status: "open" as const,
        selectedWorkerId: null,
      };

      console.log("[QCHANGA:createJob] submit", {
        userId: firebaseUser?.uid ?? null,
        profileId: profile.id,
        canRequestJobs: profile.canHire,
        role: profile.role,
        locationSource,
        coordinates,
        latitude: payload.latitude,
        longitude: payload.longitude,
        location: payload.location,
        locationConfirmed: payload.locationConfirmed,
        fullAddress: payload.fullAddress,
        formattedAddress: payload.formattedAddress,
        payload,
      });

      await jobService.createJob(payload);

      reset();
      setSelectedImages([]);
      navigation.navigate("ClientHome");
    } catch (error) {
      console.error("[QCHANGA:createJob] error", {
        code: error instanceof Error ? (error as Error & { code?: string }).code ?? null : null,
        message: error instanceof Error ? error.message : String(error),
        name: error instanceof Error ? error.name : null,
      });
      setSubmitError(error instanceof Error ? error.message : "No se pudo publicar la changa.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <Screen
        title="Crear changa"
        subtitle="Publica una necesidad concreta del hogar o tarea puntual."
        contentMaxWidth={760}
        compactMobile
        denseMobile
        hideBackHeader
        stickyHeader
        headerLeft={
          <TouchableOpacity
            accessibilityLabel="Volver"
            onPress={() => {
              if (navigation.canGoBack()) {
                navigation.goBack();
              }
            }}
            style={styles.backButton}
          >
            <MaterialCommunityIcons name="chevron-left" size={28} color={colors.primary} />
          </TouchableOpacity>
        }
      >
      <View style={[styles.formShell, glassSurface, webStrongShadow]}>
      <FormTextField
        control={control}
        name="title"
        label="Titulo"
        placeholder={selectedCategoryContent?.titlePlaceholder ?? "Ej: Necesito ayuda con una changa puntual"}
        compact
      />

      <View style={styles.block}>
        <Text style={styles.label}>Categoria</Text>
        <View style={styles.optionsRow}>
          {JOB_CATEGORY_OPTIONS.map((category) => (
            <Pressable
              key={category.value}
              onPress={() =>
                setValue("category", category.value, { shouldValidate: true, shouldDirty: true })
              }
              style={[styles.choice, selectedCategory === category.value && styles.choiceActive]}
            >
              <Text style={[styles.choiceLabel, selectedCategory === category.value && styles.choiceLabelActive]}>
                {category.label}
              </Text>
              {selectedCategory === category.value ? (
                <MaterialCommunityIcons name="check-circle" size={16} color={colors.surface} />
              ) : null}
            </Pressable>
          ))}
        </View>
        {errors.category?.message ? <Text style={styles.error}>Seleccioná una categoría para continuar.</Text> : null}
        {selectedCategoryContent ? (
          <View style={styles.categoryInfoCard}>
            <Text style={styles.categoryInfoTitle}>Categoría seleccionada</Text>
            <Text style={styles.categoryInfoLabel}>{selectedCategoryLabel}</Text>
            <Text style={styles.categoryInfoText}>{selectedCategoryContent.help}</Text>
          </View>
        ) : null}
      </View>

      <FormTextField
        control={control}
        name="description"
        label="Descripcion"
        placeholder={
          selectedCategoryContent?.descriptionPlaceholder ??
          "Contá qué necesitás, dónde se realiza y cualquier detalle importante."
        }
        multiline
        compact
      />
      <View style={styles.addressBlock}>
        <Button
          title={isLoadingGps ? "Obteniendo ubicación..." : "Usar mi ubicación actual"}
          variant="secondary"
          compact
          onPress={() => void handleUseCurrentLocation()}
          disabled={isSaving || isLoadingGps}
        />
        {gpsStatus !== "idle" ? (
          <Text style={[styles.addressHelper, gpsStatus === "error" && styles.gpsError]}>
            {gpsStatus === "loading"
              ? "Obteniendo ubicación..."
              : gpsStatus === "success"
                ? "Ubicación detectada."
                : "No se pudo obtener ubicación."}
          </Text>
        ) : null}
        <View style={styles.addressRow}>
          <View style={styles.streetField}>
            <Controller
              control={control}
              name="address"
              render={({ field: { onChange, value }, fieldState: { error } }) => (
                <Input
                  label="Calle"
                  value={String(value ?? "")}
                  onChangeText={(nextValue) => {
                    onChange(nextValue);
                    setSelectedAddressSuggestion(null);
                    setSelectedAddressKey(null);
                  }}
                  placeholder="Ej: Calle 32"
                  error={error?.message}
                  compact
                />
              )}
            />
          </View>
          <View style={styles.streetNumberField}>
            <FormTextField
              control={control}
              name="streetNumber"
              label="N°"
              placeholder="123"
              keyboardType="numeric"
              compact
            />
          </View>
        </View>
        {isSearchingAddress ? <Text style={styles.addressHelper}>Buscando direcciones...</Text> : null}
        {addressSearchError ? <Text style={styles.addressHelper}>{addressSearchError}</Text> : null}
        {addressSuggestions.length > 0 ? (
          <View style={styles.suggestionsList}>
            {addressSuggestions.map((suggestion) => (
              <Pressable
                key={suggestion.id}
                style={styles.suggestionItem}
                onPress={() => handleSelectAddressSuggestion(suggestion)}
              >
                <Text style={styles.suggestionTitle}>
                  {suggestion.address || suggestion.formattedAddress}
                </Text>
                <Text style={styles.suggestionMeta}>
                  {[suggestion.city, suggestion.province].filter(Boolean).join(", ")}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      <View style={styles.addressRow}>
        <View style={styles.cityField}>
          <FormTextField control={control} name="city" label="Ciudad" placeholder="Ej: Santa Teresita" compact />
        </View>
        <View style={styles.provinceField}>
          <FormTextField control={control} name="province" label="Provincia" placeholder="Buenos Aires" compact />
        </View>
      </View>
      <FormTextField control={control} name="estimatedHours" label="Horas estimadas" keyboardType="numeric" compact />

      <View style={styles.block}>
        <Text style={styles.label}>Forma de pago</Text>
        <View style={[styles.optionsRow, styles.paymentOptionsRow]}>
          {PAYMENT_METHODS.map((method) => (
            <Pressable
              key={method}
              onPress={() => setValue("paymentMethod", method, { shouldValidate: true })}
              style={[styles.choice, styles.paymentChoice, selectedPaymentMethod === method && styles.choiceActive]}
            >
              <Text
                style={[
                  styles.choiceLabel,
                  styles.paymentChoiceLabel,
                  selectedPaymentMethod === method && styles.choiceLabelActive,
                ]}
              >
                {paymentMethodLabels[method]}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>Imagenes</Text>
        <Button
          title="Seleccionar imagenes"
          variant="secondary"
          compact
          onPress={() => void pickImages()}
          disabled={isSaving}
        />
        {imageError ? <Text style={styles.error}>{imageError}</Text> : null}
        {selectedImages.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.previewList}>
            {selectedImages.map((image) => (
              <Pressable key={image.uri} onPress={() => removeImage(image.uri)} style={styles.previewItem}>
                <Image source={{ uri: image.uri }} style={styles.previewImage} />
                <Text style={styles.removeText}>Quitar</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </View>

      {submitError ? <Text style={styles.error}>{submitError}</Text> : null}
      {submitNotice ? <Text style={styles.notice}>{submitNotice}</Text> : null}

      <Button
        title={isSaving ? "Publicando..." : "Publicar changa"}
        onPress={handleSubmit(requestPublishConfirmation)}
        disabled={isSaving}
        compact
      />
      </View>
      </Screen>
      <PremiumDialog
        visible={publishDialogOpen}
        title="Antes de continuar"
        message={PUBLISH_INFO_MESSAGE}
        confirmLabel="Entendido"
        cancelLabel="Cancelar"
        visualVariant="green"
        onClose={() => {
          setPublishDialogOpen(false);
          setPendingCreateValues(null);
        }}
        onConfirm={() => {
          if (pendingCreateValues) {
            void onSubmit(pendingCreateValues);
          }
        }}
      />
    </>
  );
};

const styles = StyleSheet.create({
  formShell: {
    ...cardFloatingStrong,
    gap: Platform.OS === "web" ? 10 : 12,
    paddingHorizontal: Platform.OS === "web" ? 16 : 14,
    paddingVertical: Platform.OS === "web" ? 16 : 14,
    borderRadius: Platform.OS === "web" ? 22 : 18,
    borderColor: "rgba(255,140,0,0.24)",
    shadowColor: "#FF8C00",
  },
  block: {
    gap: Platform.OS === "web" ? 6 : 7,
  },
  backButton: {
    width: Platform.OS === "web" ? 38 : 40,
    height: Platform.OS === "web" ? 38 : 40,
    borderRadius: Platform.OS === "web" ? 19 : 20,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.10)",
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
  addressBlock: {
    gap: 4,
  },
  addressRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Platform.OS === "web" ? 8 : 7,
    alignItems: "flex-start",
  },
  streetField: {
    flexGrow: 1,
    flexBasis: "72%",
    minWidth: 220,
  },
  streetNumberField: {
    flexGrow: 1,
    flexBasis: "22%",
    minWidth: 96,
  },
  cityField: {
    flexGrow: 1,
    flexBasis: "56%",
    minWidth: 190,
  },
  provinceField: {
    flexGrow: 1,
    flexBasis: "38%",
    minWidth: 150,
  },
  addressHelper: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 12,
    lineHeight: 16,
  },
  gpsError: {
    color: colors.danger,
    fontWeight: "700",
  },
  suggestionsList: {
    overflow: "hidden",
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  suggestionItem: {
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  suggestionTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  suggestionMeta: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 12,
  },
  label: {
    color: colors.text,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "700",
  },
  optionsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Platform.OS === "web" ? 6 : 7,
  },
  paymentOptionsRow: {
    flexWrap: "nowrap",
    gap: 6,
  },
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingVertical: Platform.OS === "web" ? 6 : 7,
    paddingHorizontal: Platform.OS === "web" ? 10 : 11,
    borderRadius: 999,
  },
  paymentChoice: {
    flex: 1,
    paddingHorizontal: spacing.sm,
  },
  choiceActive: {
    backgroundColor: colors.primary,
    borderColor: colors.accent,
  },
  choiceLabel: {
    color: colors.text,
    fontSize: Platform.OS === "web" ? 12 : 13,
    lineHeight: Platform.OS === "web" ? 16 : 17,
    fontWeight: "600",
    textAlign: "center",
  },
  paymentChoiceLabel: {
    fontSize: 12,
  },
  choiceLabelActive: {
    color: colors.surface,
  },
  categoryInfoCard: {
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
    borderRadius: 8,
    paddingHorizontal: Platform.OS === "web" ? 10 : 12,
    paddingVertical: Platform.OS === "web" ? 8 : 10,
    gap: 3,
  },
  categoryInfoTitle: {
    color: colors.primary,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "800",
  },
  categoryInfoLabel: {
    color: colors.accent,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "800",
  },
  categoryInfoText: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 12,
    lineHeight: 16,
  },
  error: {
    color: colors.danger,
    fontSize: 12,
    lineHeight: 16,
  },
  notice: {
    color: colors.primary,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: "600",
  },
  previewList: {
    gap: 8,
  },
  previewItem: {
    gap: 3,
  },
  previewImage: {
    width: Platform.OS === "web" ? 96 : 108,
    height: Platform.OS === "web" ? 68 : 76,
    borderRadius: 8,
    backgroundColor: colors.border,
  },
  removeText: {
    color: colors.danger,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    textAlign: "center",
  },
});


