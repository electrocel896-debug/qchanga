import {
  DocumentData,
  QueryDocumentSnapshot,
  writeBatch,
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";

import { db } from "@/config/firebase";
import { AppNotification } from "@/types/entities";
import { debugError } from "@/utils/debug";

export type CreateNotificationInput = {
  userId: string;
  type: AppNotification["type"];
  title: string;
  message?: string;
  body?: string;
  relatedJobId?: string | null;
  relatedApplicationId?: string | null;
  jobId?: string | null;
  roleTarget?: AppNotification["roleTarget"];
  action?: AppNotification["action"];
  senderId?: string | null;
  recipientId?: string | null;
};

const mapNotification = (
  snapshot: QueryDocumentSnapshot<DocumentData> | DocumentData,
  id?: string,
) => {
  const data = "data" in snapshot ? snapshot.data() : snapshot;
  const relatedJobId = data.relatedJobId ?? data.jobId ?? data.referenceId ?? null;
  const message = data.message ?? data.body ?? "";

  return {
    id: id ?? data.id,
    userId: data.userId ?? "",
    type: data.type ?? "system",
    title: data.title ?? "",
    message,
    body: data.body ?? message,
    read: Boolean(data.read),
    roleTarget: data.roleTarget ?? null,
    action: data.action ?? null,
    relatedJobId,
    relatedApplicationId: data.relatedApplicationId ?? null,
    jobId: data.jobId ?? relatedJobId,
    referenceId: data.referenceId ?? relatedJobId ?? undefined,
    senderId: data.senderId ?? null,
    recipientId: data.recipientId ?? data.userId ?? null,
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? null,
  } satisfies AppNotification;
};

export const notificationService = {
  async create(data: CreateNotificationInput) {
    const notificationRef = doc(collection(db, "notifications"));
    const message = data.message ?? data.body ?? "";
    const payload = {
      id: notificationRef.id,
      userId: data.userId,
      type: data.type,
      title: data.title,
      message,
      body: message,
      relatedJobId: data.relatedJobId ?? data.jobId ?? null,
      relatedApplicationId: data.relatedApplicationId ?? null,
      jobId: data.jobId ?? data.relatedJobId ?? null,
      referenceId: data.jobId ?? data.relatedJobId ?? null,
      roleTarget: data.roleTarget ?? null,
      action: data.action ?? null,
      senderId: data.senderId ?? null,
      recipientId: data.recipientId ?? data.userId,
      read: false,
      createdAt: serverTimestamp(),
    };

    console.log("[QCHANGA:notifications] create", {
      id: notificationRef.id,
      userId: payload.userId,
      title: payload.title,
      message: payload.message,
      type: payload.type,
      relatedJobId: payload.relatedJobId,
      relatedApplicationId: payload.relatedApplicationId,
    });

    await setDoc(notificationRef, payload);

    return notificationRef;
  },

  async listByUser(userId: string) {
    try {
      const snapshot = await getDocs(
        query(
          collection(db, "notifications"),
          where("userId", "==", userId),
        ),
      );
      const notifications = snapshot.docs
        .map((item) => mapNotification(item, item.id))
        .sort((left, right) => {
          const leftValue = left.createdAt ? Date.parse(left.createdAt) : 0;
          const rightValue = right.createdAt ? Date.parse(right.createdAt) : 0;
          return rightValue - leftValue;
        });

      console.log("[QCHANGA:notifications] list", {
        userId,
        count: notifications.length,
        unreadCount: notifications.filter((notification) => !notification.read).length,
      });

      return notifications;
    } catch (error) {
      debugError("notificationService", "listByUser:failed", error, { userId });
      throw error;
    }
  },

  async markAllAsRead(userId: string) {
    console.log("[QCHANGA:notifications] mark-all-read:start", { userId });

    try {
      const snapshot = await getDocs(
        query(
          collection(db, "notifications"),
          where("userId", "==", userId),
          where("read", "==", false),
        ),
      );

      if (snapshot.empty) {
        console.log("[QCHANGA:notifications] mark-all-read:success", {
          userId,
          count: 0,
        });
        return;
      }

      const batch = writeBatch(db);

      snapshot.docs.forEach((item) => {
        batch.update(doc(db, "notifications", item.id), {
          read: true,
          readAt: serverTimestamp(),
        });
      });

      await batch.commit();

      console.log("[QCHANGA:notifications] mark-all-read:success", {
        userId,
        count: snapshot.docs.length,
      });
    } catch (error) {
      console.error("[QCHANGA:notifications] mark-all-read:failed", {
        userId,
        error,
      });
      throw error;
    }
  },

  async markAsRead(notificationId: string) {
    try {
      await updateDoc(doc(db, "notifications", notificationId), {
        read: true,
        readAt: serverTimestamp(),
      });
    } catch (error) {
      debugError("notificationService", "markAsRead:failed", error, { notificationId });
      throw error;
    }
  },
};
