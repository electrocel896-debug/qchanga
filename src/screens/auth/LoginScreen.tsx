import { Image, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useEffect, useState } from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { FormTextField } from "@/components/forms/FormTextField";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/hooks/useAuth";
import { colors } from "@/theme/colors";
import { glassSurface, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { AuthStackParamList } from "@/types/navigation";
import { rememberedLogin } from "@/utils/rememberedLogin";
import { LoginFormValues, loginSchema } from "@/validation/auth.schemas";

const DNI_NOT_VERIFIED_MESSAGE = "Debes verificar tu cuenta para ingresar con DNI. Ingresa con tu email.";
const logoSource = require("../../../assets/logo-circle.png");

export const LoginScreen = () => {
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
  const { firebaseUser, login, isSubmitting, error, clearError, requestAppEntry, registrationPendingVerification } =
    useAuth();
  const [rememberMe, setRememberMe] = useState(false);
  const { control, handleSubmit, setValue } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  useEffect(() => {
    if (firebaseUser && !registrationPendingVerification) {
      requestAppEntry();
    }
  }, [firebaseUser, registrationPendingVerification, requestAppEntry]);

  useEffect(() => {
    let mounted = true;

    void rememberedLogin.get().then((identifier) => {
      if (!mounted || !identifier) {
        return;
      }

      setRememberMe(true);
      setValue("email", identifier);
    });

    return () => {
      mounted = false;
    };
  }, [setValue]);

  const onSubmit = async (values: LoginFormValues) => {
    clearError();

    try {
      await login(values.email, values.password, rememberMe);
      if (rememberMe) {
        await rememberedLogin.set(values.email);
      } else {
        await rememberedLogin.remove();
      }
    } catch {
      return;
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View pointerEvents="none" style={styles.backgroundGlowTop} />
      <View pointerEvents="none" style={styles.backgroundGlowBottom} />
      <View pointerEvents="none" style={styles.backgroundGlowBlue} />

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 18 : 0}
        style={styles.keyboardAvoider}
      >
        <ScrollView contentContainerStyle={styles.screenContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={[styles.card, Platform.OS === "web" && styles.webCard, Platform.OS === "web" && glassSurface, Platform.OS === "web" && webPremiumShadow]}>
          <Image source={logoSource} style={styles.logo} />
          <Text style={styles.title}>Iniciar sesión</Text>
          <Text style={styles.subtitle}>Entra a tu cuenta con la misma experiencia clara, rapida y premium.</Text>

          <View style={styles.form}>
            <FormTextField
              control={control}
              name="email"
              label="Correo electronico o DNI"
              placeholder="correo@ejemplo.com o DNI"
            />
            <FormTextField control={control} name="password" label="Contrasena" secureTextEntry />
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: rememberMe }}
              onPress={() => setRememberMe((current) => !current)}
              style={styles.rememberButton}
            >
              <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
                {rememberMe ? <MaterialCommunityIcons name="check" size={15} color="#061A3D" /> : null}
              </View>
              <Text style={styles.rememberText}>Recordarme</Text>
            </Pressable>
            {error ? (
              <Text style={styles.errorText}>
                {error === "DNI_NOT_VERIFIED" ? DNI_NOT_VERIFIED_MESSAGE : error}
              </Text>
            ) : null}
            <Button
              title={isSubmitting ? "Ingresando..." : "Ingresar"}
              onPress={handleSubmit(onSubmit)}
              disabled={isSubmitting}
            />
          </View>

          <Pressable onPress={() => navigation.navigate("Register")} style={styles.registerLink}>
            <Text style={styles.registerText}>
              No tenes cuenta? <Text style={styles.registerTextStrong}>Registrate</Text>
            </Text>
          </Pressable>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  backgroundGlowTop: {
    position: "absolute",
    top: -100,
    right: -80,
    width: 340,
    height: 340,
    borderRadius: 170,
    backgroundColor: "rgba(109,74,255,0.20)",
  },
  backgroundGlowBottom: {
    position: "absolute",
    bottom: -130,
    left: -90,
    width: 320,
    height: 320,
    borderRadius: 160,
    backgroundColor: "rgba(255,140,0,0.18)",
  },
  backgroundGlowBlue: {
    position: "absolute",
    top: 160,
    left: -90,
    width: 280,
    height: 280,
    borderRadius: 140,
    backgroundColor: "rgba(37,99,255,0.14)",
  },
  screenContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  keyboardAvoider: {
    flex: 1,
  },
  card: {
    width: "100%",
    maxWidth: Platform.OS === "web" ? 360 : 420,
    alignSelf: "center",
    paddingHorizontal: Platform.OS === "web" ? 20 : 0,
    paddingVertical: Platform.OS === "web" ? 22 : 0,
    backgroundColor: "transparent",
    borderWidth: 0,
    gap: 16,
  },
  webCard: {
    borderRadius: 28,
    backgroundColor: "rgba(255,255,255,0.55)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.90)",
    shadowColor: "#5B3DF5",
    shadowOpacity: 0.24,
    shadowRadius: 38,
    shadowOffset: {
      width: 0,
      height: 16,
    },
  },
  brand: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: "900",
    textAlign: "center",
  },
  logo: {
    width: 140,
    height: 140,
    alignSelf: "center",
    resizeMode: "contain",
  },
  title: {
    color: colors.primary,
    fontSize: 30,
    fontWeight: "900",
    textAlign: "center",
  },
  subtitle: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 15,
    fontWeight: "600",
    lineHeight: 22,
    textAlign: "center",
  },
  form: {
    gap: 16,
  },
  rememberButton: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 8,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: "rgba(91,61,245,0.38)",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.82)",
  },
  checkboxChecked: {
    backgroundColor: "#FFB84D",
    borderColor: "#FF8C00",
  },
  rememberText: {
    ...secondaryItalic,
    color: colors.primary,
    fontWeight: "800",
  },
  errorText: {
    color: colors.danger,
    fontWeight: "700",
  },
  registerLink: {
    alignSelf: "center",
    paddingVertical: spacing.sm,
  },
  registerText: {
    ...secondaryItalic,
    color: colors.mutedText,
    textAlign: "center",
    fontWeight: "600",
  },
  registerTextStrong: {
    color: colors.violetSoft,
    fontWeight: "800",
  },
});
