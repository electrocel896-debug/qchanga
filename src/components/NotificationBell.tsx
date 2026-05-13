import { useCallback, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { NavigationProp, ParamListBase, useFocusEffect, useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";

import { useAuth } from "@/hooks/useAuth";
import { notificationService } from "@/services/notificationService";
import { colors } from "@/theme/colors";
import { cinematicHero, glassSurface, webPremiumShadow } from "@/theme/premium";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { AppNotification } from "@/types/entities";

const BELL_BACKGROUND_COLOR = "#FF8C00";
const BELL_COLOR = "#FFFFFF";
const BORDER_COLOR = "#FF8C00";
const BELL_SIZE = 40;

export const NotificationBell = () => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { profile } = useAuth();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const unreadCount = notifications.filter((notification) => !notification.read).length;

  const loadNotifications = useCallback(async () => {
    if (!profile?.id) {
      setNotifications([]);
      return;
    }

    try {
      const nextNotifications = await notificationService.listByUser(profile.id);
      setNotifications(nextNotifications);
    } catch {
      setNotifications([]);
    }
  }, [profile?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadNotifications();
      return undefined;
    }, [loadNotifications]),
  );

  const markNotificationsAsReadLocally = () => {
    setNotifications((current) => current.map((notification) => ({ ...notification, read: true })));
  };

  const handleOpenNotifications = async () => {
    const nextOpen = !notificationsOpen;
    setNotificationsOpen(nextOpen);

    if (!nextOpen || !profile?.id) {
      return;
    }

    try {
      const nextNotifications = await notificationService.listByUser(profile.id);
      const hasUnreadNotifications = nextNotifications.some((notification) => !notification.read);
      setNotifications(nextNotifications.map((notification) => ({ ...notification, read: true })));

      if (!hasUnreadNotifications) {
        return;
      }

      await notificationService.markAllAsRead(profile.id);
    } catch {
      markNotificationsAsReadLocally();
      void loadNotifications();
    }
  };

  const resolveNotificationAction = (notification: AppNotification) => {
    if (notification.action) {
      return notification.action;
    }

    if (notification.type === "application" && profile?.role === "client") {
      return "view_applicants";
    }

    if (notification.type === "message") {
      return "open_chat";
    }

    if (notification.type === "payment") {
      return "view_payment";
    }

    if (notification.type === "application" || notification.type === "job") {
      return "view_job";
    }

    return null;
  };

  const getNotificationJobId = (notification: AppNotification) =>
    notification.relatedJobId ?? notification.jobId ?? notification.referenceId;

  const navigateToApplicants = (jobId: string) => {
    if (navigation.getState().routeNames.includes("ViewApplicants")) {
      navigation.navigate("ViewApplicants", { jobId });
      return;
    }

    navigation.navigate("ClientFlow", {
      screen: "ViewApplicants",
      params: { jobId },
    });
  };

  const navigateToJob = (jobId: string, notification: AppNotification) => {
    const shouldUseWorkerFlow = notification.roleTarget === "worker" || profile?.role === "worker";

    if (shouldUseWorkerFlow) {
      if (navigation.getState().routeNames.includes("WorkerJobDetail")) {
        navigation.navigate("WorkerJobDetail", { jobId });
        return;
      }

      navigation.navigate("WorkerFlow", {
        screen: "WorkerJobDetail",
        params: { jobId },
      });
      return;
    }

    if (navigation.getState().routeNames.includes("JobDetail")) {
      navigation.navigate("JobDetail", { jobId });
      return;
    }

    navigation.navigate("ClientFlow", {
      screen: "JobDetail",
      params: { jobId },
    });
  };

  const navigateToChat = (jobId: string, notification: AppNotification) => {
    const chatParams = { jobId, chatId: notification.referenceId ?? notification.jobId ?? jobId };

    if (navigation.getState().routeNames.includes("JobChat")) {
      navigation.navigate("JobChat", chatParams);
      return;
    }

    navigation.navigate("JobChat", chatParams);
  };

  const handleNotificationPress = async (notification: AppNotification) => {
    if (!notification.read) {
      setNotifications((current) =>
        current.map((item) => (item.id === notification.id ? { ...item, read: true } : item)),
      );
      await notificationService.markAsRead(notification.id);
    }

    setNotificationsOpen(false);

    const jobId = getNotificationJobId(notification);
    const action = resolveNotificationAction(notification);

    if (!jobId) {
      return;
    }

    switch (action) {
      case "view_applicants":
        navigateToApplicants(jobId);
        break;
      case "open_chat":
        navigateToChat(jobId, notification);
        break;
      case "view_job":
      case "view_payment":
      default:
        navigateToJob(jobId, notification);
        break;
    }
  };

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={notificationsOpen ? "Cerrar notificaciones" : "Abrir notificaciones"}
        onPress={() => void handleOpenNotifications()}
        style={styles.button}
      >
        <Ionicons name="notifications" size={22} color={BELL_COLOR} />
        {unreadCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
          </View>
        ) : null}
      </Pressable>
      <Modal
        transparent
        visible={notificationsOpen}
        animationType="fade"
        onRequestClose={() => setNotificationsOpen(false)}
      >
        <Pressable style={styles.overlay} onPress={() => setNotificationsOpen(false)}>
          <View style={styles.notificationsContainer} pointerEvents="box-none">
            <Pressable style={styles.panel} onPress={(event) => event.stopPropagation()}>
              <Text style={styles.panelTitle}>Notificaciones</Text>
              <ScrollView style={styles.panelList}>
                {notifications.length === 0 ? (
                  <Text style={styles.emptyText}>No tenes avisos todavia.</Text>
                ) : (
                  notifications.map((notification) => (
                    <Pressable
                      key={notification.id}
                      accessibilityRole="button"
                      onPress={() => void handleNotificationPress(notification)}
                      style={({ pressed }) => [styles.notificationItem, pressed && styles.notificationItemPressed]}
                    >
                      <Text style={styles.notificationTitle}>{notification.title}</Text>
                      <Text style={styles.notificationBody}>{notification.message}</Text>
                    </Pressable>
                  ))
                )}
              </ScrollView>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    zIndex: 20,
  },
  button: {
    width: BELL_SIZE,
    height: BELL_SIZE,
    borderRadius: BELL_SIZE / 2,
    borderWidth: 1,
    borderColor: BORDER_COLOR,
    backgroundColor: BELL_BACKGROUND_COLOR,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  badge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#FF4D4D",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xs,
  },
  badgeText: {
    color: colors.surface,
    fontSize: 10,
    fontWeight: "800",
  },
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 9998,
    backgroundColor: "rgba(6,26,61,0.18)",
  },
  notificationsContainer: {
    position: "absolute",
    top: 70,
    right: 20,
    zIndex: 9999,
    elevation: 10,
  },
  panel: {
    width: 300,
    maxHeight: 360,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: "rgba(255,145,0,0.28)",
    backgroundColor: "#F6E7D2",
    padding: spacing.md,
    shadowColor: "#C77718",
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.18,
    shadowRadius: 30,
    elevation: 14,
    ...cinematicHero,
    ...glassSurface,
    ...webPremiumShadow,
    boxShadow: "0 20px 46px rgba(199,119,24,0.16), 0 10px 24px rgba(15,23,42,0.08), inset 0 0 42px rgba(255,255,255,0.34), inset 0 -26px 46px rgba(239,214,178,0.46)",
  },
  panelTitle: {
    color: colors.primary,
    fontSize: 16,
    fontWeight: "800",
    marginBottom: spacing.sm,
  },
  panelList: {
    maxHeight: 300,
  },
  emptyText: {
    ...secondaryItalic,
    color: colors.mutedText,
  },
  notificationItem: {
    gap: 4,
    marginBottom: spacing.sm,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: "#BFDFFF",
    backgroundColor: "#EAF4FF",
  },
  notificationItemPressed: {
    opacity: 0.72,
  },
  notificationTitle: {
    color: colors.text,
    fontWeight: "700",
  },
  notificationBody: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 13,
  },
});


