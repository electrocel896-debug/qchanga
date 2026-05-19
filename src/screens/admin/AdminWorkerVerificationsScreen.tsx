import { useCallback, useState } from "react";
import { Alert, FlatList, Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { FirebaseError } from "firebase/app";
import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from "firebase/firestore";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Screen } from "@/components/ui/Screen";
import { auth, db } from "@/config/firebase";
import { pushNotificationService } from "@/services/pushNotificationService";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { cinematicHero, glassSurface, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";

type WorkerVerificationItem = {
  id: string;
  userId: string;
  fullName: string;
  dni: string;
  role: string;
  dniImage: string;
  dniBackImage: string;
  selfieImage: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string | null;
  rejectionReason: string | null;
};

const mapVerification = (id: string, data: Record<string, unknown>): WorkerVerificationItem => ({
  id,
  userId: typeof data.userId === "string" ? data.userId : typeof data.uid === "string" ? data.uid : id,
  fullName: typeof data.fullName === "string" ? data.fullName : "",
  dni: typeof data.dni === "string" ? data.dni : "",
  role: typeof data.role === "string" ? data.role : "",
  dniImage:
    typeof data.dniFrontUrl === "string"
      ? data.dniFrontUrl
      : typeof data.dniPhotoUrl === "string"
        ? data.dniPhotoUrl
        : typeof data.dniImage === "string"
          ? data.dniImage
          : "",
  dniBackImage:
    typeof data.dniBackUrl === "string"
      ? data.dniBackUrl
      : typeof data.dniBackPhotoUrl === "string"
        ? data.dniBackPhotoUrl
        : typeof data.dniBackImage === "string"
          ? data.dniBackImage
          : "",
  selfieImage: typeof data.selfieUrl === "string" ? data.selfieUrl : "",
  status:
    data.status === "approved" || data.status === "rejected" || data.status === "pending"
      ? data.status
      : data.verificationStatus === "approved" ||
          data.verificationStatus === "rejected" ||
          data.verificationStatus === "pending"
        ? data.verificationStatus
      : "pending",
  createdAt:
    data.updatedAt && typeof (data.updatedAt as { toDate?: () => Date }).toDate === "function"
      ? (data.updatedAt as { toDate: () => Date }).toDate().toISOString()
      : data.createdAt && typeof (data.createdAt as { toDate?: () => Date }).toDate === "function"
        ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
      : null,
  rejectionReason: typeof data.rejectionReason === "string" ? data.rejectionReason : null,
});

const formatCreatedAt = (value: string | null) =>
  value ? new Date(value).toLocaleString("es-AR") : "Sin fecha";

const mapFirestoreError = (error: unknown) => {
  if (!(error instanceof FirebaseError)) {
    return "No se pudieron cargar las verificaciones.";
  }

  if (error.code === "permission-denied") {
    return "No tienes permisos para revisar verificaciones.";
  }

  return "No se pudieron cargar las verificaciones.";
};

export const AdminWorkerVerificationsScreen = () => {
  const [items, setItems] = useState<WorkerVerificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [selectedImageUri, setSelectedImageUri] = useState<string | null>(null);
  const [rejectingItem, setRejectingItem] = useState<WorkerVerificationItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const snapshot = await getDocs(
        query(
          collection(db, "worker_verifications"),
          where("status", "==", "pending"),
        ),
      );

      setItems(
        snapshot.docs.map((docSnapshot) =>
          mapVerification(docSnapshot.id, docSnapshot.data() as Record<string, unknown>),
        ),
      );
    } catch (nextError) {
      setError(mapFirestoreError(nextError));
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadItems();
      return undefined;
    }, [loadItems]),
  );

  const handleStatusUpdate = async (
    item: WorkerVerificationItem,
    status: "approved" | "rejected",
    reason?: string,
  ) => {
    if (status === "rejected" && !reason?.trim()) {
      setError("Debes escribir el motivo del rechazo.");
      return;
    }

    setProcessingId(item.id);
    setError(null);
    setSuccess(null);

    try {
      const userProfile = await userService.getProfile(item.userId);
      const reviewerId = auth.currentUser?.uid ?? null;
      const batch = writeBatch(db);
      const approvedAt = status === "approved" ? serverTimestamp() : null;
      const rejectionReason = status === "rejected" ? reason?.trim() ?? "" : null;
      const verifiedSelfieUrl = status === "approved" ? item.selfieImage.trim() : "";

      batch.update(doc(db, "worker_verifications", item.id), {
        status,
        verificationStatus: status,
        rejectionReason,
        reviewedAt: serverTimestamp(),
        reviewedBy: reviewerId,
        approvedAt,
        updatedAt: serverTimestamp(),
      });

      batch.update(doc(db, "users", item.userId), {
        verificationStatus: status,
        isIdentityVerified: status === "approved",
        canWork: status === "approved" && userProfile?.role === "worker",
        canPostJobs: status === "approved",
        kycStatus: status,
        kycProvider: "manual",
        ...(status === "approved" && verifiedSelfieUrl
          ? {
              verifiedSelfieUrl,
              profilePhotoUrl: verifiedSelfieUrl,
              profilePhotoURL: verifiedSelfieUrl,
              photoURL: verifiedSelfieUrl,
              avatarSource: "kyc_selfie",
            }
          : {}),
        verifiedAt: approvedAt,
        approvedAt,
        rejectionReason,
        reviewedAt: serverTimestamp(),
        reviewedBy: reviewerId,
        updatedAt: serverTimestamp(),
      });

      if (status === "approved" && verifiedSelfieUrl) {
        batch.set(doc(db, "publicProfiles", item.userId), {
          profilePhotoUrl: verifiedSelfieUrl,
          profilePhotoURL: verifiedSelfieUrl,
          photoURL: verifiedSelfieUrl,
          verifiedSelfieUrl,
          avatarSource: "kyc_selfie",
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }

      await batch.commit();

      if (userProfile?.pushToken) {
        await pushNotificationService.sendPushNotification({
          pushToken: userProfile.pushToken,
          title: status === "approved" ? "Verificacion aprobada" : "Verificacion rechazada",
          body:
            status === "approved"
              ? "Tu cuenta fue verificada"
              : "Tu verificación fue rechazada",
        });
      }

      setSuccess(status === "approved" ? "Verificacion aprobada." : "Verificacion rechazada.");
      await loadItems();
    } catch (nextError) {
      setError(
        nextError instanceof Error ? nextError.message : "No se pudo actualizar la verificacion.",
      );
    } finally {
      setProcessingId(null);
    }
  };

  const openRejectModal = (item: WorkerVerificationItem) => {
    setRejectingItem(item);
    setRejectionReason(item.rejectionReason ?? "");
    setError(null);
    setSuccess(null);
  };

  const closeRejectModal = () => {
    if (processingId) {
      return;
    }

    setRejectingItem(null);
    setRejectionReason("");
  };

  const submitRejection = async () => {
    if (!rejectingItem) {
      return;
    }

    if (rejectionReason.trim().length === 0) {
      setError("Debes escribir el motivo del rechazo.");
      return;
    }

    await handleStatusUpdate(rejectingItem, "rejected", rejectionReason);
    setRejectingItem(null);
    setRejectionReason("");
  };

  const confirmApproval = (item: WorkerVerificationItem) => {
    Alert.alert(
      "Confirmar aprobacion",
      "¿Confirmás que el DNI ingresado coincide con las imágenes del documento?",
      [
        {
          text: "Cancelar",
          style: "cancel",
        },
        {
          text: "Confirmar",
          onPress: () => void handleStatusUpdate(item, "approved"),
        },
      ],
    );
  };

  return (
    <Screen
      title="Verificaciones"
      subtitle="Revisa solicitudes pendientes y decide si apruebas o rechazas la identidad."
      scrollable={false}
    >
      <Button title="Actualizar" variant="secondary" onPress={() => void loadItems()} disabled={loading} />
      {loading ? <Text>Cargando verificaciones...</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}

      {!loading && items.length === 0 ? (
        <EmptyState
          title="Sin verificaciones pendientes"
          description="Las solicitudes nuevas van a aparecer aqui."
        />
      ) : null}

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        scrollEnabled={false}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
          <Card>
            <Text style={styles.itemTitle}>Solicitud pendiente</Text>
            <DetailRow label="Nombre" value={item.fullName || "Sin nombre"} />
            <View style={styles.dniReviewBox}>
              <Text style={styles.dniReviewLabel}>DNI ingresado</Text>
              <Text style={styles.dniReviewValue}>{item.dni || "Sin DNI"}</Text>
              <Text style={styles.dniReviewWarning}>
                Revisá que el DNI ingresado coincida con el número visible en el documento.
              </Text>
            </View>
            <DetailRow label="Rol" value={item.role || "Sin rol"} />
            <DetailRow label="userId" value={item.userId} />
            <DetailRow label="createdAt" value={formatCreatedAt(item.createdAt)} />
            <View style={styles.documentGrid}>
              <DocumentPreview
                label="DNI frente"
                uri={item.dniImage}
                onPress={() => setSelectedImageUri(item.dniImage)}
              />
              <DocumentPreview
                label="DNI dorso"
                uri={item.dniBackImage}
                onPress={() => setSelectedImageUri(item.dniBackImage)}
              />
              <DocumentPreview
                label="Selfie"
                uri={item.selfieImage}
                onPress={() => setSelectedImageUri(item.selfieImage)}
              />
            </View>
            <View style={styles.actions}>
              <Button
                title={processingId === item.id ? "Procesando..." : "Aprobar"}
                onPress={() => confirmApproval(item)}
                disabled={processingId !== null}
              />
              <Button
                title={processingId === item.id ? "Procesando..." : "Rechazar"}
                variant="danger"
                onPress={() => openRejectModal(item)}
                disabled={processingId !== null}
              />
            </View>
          </Card>
        )}
      />

      <Modal
        visible={selectedImageUri !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedImageUri(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            {selectedImageUri ? <Image source={{ uri: selectedImageUri }} style={styles.fullImage} /> : null}
            <Button title="Cerrar" variant="secondary" onPress={() => setSelectedImageUri(null)} />
          </View>
        </View>
      </Modal>

      <Modal
        visible={rejectingItem !== null}
        transparent
        animationType="fade"
        onRequestClose={closeRejectModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.itemTitle}>Motivo del rechazo</Text>
            <TextInput
              value={rejectionReason}
              onChangeText={setRejectionReason}
              placeholder="Escribe el motivo del rechazo"
              multiline
              style={styles.input}
              editable={processingId === null}
            />
            <Button
              title={processingId ? "Procesando..." : "Confirmar rechazo"}
              variant="danger"
              onPress={() => void submitRejection()}
              disabled={processingId !== null}
            />
            <Button title="Cerrar" variant="secondary" onPress={closeRejectModal} disabled={processingId !== null} />
          </View>
        </View>
      </Modal>
    </Screen>
  );
};

const DetailRow = ({ label, value }: { label: string; value: string }) => (
  <View style={styles.row}>
    <Text style={styles.rowLabel}>{label}</Text>
    <Text style={styles.rowValue}>{value}</Text>
  </View>
);

const DocumentPreview = ({
  label,
  uri,
  onPress,
}: {
  label: string;
  uri: string;
  onPress: () => void;
}) => (
  <Pressable onPress={uri ? onPress : undefined} style={styles.documentCard}>
    <Text style={styles.imageLabel}>{label}</Text>
    {uri ? (
      <Image source={{ uri }} style={styles.previewImage} resizeMode="cover" />
    ) : (
      <View style={[styles.previewImage, styles.missingImage]}>
        <Text style={styles.missingImageText}>Sin imagen</Text>
      </View>
    )}
    {uri ? <Text style={styles.zoomHint}>Tocar para ampliar</Text> : null}
  </Pressable>
);

const styles = StyleSheet.create({
  listContent: {
    gap: spacing.md,
    paddingBottom: spacing.md,
  },
  itemTitle: {
    color: colors.text,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "800",
  },
  row: {
    gap: spacing.xs,
  },
  rowLabel: {
    color: colors.mutedText,
    fontSize: 13,
  },
  rowValue: {
    color: colors.text,
    fontWeight: "500",
  },
  dniReviewBox: {
    gap: spacing.xs,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,140,0,0.32)",
    backgroundColor: colors.orangeSoft,
    padding: spacing.sm,
  },
  dniReviewLabel: {
    color: colors.mutedText,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  dniReviewValue: {
    color: colors.text,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "900",
  },
  dniReviewWarning: {
    color: colors.primary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "700",
  },
  previewImage: {
    width: "100%",
    height: 180,
    borderRadius: 12,
    backgroundColor: colors.border,
  },
  documentGrid: {
    gap: spacing.sm,
  },
  documentCard: {
    gap: spacing.xs,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(18,59,122,0.10)",
    backgroundColor: colors.blueSoft,
    padding: spacing.sm,
  },
  imageLabel: {
    color: colors.text,
    fontWeight: "800",
  },
  zoomHint: {
    color: colors.primaryBlue,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
  },
  missingImage: {
    alignItems: "center",
    justifyContent: "center",
  },
  missingImageText: {
    color: colors.mutedText,
    fontWeight: "700",
  },
  actions: {
    gap: spacing.sm,
  },
  input: {
    minHeight: 110,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    color: colors.text,
    textAlignVertical: "top",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(6,26,61,0.22)",
    justifyContent: "center",
    padding: spacing.md,
  },
  modalCard: {
    backgroundColor: "#F6E7D2",
    borderRadius: 30,
    padding: spacing.md,
    gap: spacing.md,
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
  fullImage: {
    width: "100%",
    height: 520,
    borderRadius: 12,
    backgroundColor: colors.border,
  },
  error: {
    color: colors.danger,
  },
  success: {
    color: colors.success,
    fontWeight: "600",
  },
});



