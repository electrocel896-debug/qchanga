import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { NavigationProp, ParamListBase, useFocusEffect, useNavigation } from "@react-navigation/native";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { applicationService } from "@/services/applicationService";
import { jobService } from "@/services/jobService";
import { notificationService } from "@/services/notificationService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { AppNotification } from "@/types/entities";

const READ_STATUS_LABEL = "Le\u00edda";
const UNAVAILABLE_NOTIFICATION_MESSAGE = "Esta notificaci\u00f3n ya no est\u00e1 disponible.";

const getCreatedAtLabel = (createdAt?: string | null) => {
  if (!createdAt) {
    return "Sin fecha";
  }

  return new Date(createdAt).toLocaleString("es-AR");
};

type Props = {
  detailRouteName?: "JobDetail" | "WorkerJobDetail";
};

export const NotificationsScreen = ({ detailRouteName = "JobDetail" }: Props) => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { profile } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);

    if (!profile?.id) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    try {
      setError(null);
      const nextNotifications = await notificationService.listByUser(profile.id);
      const unreadNotifications = nextNotifications.filter((notification) => !notification.read);

      if (unreadNotifications.length > 0) {
        await notificationService.markAllAsRead(profile.id);
      }

      setNotifications(nextNotifications.map((notification) => ({ ...notification, read: true })));
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudieron cargar las notificaciones.");
    } finally {
      setLoading(false);
    }
  }, [profile?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadNotifications();
      return undefined;
    }, [loadNotifications]),
  );

  const markNotificationsAsReadLocally = () => {
    setNotifications((current) => current.map((item) => ({ ...item, read: true })));
  };

  const navigateToJobDetail = (jobId: string) => {
    console.log("[QCHANGA:notifications] navigate-to-job-detail", {
      detailRouteName,
      jobId,
    });

    if (navigation.getState().routeNames.includes(detailRouteName)) {
      navigation.navigate(detailRouteName, { jobId });
      return;
    }

    if (detailRouteName === "WorkerJobDetail") {
      navigation.navigate("WorkerFlow", {
        screen: "WorkerJobDetail",
        params: { jobId },
      });
      return;
    }

    navigation.navigate("ClientFlow", {
      screen: "JobDetail",
      params: { jobId },
    });
  };

  const navigateToApplicants = (jobId: string) => {
    console.log("[QCHANGA:notifications] navigate-to-applicants", { jobId });

    if (navigation.getState().routeNames.includes("ViewApplicants")) {
      navigation.navigate("ViewApplicants", { jobId });
      return;
    }

    navigation.navigate("ClientFlow", {
      screen: "ViewApplicants",
      params: { jobId },
    });
  };

  const navigateToChat = (jobId: string, notification?: AppNotification) => {
    console.log("[QCHANGA:notifications] navigate-to-chat", {
      detailRouteName,
      jobId,
    });

    const chatParams = { jobId, chatId: notification?.referenceId ?? notification?.jobId ?? jobId };

    if (navigation.getState().routeNames.includes("JobChat")) {
      navigation.navigate("JobChat", chatParams);
      return;
    }

    navigation.navigate("JobChat", chatParams);
  };

  const resolveNotificationAction = (notification: AppNotification) => {
    if (notification.action) {
      return notification.action;
    }

    if (notification.type === "application" && profile?.role === "client") {
      return "view_applicants";
    }

    if (notification.type === "application") {
      return "view_job";
    }

    if (notification.type === "payment") {
      return "view_payment";
    }

    if (notification.type === "job") {
      return "view_job";
    }

    if (notification.type === "message") {
      return "open_chat";
    }

    return null;
  };

  const handleOpen = async (notification: AppNotification) => {
    setProcessingId(notification.id);
    setError(null);

    try {
      console.log("[QCHANGA:notifications] item-pressed", {
        id: notification.id,
        type: notification.type,
        read: notification.read,
      });

      if (!notification.read && profile?.id) {
        await notificationService.markAllAsRead(profile.id);
        markNotificationsAsReadLocally();
      }

      const jobId = notification.relatedJobId ?? notification.jobId ?? notification.referenceId;

      if (!jobId) {
        console.log("[QCHANGA:notifications] missing-job-id", {
          id: notification.id,
          type: notification.type,
        });
        return;
      }

      const job = await jobService.getJob(jobId);

      console.log("[QCHANGA:notifications] target-job-loaded", {
        id: notification.id,
        jobId,
        found: Boolean(job),
        clientId: job?.clientId ?? null,
        selectedWorkerId: job?.selectedWorkerId ?? null,
        currentUserId: profile?.id ?? null,
      });

      if (!job || !profile?.id) {
        console.log("[QCHANGA:notifications] permission-denied-target", {
          id: notification.id,
          jobId,
          reason: "missing-job-or-profile",
        });
        setError(UNAVAILABLE_NOTIFICATION_MESSAGE);
        return;
      }

      const isClient = job.clientId === profile.id;
      const isSelectedWorker = job.selectedWorkerId === profile.id;
      const application =
        !isClient && !isSelectedWorker
          ? await applicationService.getByJobAndWorker(jobId, profile.id)
          : null;
      const isApplicant = Boolean(application);

      if (!isClient && !isSelectedWorker && !isApplicant) {
        console.log("[QCHANGA:notifications] permission-denied-target", {
          id: notification.id,
          jobId,
          currentUserId: profile.id,
          clientId: job.clientId,
          selectedWorkerId: job.selectedWorkerId,
        });
        setError(UNAVAILABLE_NOTIFICATION_MESSAGE);
        return;
      }

      const action = resolveNotificationAction(notification);

      console.log("[QCHANGA:notifications] action-route", {
        id: notification.id,
        type: notification.type,
        action,
        role: profile.role,
        isClient,
        isSelectedWorker,
        isApplicant,
        jobId,
      });

      if (action === "view_applicants") {
        if (!isClient) {
          console.log("[QCHANGA:notifications] permission-denied-target", {
            id: notification.id,
            jobId,
            action,
            reason: "not-client-owner",
          });
          setError(UNAVAILABLE_NOTIFICATION_MESSAGE);
          return;
        }

        navigateToApplicants(jobId);
        return;
      }

      if (action === "open_chat") {
        if (isClient || isSelectedWorker) {
          navigateToChat(jobId, notification);
          return;
        }

        console.log("[QCHANGA:notifications] open-chat-failed", {
          id: notification.id,
          jobId,
          currentUserId: profile.id,
          clientId: job.clientId,
          selectedWorkerId: job.selectedWorkerId,
          reason: "not-chat-participant",
        });
        setError(UNAVAILABLE_NOTIFICATION_MESSAGE);
        return;
      }

      if (action === "view_job" || action === "view_payment") {
        if (isClient) {
          navigateToJobDetail(jobId);
          return;
        }

        if (isSelectedWorker || isApplicant) {
          if (detailRouteName === "JobDetail") {
            navigation.navigate("WorkerFlow", {
              screen: "WorkerJobDetail",
              params: { jobId },
            });
            return;
          }

          navigateToJobDetail(jobId);
          return;
        }
      }

      if (notification.type === "application") {
        if (isClient) {
          navigateToApplicants(jobId);
          return;
        }

        navigateToJobDetail(jobId);
        return;
      }
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo abrir la notificacion.");
    } finally {
      setProcessingId(null);
    }
  };

  console.log("[QCHANGA:notifications] render-clean");

  return (
    <Screen title="Notificaciones" subtitle="Avisos de postulaciones, mensajes, estados y reseñas.">
      {loading ? <Text>Cargando notificaciones...</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!loading && notifications.length === 0 ? (
        <EmptyState title="No tenes avisos todavia" description="Cuando haya novedades, apareceran aca." />
      ) : null}
      {notifications.map((notification) => (
        <Pressable
          key={notification.id}
          onPress={() => void handleOpen(notification)}
          disabled={processingId === notification.id}
        >
          <Card style={styles.notificationCard}>
            <View style={styles.row}>
              <Text style={styles.title}>{notification.title}</Text>
              <View style={[styles.dot, notification.read ? styles.dotRead : styles.dotUnread]} />
            </View>
            <Text style={styles.body}>{notification.message}</Text>
            <Text style={styles.meta}>Tipo: {notification.type}</Text>
            <Text style={styles.meta}>Fecha: {getCreatedAtLabel(notification.createdAt)}</Text>
            <Text style={styles.read}>{READ_STATUS_LABEL}</Text>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
};

const styles = StyleSheet.create({
  notificationCard: {
    backgroundColor: "#EAF4FF",
    borderWidth: 1,
    borderColor: "#BFDFFF",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 7,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  title: {
    flex: 1,
    color: colors.text,
    fontWeight: "800",
  },
  body: {
    ...secondaryItalic,
    color: colors.text,
    lineHeight: 19,
  },
  meta: {
    ...secondaryItalic,
    color: colors.mutedText,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  dotUnread: {
    backgroundColor: colors.primary,
  },
  dotRead: {
    backgroundColor: colors.border,
  },
  read: {
    color: colors.mutedText,
  },
  error: {
    color: colors.danger,
  },
});



