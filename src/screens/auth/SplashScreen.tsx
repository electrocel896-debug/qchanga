import { MaterialCommunityIcons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  Animated,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  ViewStyle,
} from "react-native";
import { sendPasswordResetEmail } from "firebase/auth";
import { StatusBar } from "expo-status-bar";

import { useAuth } from "@/hooks/useAuth";
import { auth } from "@/config/firebase";
import { colors } from "@/theme/colors";
import { glassSurface, webPremiumShadow } from "@/theme/premium";
import { secondaryItalic } from "@/theme/typography";
import { AuthStackParamList } from "@/types/navigation";
import { rememberedLogin } from "@/utils/rememberedLogin";
import { LoginFormValues, loginSchema } from "@/validation/auth.schemas";

const logoSource = require("../../../assets/logo_qchanga_violet.png");
const DNI_NOT_VERIFIED_MESSAGE = "Debes verificar tu cuenta para ingresar con DNI. Ingresa con tu email.";
const RESET_SUCCESS_MESSAGE = "Te enviamos un enlace para recuperar tu contraseña.";
const RESET_GENERIC_MESSAGE = "Si el correo pertenece a una cuenta válida, recibirás un enlace de recuperación.";

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

type ScalePressableProps = {
  children: React.ReactNode;
  disabled?: boolean;
  onPress: () => void;
  style: StyleProp<ViewStyle>;
};

const ScalePressable = ({ children, disabled, onPress, style }: ScalePressableProps) => {
  const scale = useRef(new Animated.Value(1)).current;

  const animateTo = (value: number) => {
    Animated.spring(scale, {
      toValue: value,
      useNativeDriver: true,
      speed: 26,
      bounciness: 4,
    }).start();
  };

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => animateTo(0.98)}
      onPressOut={() => animateTo(1)}
    >
      <Animated.View style={[style, disabled && styles.disabledButton, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
};

const SplashScreen = () => {
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
  const { width, height } = useWindowDimensions();
  const { firebaseUser, login, isSubmitting, error, clearError, requestAppEntry, registrationPendingVerification } =
    useAuth();
  const [rememberMe, setRememberMe] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [resetModalVisible, setResetModalVisible] = useState(false);
  const [resetEmail, setResetEmail] = useState("");
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  const isWeb = Platform.OS === "web";
  const logoSize = isWeb ? 136 : width < 400 ? 155 : 205;

  const { control, handleSubmit, setValue } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  useEffect(() => {
    Animated.timing(fade, {
      toValue: 1,
      duration: 420,
      useNativeDriver: true,
    }).start();
  }, [fade]);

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

  useEffect(() => {
    if (firebaseUser && !registrationPendingVerification) {
      requestAppEntry();
    }
  }, [firebaseUser, registrationPendingVerification, requestAppEntry]);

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

  const openResetModal = () => {
    clearError();
    setResetEmail("");
    setResetError(null);
    setResetModalVisible(true);
  };

  const closeResetModal = () => {
    if (resetSubmitting) {
      return;
    }

    setResetModalVisible(false);
    setResetError(null);
    setResetEmail("");
  };

  const handlePasswordReset = async () => {
    const email = resetEmail.trim();

    if (!email) {
      setResetError("Ingresá tu correo electrónico.");
      return;
    }

    if (!isValidEmail(email)) {
      setResetError("Ingresá un correo electrónico válido.");
      return;
    }

    setResetSubmitting(true);
    setResetError(null);

    try {
      await sendPasswordResetEmail(auth, email);
      setResetModalVisible(false);
      setResetEmail("");
      setResetSuccess(RESET_SUCCESS_MESSAGE);
    } catch {
      setResetModalVisible(false);
      setResetEmail("");
      setResetSuccess(RESET_GENERIC_MESSAGE);
    } finally {
      setResetSubmitting(false);
    }
  };

  const loginContent = (
    <Animated.View
      style={[
        styles.content,
        isWeb && styles.webContent,
        isWeb && glassSurface,
        isWeb && webPremiumShadow,
        { opacity: fade },
      ]}
    >
              <View style={styles.header}>
                <View style={styles.logoContainer}>
                  <Image
                    source={logoSource}
                    style={[styles.logo, { width: logoSize, height: logoSize, backgroundColor: "transparent" }]}
                  />
                </View>
                <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={styles.brand}>
                  Q´CHANGA
                </Text>
                <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={styles.subtitle}>
                  Conectá con changas cerca tuyo
                </Text>
              </View>

              <View style={styles.form}>
                <Controller
                  control={control}
                  name="email"
                  render={({ field: { onBlur, onChange, value }, fieldState: { error: fieldError } }) => (
                    <View>
                      <View style={[styles.inputShell, styles.firstInput, fieldError && styles.inputShellError]}>
                        <MaterialCommunityIcons name="account-outline" size={25} color={colors.violetSoft} />
                        <TextInput
                          autoCapitalize="none"
                          autoCorrect={false}
                          keyboardType="default"
                          onBlur={onBlur}
                          onChangeText={onChange}
                          placeholder="Correo electrónico o DNI"
                          placeholderTextColor={colors.mutedText}
                          style={styles.input}
                          textContentType="username"
                          value={value}
                        />
                      </View>
                      {fieldError ? <Text style={styles.fieldError}>{fieldError.message}</Text> : null}
                    </View>
                  )}
                />

                <Controller
                  control={control}
                  name="password"
                  render={({ field: { onBlur, onChange, value }, fieldState: { error: fieldError } }) => (
                    <View>
                      <View style={[styles.inputShell, fieldError && styles.inputShellError]}>
                        <MaterialCommunityIcons name="lock-outline" size={25} color={colors.violetSoft} />
                        <TextInput
                          autoCapitalize="none"
                          onBlur={onBlur}
                          onChangeText={onChange}
                          placeholder="Contraseña"
                          placeholderTextColor={colors.mutedText}
                          secureTextEntry={!passwordVisible}
                          style={styles.input}
                          textContentType="password"
                          value={value}
                        />
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={passwordVisible ? "Ocultar contraseña" : "Mostrar contraseña"}
                          onPress={() => setPasswordVisible((current) => !current)}
                          hitSlop={8}
                        >
                          <MaterialCommunityIcons
                            name={passwordVisible ? "eye-off-outline" : "eye-outline"}
                            size={24}
                            color={colors.primary}
                          />
                        </Pressable>
                      </View>
                      {fieldError ? <Text style={styles.fieldError}>{fieldError.message}</Text> : null}
                    </View>
                  )}
                />

                <View style={styles.optionsRow}>
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: rememberMe }}
                    onPress={() => setRememberMe((current) => !current)}
                    style={styles.rememberButton}
                  >
                    <View style={[styles.checkbox, rememberMe && styles.checkboxChecked]}>
                      {rememberMe ? <MaterialCommunityIcons name="check" size={15} color="#061A3D" /> : null}
                    </View>
                    <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={styles.optionText}>
                      Recordarme
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={openResetModal}
                    hitSlop={8}
                    style={({ pressed }) => [styles.forgotButton, pressed && styles.linkPressed]}
                  >
                    <Text allowFontScaling={false} style={styles.forgotText}>
                      ¿Olvidaste tu contraseña?
                    </Text>
                  </Pressable>
                </View>

                {resetSuccess ? <Text style={styles.authSuccess}>{resetSuccess}</Text> : null}

                {error ? (
                  <Text style={styles.authError}>{error === "DNI_NOT_VERIFIED" ? DNI_NOT_VERIFIED_MESSAGE : error}</Text>
                ) : null}

                <ScalePressable disabled={isSubmitting} onPress={handleSubmit(onSubmit)} style={styles.primaryButton}>
                  <View style={styles.buttonContent}>
                    <MaterialCommunityIcons name="arrow-right" size={20} color="#FFFFFF" />
                    <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={styles.primaryText}>
                      {isSubmitting ? "Ingresando..." : "Ingresar"}
                    </Text>
                  </View>
                </ScalePressable>

                <ScalePressable onPress={() => navigation.navigate("Register")} style={styles.secondaryButton}>
                  <View style={styles.buttonContent}>
                    <MaterialCommunityIcons name="account-plus-outline" size={20} color="#FFFFFF" />
                    <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={styles.secondaryText}>
                      Registrarse
                    </Text>
                  </View>
                </ScalePressable>
              </View>
            </Animated.View>
  );

  const loginCard = (
    <View style={styles.depthLayer}>
      <View style={styles.staticContent}>{loginContent}</View>
    </View>
  );

  const content = (
    <>
      <View style={[styles.background, !isWeb && { minHeight: height }]}>
        <View pointerEvents="none" style={styles.centralGlow} />
        <View pointerEvents="none" style={styles.qArcLeft} />
        <View pointerEvents="none" style={styles.qArcRight} />
        {isWeb ? (
          loginCard
        ) : (
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            keyboardVerticalOffset={Platform.OS === "ios" ? 18 : 0}
            style={styles.keyboardAvoider}
          >
            <ScrollView
              contentContainerStyle={[styles.mobileScrollContent, { minHeight: height }]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {loginCard}
            </ScrollView>
          </KeyboardAvoidingView>
        )}
      </View>
      <Modal transparent visible={resetModalVisible} animationType="fade" onRequestClose={closeResetModal}>
        <Pressable style={styles.modalBackdrop} onPress={closeResetModal}>
          <Pressable style={[glassSurface, webPremiumShadow, styles.resetModalCard]} onPress={(event) => event.stopPropagation()}>
            <View style={styles.resetIcon}>
              <MaterialCommunityIcons name="lock-reset" size={28} color="#FF8C00" />
            </View>
            <Text style={styles.resetTitle}>Recuperar contraseña</Text>
            <Text style={styles.resetDescription}>
              Ingresá tu correo electrónico y te enviaremos un enlace para recuperar tu contraseña.
            </Text>
            <View style={[styles.resetInputShell, resetError && styles.inputShellError]}>
              <MaterialCommunityIcons name="email-outline" size={22} color={colors.primary} />
              <TextInput
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                onChangeText={(value) => {
                  setResetEmail(value);
                  if (resetError) {
                    setResetError(null);
                  }
                }}
                placeholder="correo@ejemplo.com"
                placeholderTextColor="#94A3B8"
                style={styles.resetInput}
                textContentType="emailAddress"
                value={resetEmail}
              />
            </View>
            {resetError ? <Text style={styles.resetError}>{resetError}</Text> : null}
            <View style={styles.resetActions}>
              <Pressable
                accessibilityRole="button"
                disabled={resetSubmitting}
                onPress={closeResetModal}
                style={({ pressed }) => [styles.resetSecondaryButton, pressed && styles.linkPressed]}
              >
                <Text style={styles.resetSecondaryText}>Cancelar</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={resetSubmitting}
                onPress={() => void handlePasswordReset()}
                style={({ pressed }) => [styles.resetPrimaryButton, resetSubmitting && styles.disabledButton, pressed && styles.linkPressed]}
              >
                <Text style={styles.resetPrimaryText}>{resetSubmitting ? "Enviando..." : "Enviar enlace"}</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );

  return isWeb || Platform.OS !== "ios" ? (
    <SafeAreaView style={[styles.safeArea, !isWeb && { minHeight: height }]}>{content}</SafeAreaView>
  ) : (
    <View style={[styles.iosRoot, { minHeight: height }]}>
      <StatusBar style="dark" translucent backgroundColor="transparent" />
      <View pointerEvents="none" style={styles.iosStatusBackground} />
      <SafeAreaView style={styles.safeAreaTransparent}>{content}</SafeAreaView>
    </View>
  );
};

export { SplashScreen };
export default SplashScreen;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  safeAreaTransparent: {
    flex: 1,
    backgroundColor: "transparent",
  },
  iosRoot: {
    flex: 1,
    backgroundColor: colors.background,
    overflow: "hidden",
  },
  iosStatusBackground: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.background,
  },
  background: {
    flex: 1,
    minHeight: "100%",
    backgroundColor: colors.background,
    overflow: "hidden",
  },
  keyboardAvoider: {
    flex: 1,
    minHeight: "100%",
  },
  mobileScrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    paddingBottom: Platform.OS === "ios" ? 34 : 28,
  },
  centralGlow: {
    position: "absolute",
    width: 500,
    height: 500,
    borderRadius: 250,
    backgroundColor: "rgba(109,74,255,0.20)",
    opacity: 1,
    alignSelf: "center",
    top: -80,
  },
  qArcLeft: {
    position: "absolute",
    left: -178,
    top: 24,
    width: 330,
    height: 330,
    borderRadius: 165,
    borderWidth: 40,
    borderColor: "rgba(255,140,0,0.12)",
    borderRightColor: "rgba(255,140,0,0.04)",
    backgroundColor: "transparent",
    transform: [{ rotate: "-24deg" }],
  },
  qArcRight: {
    position: "absolute",
    right: -190,
    bottom: 34,
    width: 350,
    height: 350,
    borderRadius: 175,
    borderWidth: 42,
    borderColor: "rgba(37,99,255,0.12)",
    borderLeftColor: "rgba(37,99,255,0.04)",
    backgroundColor: "transparent",
    transform: [{ rotate: "28deg" }],
  },
  depthLayer: {
    flex: 1,
    minHeight: "100%",
    backgroundColor: "transparent",
  },
  staticContent: {
    flex: 1,
    minHeight: "100%",
    width: "100%",
    justifyContent: "center",
    paddingHorizontal: 22,
    paddingVertical: Platform.OS === "web" ? 32 : 18,
  },
  content: {
    width: "100%",
    alignSelf: "center",
    maxWidth: 420,
    paddingHorizontal: 0,
    paddingBottom: 0,
    backgroundColor: "transparent",
    borderWidth: 0,
  },
  webContent: {
    maxWidth: 360,
    borderRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 18,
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
  header: {
    alignItems: "center",
  },
  logoContainer: {
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 10,
  },
  logo: {
    width: 205,
    height: 205,
    resizeMode: "contain",
  },
  brand: {
    color: colors.primary,
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    paddingHorizontal: 24,
    marginTop: 0,
    fontSize: Platform.OS === "web" ? 28 : 36,
    fontWeight: "900",
    fontFamily: undefined,
    lineHeight: Platform.OS === "web" ? 34 : 44,
    letterSpacing: 0,
    marginBottom: 6,
    includeFontPadding: true,
    flexShrink: 1,
    textAlign: "center",
  },
  subtitle: {
    ...secondaryItalic,
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    marginTop: 5,
    color: colors.mutedText,
    fontSize: Platform.OS === "web" ? 13 : 15,
    fontWeight: "600",
    lineHeight: Platform.OS === "web" ? 18 : 21,
    textAlign: "center",
    paddingHorizontal: 6,
    includeFontPadding: true,
  },
  form: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
  },
  inputShell: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    height: Platform.OS === "web" ? 52 : 62,
    marginTop: Platform.OS === "web" ? 10 : 14,
    borderRadius: Platform.OS === "web" ? 16 : 18,
    borderWidth: 1.2,
    borderColor: "rgba(18,59,122,0.10)",
    backgroundColor: "rgba(255,255,255,0.86)",
    paddingVertical: Platform.OS === "web" ? 10 : 14,
    paddingHorizontal: Platform.OS === "web" ? 15 : 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    shadowColor: "#123B7A",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.26,
    shadowRadius: 10,
    elevation: 4,
  },
  firstInput: {
    marginTop: Platform.OS === "web" ? 16 : 24,
  },
  inputShellError: {
    borderColor: "rgba(255, 167, 38, 0.9)",
  },
  input: {
    flex: 1,
    minWidth: 0,
    padding: 0,
    color: colors.text,
    fontSize: 16,
    fontWeight: "600",
    lineHeight: 22,
    includeFontPadding: true,
  },
  fieldError: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    marginTop: 6,
    color: "#FF8C00",
    fontSize: 12,
    fontWeight: "600",
    includeFontPadding: true,
    textAlign: "center",
  },
  optionsRow: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  rememberButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flexShrink: 1,
  },
  checkbox: {
    width: 19,
    height: 19,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.20)",
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: {
    borderColor: "#FF8C00",
    backgroundColor: "#FF8C00",
  },
  optionText: {
    ...secondaryItalic,
    color: colors.text,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
    includeFontPadding: true,
    flexShrink: 1,
    textAlign: "center",
  },
  forgotText: {
    color: colors.violetSoft,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
    includeFontPadding: true,
    flexShrink: 1,
    textAlign: "right",
  },
  forgotButton: {
    borderRadius: 999,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  linkPressed: {
    opacity: 0.72,
    transform: [{ scale: 0.99 }],
  },
  authError: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    marginTop: 16,
    color: "#FF8C00",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 18,
    includeFontPadding: true,
    textAlign: "center",
  },
  authSuccess: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    marginTop: 16,
    color: colors.success,
    fontSize: 13,
    fontWeight: "800",
    lineHeight: 18,
    includeFontPadding: true,
    textAlign: "center",
  },
  primaryButton: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    height: Platform.OS === "web" ? 54 : 64,
    paddingHorizontal: 20,
    marginTop: Platform.OS === "web" ? 18 : 24,
    borderRadius: Platform.OS === "web" ? 18 : 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FF8C00",
    shadowColor: "#FF8C00",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 14,
  },
  secondaryButton: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    height: Platform.OS === "web" ? 52 : 62,
    paddingHorizontal: 20,
    marginTop: Platform.OS === "web" ? 10 : 14,
    borderRadius: Platform.OS === "web" ? 18 : 20,
    borderWidth: 1.2,
    borderColor: "rgba(91,61,245,0.28)",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(91,61,245,0.92)",
    marginBottom: Platform.OS === "web" ? 8 : 40,
  },
  buttonContent: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 20,
  },
  disabledButton: {
    opacity: 0.68,
  },
  primaryText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
    lineHeight: 24,
    flexShrink: 1,
    includeFontPadding: true,
    textAlign: "center",
  },
  secondaryText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "700",
    lineHeight: 24,
    flexShrink: 1,
    includeFontPadding: true,
    textAlign: "center",
  },
  modalBackdrop: {
    flex: 1,
    padding: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(6,26,61,0.24)",
  },
  resetModalCard: {
    width: "100%",
    maxWidth: 440,
    borderRadius: 32,
    paddingHorizontal: 24,
    paddingVertical: 26,
    gap: 16,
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
    boxShadow: "0 20px 46px rgba(199,119,24,0.16), 0 10px 24px rgba(15,23,42,0.08), inset 0 0 42px rgba(255,255,255,0.34), inset 0 -26px 46px rgba(239,214,178,0.46)",
  },
  resetIcon: {
    width: 54,
    height: 54,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    backgroundColor: "rgba(255,140,0,0.14)",
    borderWidth: 1,
    borderColor: "rgba(255,140,0,0.22)",
  },
  resetTitle: {
    color: colors.primary,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "900",
    textAlign: "center",
  },
  resetDescription: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "600",
    textAlign: "center",
  },
  resetInputShell: {
    width: "100%",
    minHeight: 58,
    borderRadius: 18,
    borderWidth: 1.2,
    borderColor: "rgba(18,59,122,0.10)",
    backgroundColor: "rgba(255,255,255,0.78)",
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  resetInput: {
    flex: 1,
    minWidth: 0,
    padding: 0,
    color: colors.text,
    fontSize: 16,
    fontWeight: "600",
    lineHeight: 22,
  },
  resetError: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
  },
  resetActions: {
    flexDirection: "row",
    gap: 12,
  },
  resetSecondaryButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(91,61,245,0.10)",
    borderWidth: 1,
    borderColor: "rgba(91,61,245,0.18)",
  },
  resetSecondaryText: {
    color: colors.violetSoft,
    fontSize: 15,
    fontWeight: "900",
  },
  resetPrimaryButton: {
    flex: 1,
    minHeight: 52,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#FF8C00",
    shadowColor: "#FF8C00",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 16,
    elevation: 5,
  },
  resetPrimaryText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "900",
  },
});




