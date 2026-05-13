import {
  Unsubscribe,
  collection,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";

import { db } from "@/config/firebase";

export type WorkerVerificationStatus = "pending" | "approved" | "rejected";

export type WorkerVerificationRecord = {
  id: string;
  userId: string;
  status: WorkerVerificationStatus;
  createdAt?: string | null;
  rejectionReason?: string | null;
};

export type WorkerVerificationAccess = {
  canApplyToJobs: boolean;
  status: WorkerVerificationStatus | "missing";
  message: string | null;
};

type WorkerVerificationSubscriber = (payload: {
  verification: WorkerVerificationRecord | null;
  access: WorkerVerificationAccess;
}) => void;

type WorkerVerificationListenerEntry = {
  subscribers: Set<WorkerVerificationSubscriber>;
  unsubscribe: Unsubscribe;
};

const defaultBlockedMessage = "Debes verificar tu identidad para postularte";

const mapVerification = (id: string, data: Record<string, unknown>): WorkerVerificationRecord => ({
  id,
  userId: typeof data.userId === "string" ? data.userId : "",
  status:
    data.status === "approved" || data.status === "rejected" || data.status === "pending"
      ? data.status
      : "pending",
  createdAt:
    data.createdAt && typeof (data.createdAt as { toDate?: () => Date }).toDate === "function"
      ? (data.createdAt as { toDate: () => Date }).toDate().toISOString()
      : null,
  rejectionReason: typeof data.rejectionReason === "string" ? data.rejectionReason : null,
});

const getBlockedAccess = (status: WorkerVerificationAccess["status"]): WorkerVerificationAccess => ({
  canApplyToJobs: false,
  status,
  message: defaultBlockedMessage,
});

const getAccessStateFromVerification = (
  verification: WorkerVerificationRecord | null,
): WorkerVerificationAccess => {
  if (!verification) {
    return getBlockedAccess("missing");
  }

  if (verification.status === "approved") {
    return {
      canApplyToJobs: true,
      status: "approved",
      message: null,
    };
  }

  if (verification.status === "rejected") {
    return {
      canApplyToJobs: false,
      status: "rejected",
      message: verification.rejectionReason
        ? `Tu verificacion fue rechazada. Motivo: ${verification.rejectionReason}`
        : defaultBlockedMessage,
    };
  }

  if (verification.status === "pending") {
    return {
      canApplyToJobs: false,
      status: "pending",
      message: "Tu verificacion esta en revision.",
    };
  }

  return {
    canApplyToJobs: false,
    status: "pending",
    message: "Verificación aprobada (modo prueba)",
  };
};

const verificationCache = new Map<string, WorkerVerificationRecord | null>();
const accessCache = new Map<string, WorkerVerificationAccess>();
const pendingRequests = new Map<string, Promise<WorkerVerificationRecord | null>>();
const activeListeners = new Map<string, WorkerVerificationListenerEntry>();

const getLatestVerificationQuery = (userId: string) =>
  query(
    collection(db, "worker_verifications"),
    where("userId", "==", userId),
    orderBy("createdAt", "desc"),
    limit(1),
  );

const setCachedState = (userId: string, verification: WorkerVerificationRecord | null) => {
  verificationCache.set(userId, verification);
  accessCache.set(userId, getAccessStateFromVerification(verification));
};

const notifySubscribers = (userId: string, verification: WorkerVerificationRecord | null) => {
  setCachedState(userId, verification);
  const entry = activeListeners.get(userId);

  if (!entry) {
    return;
  }

  const access = accessCache.get(userId) ?? getAccessStateFromVerification(verification);

  entry.subscribers.forEach((subscriber) => {
    subscriber({
      verification,
      access,
    });
  });
};

export const workerVerificationService = {
  invalidate(userId?: string) {
    if (!userId) {
      verificationCache.clear();
      accessCache.clear();
      pendingRequests.clear();
      return;
    }

    verificationCache.delete(userId);
    accessCache.delete(userId);
    pendingRequests.delete(userId);
  },

  subscribe(userId: string, subscriber: WorkerVerificationSubscriber) {
    const cachedVerification = verificationCache.get(userId);
    const cachedAccess = accessCache.get(userId);

    if (cachedVerification !== undefined && cachedAccess) {
      subscriber({
        verification: cachedVerification,
        access: cachedAccess,
      });
    }

    const existingEntry = activeListeners.get(userId);

    if (existingEntry) {
      existingEntry.subscribers.add(subscriber);

      return () => {
        const entry = activeListeners.get(userId);

        if (!entry) {
          return;
        }

        entry.subscribers.delete(subscriber);

        if (entry.subscribers.size === 0) {
          entry.unsubscribe();
          activeListeners.delete(userId);
        }
      };
    }

    const subscribers = new Set<WorkerVerificationSubscriber>([subscriber]);
    const unsubscribe = onSnapshot(
      getLatestVerificationQuery(userId),
      (snapshot) => {
        const firstDocument = snapshot.docs[0];
        const verification = firstDocument
          ? mapVerification(firstDocument.id, firstDocument.data() as Record<string, unknown>)
          : null;

        notifySubscribers(userId, verification);
      },
      () => {
        notifySubscribers(userId, verificationCache.get(userId) ?? null);
      },
    );

    activeListeners.set(userId, {
      subscribers,
      unsubscribe,
    });

    return () => {
      const entry = activeListeners.get(userId);

      if (!entry) {
        return;
      }

      entry.subscribers.delete(subscriber);

      if (entry.subscribers.size === 0) {
        entry.unsubscribe();
        activeListeners.delete(userId);
      }
    };
  },

  async getLatestByUserId(userId: string) {
    const cached = verificationCache.get(userId);

    if (cached !== undefined) {
      return cached;
    }

    const inFlightRequest = pendingRequests.get(userId);

    if (inFlightRequest) {
      return inFlightRequest;
    }

    const request = (async () => {
      const snapshot = await getDocs(getLatestVerificationQuery(userId));
      const firstDocument = snapshot.docs[0];
      const latestVerification = firstDocument
        ? mapVerification(firstDocument.id, firstDocument.data() as Record<string, unknown>)
        : null;

      setCachedState(userId, latestVerification);
      return latestVerification;
    })();

    pendingRequests.set(userId, request);

    try {
      return await request;
    } finally {
      pendingRequests.delete(userId);
    }
  },

  async getAccessState(userId: string): Promise<WorkerVerificationAccess> {
    const cached = accessCache.get(userId);

    if (cached) {
      return cached;
    }

    const verification = await this.getLatestByUserId(userId);
    const access = getAccessStateFromVerification(verification);
    accessCache.set(userId, access);
    return access;
  },
};
