import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { RouteProp, useNavigation, useRoute } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { zodResolver } from "@hookform/resolvers/zod";

import { FormTextField } from "@/components/forms/FormTextField";
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { colors } from "@/theme/colors";
import { cinematicHero, glassSurface, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { AuthStackParamList } from "@/types/navigation";
import { RegisterFormValues, registerSchema } from "@/validation/auth.schemas";
import { COUNTRY_PHONE_CODES, DEFAULT_PHONE_COUNTRY, CountryPhoneCode } from "@/services/userService";

export const RegisterScreen = () => {
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
  const route = useRoute<RouteProp<AuthStackParamList, "Register">>();
  const { register, isSubmitting, error, clearError, finishRegistrationVerification } = useAuth();
  const [selectedPhoneCountry, setSelectedPhoneCountry] = useState<CountryPhoneCode>(DEFAULT_PHONE_COUNTRY);
  const [isCountryPickerOpen, setIsCountryPickerOpen] = useState(false);
  const [legalAccepted, setLegalAccepted] = useState(false);
  const [legalAcceptedAt, setLegalAcceptedAt] = useState<string | null>(null);
  const [errorTerms, setErrorTerms] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      phone: "",
      address: "",
      dni: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  useEffect(() => {
    if (route.params?.legalAccepted) {
      setLegalAccepted(true);
      setLegalAcceptedAt(route.params.legalAcceptedAt ?? new Date().toISOString());
      setErrorTerms("");
    }
  }, [route.params?.legalAccepted, route.params?.legalAcceptedAt]);

  const onSubmit = async (values: RegisterFormValues) => {
    clearError();
    setSuccessMessage("");
    try {
      const acceptedAt = legalAcceptedAt ?? new Date().toISOString();

      await register({
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        email: values.email.trim().toLowerCase(),
        phone: values.phone.trim(),
        phoneCountryCode: selectedPhoneCountry.dialCode,
        countryCode: selectedPhoneCountry.countryCode,
        address: values.address.trim(),
        dni: values.dni.trim(),
        password: values.password,
        termsAccepted: true,
        privacyAccepted: true,
        legalAcceptedAt: acceptedAt,
        termsVersion: "1.1",
        privacyVersion: "1.0",
      });
      setSuccessMessage("Te enviamos un correo de verificación. Revisá tu email para activar tu cuenta.");
    } catch {
      return;
    }
  };

  const handleRegister = () => {
    if (!legalAccepted) {
      setErrorTerms("Debes leer y aceptar las condiciones legales de Q´CHANGA para continuar");
      return;
    }

    setErrorTerms("");
    void handleSubmit(onSubmit)();
  };

  return (
    <Screen title="Registrarse" subtitle="Crea una sola cuenta para solicitar changas y postularte a changas." contentMaxWidth={860}>
      <FormTextField control={control} name="firstName" label="Nombre" />
      <FormTextField control={control} name="lastName" label="Apellido" />
      <Controller
        control={control}
        name="phone"
        render={({ field: { value, onChange }, fieldState: { error } }) => (
          <View style={styles.phoneBlock}>
            <Text style={styles.phoneLabel}>Teléfono</Text>
            <View style={styles.phoneRow}>
              <Pressable style={styles.phonePrefix} onPress={() => setIsCountryPickerOpen(true)}>
                <Text style={styles.phonePrefixText}>{selectedPhoneCountry.flag} {selectedPhoneCountry.dialCode}</Text>
              </Pressable>
              <TextInput
                value={value}
                onChangeText={(nextValue) => onChange(nextValue.replace(/\D/g, ""))}
                keyboardType="numeric"
                style={styles.phoneInput}
              />
            </View>
            {error ? <Text style={styles.errorText}>{error.message}</Text> : null}
          </View>
        )}
      />
      <FormTextField control={control} name="address" label="Dirección" />
      <FormTextField control={control} name="dni" label="DNI" keyboardType="numeric" />
      <FormTextField control={control} name="email" label="Email" />
      <FormTextField
        control={control}
        name="password"
        label="Contraseña"
        secureTextEntry
        passwordVisible={passwordVisible}
        onTogglePasswordVisible={() => setPasswordVisible((current) => !current)}
      />
      <FormTextField
        control={control}
        name="confirmPassword"
        label="Confirmar contraseña"
        secureTextEntry
        passwordVisible={passwordVisible}
        onTogglePasswordVisible={() => setPasswordVisible((current) => !current)}
      />
      <Pressable onPress={() => navigation.navigate("Terms", { fromRegister: true })}>
        <Text style={styles.link}>Leer y aceptar condiciones legales de Q´CHANGA</Text>
      </Pressable>
      {legalAccepted ? <Text style={styles.termsAcceptedText}>Condiciones legales aceptadas</Text> : null}
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      {successMessage ? <Text style={styles.successText}>{successMessage}</Text> : null}
      <Button
        title={isSubmitting ? "Creando cuenta..." : "Registrarme"}
        onPress={handleRegister}
        disabled={isSubmitting || Boolean(successMessage) || !legalAccepted}
      />
      {successMessage ? (
        <Button
          title="Ir al inicio de sesión"
          variant="secondary"
          onPress={() => {
            void finishRegistrationVerification().then(() => navigation.navigate("Login"));
          }}
        />
      ) : null}
      {errorTerms !== "" ? <Text style={styles.termsError}>{errorTerms}</Text> : null}
      <CountryPhonePicker
        visible={isCountryPickerOpen}
        onClose={() => setIsCountryPickerOpen(false)}
        onSelect={(country) => {
          setSelectedPhoneCountry(country);
          setIsCountryPickerOpen(false);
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
  phoneBlock: {
    gap: spacing.xs,
  },
  phoneLabel: {
    color: colors.text,
    fontWeight: "600",
  },
  phoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  phonePrefix: {
    minHeight: 50,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.12)",
    backgroundColor: "rgba(255,255,255,0.86)",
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
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.12)",
    backgroundColor: "rgba(255,255,255,0.86)",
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
    borderRadius: 28,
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
    ...cinematicHero,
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
    color: colors.accent,
    fontWeight: "800",
  },
  link: {
    color: "#FF8C00",
    fontWeight: "900",
  },
  termsAcceptedText: {
    color: colors.success,
    fontWeight: "600",
  },
  termsError: {
    color: colors.danger,
    marginTop: 10,
  },
  successText: {
    color: colors.success,
    fontWeight: "700",
    lineHeight: 20,
  },
  errorText: {
    color: colors.danger,
  },
});



