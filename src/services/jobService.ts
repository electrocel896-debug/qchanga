import { FirebaseError } from "firebase/app";
import {
  DocumentData,
  QueryDocumentSnapshot,
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  where,
} from "firebase/firestore";

import { db } from "@/config/firebase";
import { getCategoryLabel, normalizeJobCategory } from "@/constants/categories";
import { calculateJobTotal, calculateWorkedMinutes, canMarkJobPaid, getStatusLabel, isJobPaymentDue } from "@/constants/job";
import { calculateEstimatedTotal, getHourlyRateForCategory } from "@/constants/rates";
import { auth } from "@/config/firebase";
import { Job, JobPaymentStatus, JobStatus } from "@/types/entities";
import { debugError, debugLog } from "@/utils/debug";
import { userService } from "@/services/userService";
import { notificationService } from "@/services/notificationService";

export type CreateJobInput = Omit<
  Job,
  | "id"
  | "applicantsCount"
  | "startedAt"
  | "completedAt"
  | "archived"
  | "finalTotal"
  | "workedMinutes"
  | "paymentConfirmedAt"
  | "createdAt"
  | "updatedAt"
>;
export type UpdateJobStatusInput = {
  jobId: string;
  nextStatus: JobStatus;
  actorUserId: string;
};
export type UpdateJobPaymentInput = {
  jobId: string;
  actorUserId: string;
  paymentStatus: JobPaymentStatus;
  paymentPreferenceId?: string | null;
};
type ListJobsByClientScope = "active" | "history" | "all";

type ListJobsByClientOptions = {
  scope?: ListJobsByClientScope;
  includeArchived?: boolean;
};

const ACTIVE_CLIENT_JOB_STATUSES: JobStatus[] = ["open", "assigned", "in_progress"];
const HISTORY_CLIENT_JOB_STATUSES: JobStatus[] = ["completed", "cancelled"];

const mapJobError = (error: unknown) => {
  if (!(error instanceof FirebaseError)) {
    return "No se pudo procesar la changa.";
  }

  switch (error.code) {
    case "permission-denied":
      return "No tienes permisos para operar sobre esta changa.";
    case "not-found":
      return "La changa solicitada no existe.";
    case "unavailable":
      return "Firestore no esta disponible en este momento.";
    default:
      return "Ocurri un error al operar sobre changas.";
  }
};

const mapJob = (snapshot: QueryDocumentSnapshot<DocumentData> | DocumentData, id?: string) => {
  const data = "data" in snapshot ? snapshot.data() : snapshot;
  const category = normalizeJobCategory(typeof data.category === "string" ? data.category : null);

  return {
    id: id ?? data.id,
    clientId: data.clientId ?? "",
    title: data.title ?? "",
    category,
    categoryLabel: typeof data.categoryLabel === "string" ? data.categoryLabel : getCategoryLabel(category),
    description: data.description ?? "",
    latitude: typeof data.latitude === "number" ? data.latitude : null,
    longitude: typeof data.longitude === "number" ? data.longitude : null,
    location:
      typeof data.location?.lat === "number" && typeof data.location?.lng === "number"
        ? { lat: data.location.lat, lng: data.location.lng }
        : null,
    locationConfirmed: data.locationConfirmed === true,
    locationText: data.locationText ?? data.address ?? "",
    fullAddress: data.fullAddress ?? data.formattedAddress ?? data.locationText ?? "",
    formattedAddress: data.formattedAddress ?? data.fullAddress ?? data.locationText ?? "",
    address: data.address ?? "",
    city: data.city ?? "",
    province: data.province ?? "",
    estimatedHours: typeof data.estimatedHours === "number" ? data.estimatedHours : null,
    hourlyRate: typeof data.hourlyRate === "number" ? data.hourlyRate : null,
    estimatedTotal: typeof data.estimatedTotal === "number" ? data.estimatedTotal : null,
    fixedPrice: typeof data.fixedPrice === "number" ? data.fixedPrice : null,
    paymentMethod: data.paymentMethod ?? "to_agree",
    paymentStatus: data.paymentStatus ?? "pending",
    paymentPreferenceId: data.paymentPreferenceId ?? null,
    paidAt: data.paidAt?.toDate?.()?.toISOString?.() ?? null,
    paymentConfirmedAt: data.paymentConfirmedAt?.toDate?.()?.toISOString?.() ?? null,
    scheduledDate: data.scheduledDate ?? "",
    images: Array.isArray(data.images)
      ? data.images.filter((item: unknown) => typeof item === "string")
      : [],
    status: data.status ?? "open",
    selectedWorkerId: data.selectedWorkerId ?? data.activeWorkerId ?? null,
    applicantsCount: typeof data.applicantsCount === "number" ? data.applicantsCount : 0,
    startedAt: data.startedAt?.toDate?.()?.toISOString?.() ?? null,
    completedAt: data.completedAt?.toDate?.()?.toISOString?.() ?? null,
    cancelledAt: data.cancelledAt?.toDate?.()?.toISOString?.() ?? null,
    stoppedBy: typeof data.stoppedBy === "string" ? data.stoppedBy : null,
    stopReason: typeof data.stopReason === "string" ? data.stopReason : null,
    archived: data.archived === true,
    finalTotal: typeof data.finalTotal === "number" ? data.finalTotal : null,
    workedMinutes: typeof data.workedMinutes === "number" ? data.workedMinutes : null,
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? null,
    updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? null,
  } satisfies Job;
};

const sortJobsByDate = (jobs: Job[]) =>
  [...jobs].sort((left, right) => {
    const leftValue = left.createdAt ? Date.parse(left.createdAt) : 0;
    const rightValue = right.createdAt ? Date.parse(right.createdAt) : 0;
    return rightValue - leftValue;
  });

const logSkippedOrphanJob = (job: Job, reason: string) => {
  console.log("[QCHANGA:jobService] skipped orphan job", {
    jobId: job.id,
    clientId: job.clientId,
    reason,
  });
};

const getOpenJobClientSkipReason = async (job: Job) => {
  if (!job.clientId) {
    return "missing-clientId";
  }

  const clientSnapshot = await getDoc(doc(db, "publicProfiles", job.clientId));

  if (!clientSnapshot.exists()) {
    return "missing-client";
  }

  return null;
};

const filterVisibleOpenJobs = async (jobs: Job[]) => {
  const checkedJobs = await Promise.all(
    jobs.map(async (job) => {
      try {
        const skipReason = await getOpenJobClientSkipReason(job);

        if (skipReason) {
          logSkippedOrphanJob(job, skipReason);
          return null;
        }

        return job;
      } catch (error) {
        debugError("jobService", "filterVisibleOpenJobs:clientCheckFailed", error, {
          jobId: job.id,
          clientId: job.clientId,
        });
        return job;
      }
    }),
  );

  return checkedJobs.filter((job): job is Job => job !== null);
};

const isHistoryClientJob = (job: Job) =>
  job.archived === true ||
  HISTORY_CLIENT_JOB_STATUSES.includes(job.status) ||
  (job.paymentStatus === "paid" && isJobPaymentDue(job));

const filterJobsByClientScope = (
  jobs: Job[],
  { scope = "active", includeArchived = false }: ListJobsByClientOptions = {},
) => {
  const visibleJobs = includeArchived ? jobs : jobs.filter((job) => job.archived !== true);

  switch (scope) {
    case "history":
      return visibleJobs.filter(isHistoryClientJob);
    case "all":
      return visibleJobs;
    case "active":
    default:
      return visibleJobs.filter((job) => ACTIVE_CLIENT_JOB_STATUSES.includes(job.status));
  }
};

const canArchiveJob = (job: Job) => isHistoryClientJob(job);

const migrateLegacyWorkerAssignment = async (jobId: string, data: DocumentData) => {
  const legacyWorkerId = typeof data.activeWorkerId === "string" ? data.activeWorkerId : null;
  const selectedWorkerId = typeof data.selectedWorkerId === "string" ? data.selectedWorkerId : null;

  if (!legacyWorkerId) {
    return;
  }

  await updateDoc(doc(db, "jobs", jobId), {
    selectedWorkerId: legacyWorkerId,
    activeWorkerId: deleteField(),
    updatedAt: serverTimestamp(),
  });

  console.log("[DEBUG job]", {
    id: jobId,
    status: typeof data.status === "string" ? data.status : null,
    selectedWorkerId: selectedWorkerId ?? legacyWorkerId,
    activeWorkerId: legacyWorkerId,
  });
};

const normalizeInconsistentJobState = async (jobId: string, data: DocumentData) => {
  const status = typeof data.status === "string" ? data.status : null;
  const selectedWorkerId = typeof data.selectedWorkerId === "string" ? data.selectedWorkerId : null;

  if (status !== "assigned" || selectedWorkerId !== null) {
    return data;
  }

  console.log("[QCHANGA:jobService] job-state-inconsistent", {
    jobId,
    status,
    selectedWorkerId,
  });

  await updateDoc(doc(db, "jobs", jobId), {
    status: "open",
    updatedAt: serverTimestamp(),
  });

  return {
    ...data,
    status: "open",
  };
};

const canCancelJob = (job: Job) => {
  if (job.status === "in_progress") {
    return false;
  }

  if (job.status === "completed") {
    return false;
  }

  return true;
};

const validateCreateJobPayload = (payload: {
  clientId: string;
  title: string;
  category: string;
  categoryLabel: string;
  description: string;
  latitude: number | null;
  longitude: number | null;
  location?: { lat: number; lng: number } | null;
  locationText: string;
  fullAddress?: string;
  formattedAddress?: string;
  address: string;
  city: string;
  province: string;
  estimatedHours: number | null;
  hourlyRate: number | null;
  estimatedTotal: number | null;
  fixedPrice: number | null;
  paymentMethod: string;
  paymentStatus: JobPaymentStatus;
  paymentPreferenceId: string | null;
  paidAt: null;
  scheduledDate: string;
  images: string[];
  status: string;
  selectedWorkerId: string | null;
  applicantsCount: number;
}) => {
  if (payload.title.length < 5) {
    throw new Error("Rules reject jobs.create: title debe tener al menos 5 caracteres.");
  }

  if (payload.category.length < 2 || payload.categoryLabel.length < 2) {
    throw new Error("Rules reject jobs.create: category y categoryLabel son obligatorios.");
  }

  if (payload.description.length < 15) {
    throw new Error("Rules reject jobs.create: description debe tener al menos 15 caracteres.");
  }

  if (payload.address.length < 2) {
    throw new Error("Rules reject jobs.create: address debe tener al menos 2 caracteres.");
  }

  if (payload.locationText.length < 5) {
    throw new Error("Rules reject jobs.create: locationText debe tener al menos 5 caracteres.");
  }

  if (payload.city.length < 2) {
    throw new Error("Rules reject jobs.create: city debe tener al menos 2 caracteres.");
  }

  if (payload.province.length < 2) {
    throw new Error("Rules reject jobs.create: province debe tener al menos 2 caracteres.");
  }

  if (
    (payload.latitude !== null && typeof payload.latitude !== "number") ||
    (payload.longitude !== null && typeof payload.longitude !== "number")
  ) {
    throw new Error("La ubicacion debe ser numerica o quedar sin coordenadas.");
  }

  if (payload.estimatedHours === null || payload.estimatedHours <= 0) {
    throw new Error("Rules reject jobs.create: estimatedHours debe ser mayor a cero.");
  }

  if (payload.hourlyRate === null || payload.hourlyRate <= 0) {
    throw new Error("Rules reject jobs.create: hourlyRate debe ser mayor a cero.");
  }

  if (payload.estimatedTotal !== payload.hourlyRate * payload.estimatedHours) {
    throw new Error("Rules reject jobs.create: estimatedTotal no coincide con tarifa y horas.");
  }

  if (payload.fixedPrice !== null) {
    throw new Error("Rules reject jobs.create: fixedPrice debe ser null para changas nuevos.");
  }

  if (!["cash", "transfer", "to_agree"].includes(payload.paymentMethod)) {
    throw new Error("Rules reject jobs.create: paymentMethod invalido.");
  }

  if (payload.paymentStatus !== "pending") {
    throw new Error("Rules reject jobs.create: paymentStatus debe ser pending.");
  }

  if (payload.paymentPreferenceId !== null || payload.paidAt !== null) {
    throw new Error("Rules reject jobs.create: datos de pago iniciales invalidos.");
  }

  if (payload.scheduledDate.length < 8) {
    throw new Error("Rules reject jobs.create: scheduledDate debe tener al menos 8 caracteres.");
  }

  if (payload.status !== "open") {
    throw new Error("Rules reject jobs.create: status debe ser open.");
  }

  if (payload.selectedWorkerId !== null) {
    throw new Error("Rules reject jobs.create: selectedWorkerId debe ser null.");
  }

  if (payload.applicantsCount !== 0) {
    throw new Error("Rules reject jobs.create: applicantsCount debe ser 0.");
  }

  if (!Array.isArray(payload.images)) {
    throw new Error("Rules reject jobs.create: images debe ser un array.");
  }

  const nullableNumberFields = [
    ["estimatedHours", payload.estimatedHours],
    ["hourlyRate", payload.hourlyRate],
    ["estimatedTotal", payload.estimatedTotal],
    ["fixedPrice", payload.fixedPrice],
    ["latitude", payload.latitude],
    ["longitude", payload.longitude],
  ] as const;

  nullableNumberFields.forEach(([field, value]) => {
    if (value !== null && typeof value !== "number") {
      throw new Error(`Rules reject jobs.create: ${field} debe ser number o null.`);
    }
  });
};

export const jobService = {
  async createJob(data: CreateJobInput) {
    console.log("[QCHANGA:jobService] createJob:start", {
      clientId: data.clientId,
      payload: data,
    });

    try {
      const currentUserId = auth.currentUser?.uid ?? null;

      if (!currentUserId) {
        throw new Error("No hay una sesi activa en Firebase Auth.");
      }

      if (currentUserId !== data.clientId) {
        throw new Error("La sesi activa no coincide con el solicitante que intenta publicar.");
      }

      const profile = await userService.getProfile(currentUserId);

      if (!profile) {
        throw new Error("No existe el perfil del solicitante en Firestore.");
      }

      if (!profile.canHire) {
        throw new Error("Tu cuenta no esta habilitada para crear changas.");
      }

      if (profile.blocked) {
        throw new Error("Tu cuenta esta bloqueada y no puede crear changas.");
      }

      debugLog("jobService", "createJob:capabilityCheck", {
        profileRole: profile.role,
        canHire: profile.canHire,
        authUid: auth.currentUser?.uid ?? null,
        projectId: db.app.options.projectId,
      });

      const category = normalizeJobCategory(data.category);
      const categoryLabel = data.categoryLabel?.trim() || getCategoryLabel(category);
      const estimatedHours = data.estimatedHours ?? 0;
      const hourlyRate = getHourlyRateForCategory(category);
      const estimatedTotal = calculateEstimatedTotal(category, estimatedHours);

      const payload = {
        clientId: data.clientId,
        title: data.title.trim(),
        category,
        categoryLabel,
        description: data.description.trim(),
        latitude: data.latitude ?? null,
        longitude: data.longitude ?? null,
        location:
          typeof data.latitude === "number" && typeof data.longitude === "number"
            ? { lat: data.latitude, lng: data.longitude }
            : data.location ?? null,
        locationText: data.locationText.trim(),
        fullAddress: data.fullAddress?.trim() ?? data.locationText.trim(),
        formattedAddress: data.formattedAddress?.trim() ?? data.fullAddress?.trim() ?? data.locationText.trim(),
        address: data.address.trim(),
        city: data.city.trim(),
        province: data.province.trim(),
        estimatedHours,
        hourlyRate,
        estimatedTotal,
        fixedPrice: null,
        paymentMethod: data.paymentMethod,
        paymentStatus: "pending" as const,
        paymentPreferenceId: null,
        paidAt: null,
        paymentConfirmedAt: null,
        scheduledDate: data.scheduledDate.trim(),
        images: Array.isArray(data.images) ? data.images : [],
        status: data.status,
        selectedWorkerId: data.selectedWorkerId ?? null,
        applicantsCount: 0,
        archived: false,
        startedAt: null,
        completedAt: null,
        finalTotal: null,
        workedMinutes: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      console.log("[QCHANGA:jobService] createJob:payload", {
        locationText: payload.locationText,
        latitude: payload.latitude,
        longitude: payload.longitude,
      });
      console.log("[QCHANGA:jobService] createJob:location", {
        address: payload.address,
        city: payload.city,
        province: payload.province,
        locationText: payload.locationText,
        latitude: payload.latitude,
        longitude: payload.longitude,
      });
      debugLog("jobService", "createJob:payload", payload);
      validateCreateJobPayload(payload);

      return await addDoc(collection(db, "jobs"), payload);
    } catch (error) {
      const normalizedError =
        error instanceof Error
          ? {
              code: (error as Error & { code?: string }).code ?? null,
              message: error.message,
              name: error.name,
            }
          : {
              code: null,
              message: String(error),
              name: null,
            };

      console.error("[QCHANGA:jobService] createJob:failed", {
        clientId: data.clientId,
        authUid: auth.currentUser?.uid ?? null,
        ...normalizedError,
      });
      debugError("jobService", "createJob:failed", error, {
        clientId: data.clientId,
        authUid: auth.currentUser?.uid ?? null,
      });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }

      throw new Error(mapJobError(error));
    }
  },

  async listOpenJobs() {
    try {
      const authUid = auth.currentUser?.uid ?? null;
      const workerProfile = authUid ? await userService.getProfile(authUid) : null;

      debugLog("jobService", "listOpenJobs:capabilityCheck", {
        authUid,
        projectId: db.app.options.projectId,
        workerProfileRole: workerProfile?.role ?? null,
        canWork: workerProfile?.canWork ?? null,
      });

      const snapshot = await getDocs(
        query(collection(db, "jobs"), where("status", "==", "open")),
      );
      const normalizedDocs = await Promise.all(
        snapshot.docs.map(async (item) => {
          await migrateLegacyWorkerAssignment(item.id, item.data());
          return [item.id, await normalizeInconsistentJobState(item.id, item.data())] as const;
        }),
      );
      debugLog("jobService", "listOpenJobs:count", {
        count: snapshot.docs.length,
        ids: snapshot.docs.map((item) => item.id),
      });
      const jobs = normalizedDocs.map(([id, data]) => mapJob(data, id));
      return sortJobsByDate(await filterVisibleOpenJobs(jobs));
    } catch (error) {
      debugError("jobService", "listOpenJobs:failed", error);
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }

      throw new Error(mapJobError(error));
    }
  },

  subscribeOpenJobs(onNext: (jobs: Job[]) => void, onError: (message: string) => void) {
    return onSnapshot(
      query(collection(db, "jobs"), where("status", "==", "open")),
      (snapshot) => {
        void (async () => {
          const normalizedDocs = await Promise.all(
            snapshot.docs.map(async (item) => {
              await migrateLegacyWorkerAssignment(item.id, item.data());
              return [item.id, await normalizeInconsistentJobState(item.id, item.data())] as const;
            }),
          );
          const jobs = sortJobsByDate(
            await filterVisibleOpenJobs(normalizedDocs.map(([id, data]) => mapJob(data, id))),
          );
          debugLog("jobService", "subscribeOpenJobs:count", {
            count: jobs.length,
            ids: jobs.map((job) => job.id),
          });
          onNext(jobs);
        })().catch((error) => {
          debugError("jobService", "subscribeOpenJobs:failed", error);
          onError(mapJobError(error));
        });
      },
      (error) => {
        debugError("jobService", "subscribeOpenJobs:failed", error);
        onError(mapJobError(error));
      },
    );
  },

  async listJobsByClient(clientId: string, options?: ListJobsByClientOptions) {
    try {
      const snapshot = await getDocs(
        query(collection(db, "jobs"), where("clientId", "==", clientId)),
      );
      const normalizedDocs = await Promise.all(
        snapshot.docs.map(async (item) => {
          await migrateLegacyWorkerAssignment(item.id, item.data());
          return [item.id, await normalizeInconsistentJobState(item.id, item.data())] as const;
        }),
      );
      const jobs = sortJobsByDate(normalizedDocs.map(([id, data]) => mapJob(data, id)));
      return filterJobsByClientScope(jobs, options);
    } catch (error) {
      debugError("jobService", "listJobsByClient:failed", error, { clientId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async archiveJob(jobId: string) {
    try {
      const actorUserId = auth.currentUser?.uid;

      if (!actorUserId) {
        throw new Error("No hay una sesi valida para archivar la changa.");
      }

      const job = await this.getJob(jobId);

      if (!job) {
        throw new Error("La changa solicitada no existe.");
      }

      if (job.clientId !== actorUserId) {
        throw new Error("Solo el solicitante creador puede archivar esta changa.");
      }

      if (!canArchiveJob(job)) {
        throw new Error("Solo se pueden archivar changas finalizadas, pagadas o canceladas.");
      }

      await updateDoc(doc(db, "jobs", jobId), {
        archived: true,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      debugError("jobService", "archiveJob:failed", error, { jobId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async listJobsBySelectedWorker(workerId: string) {
    try {
      const [selectedSnapshot, legacySnapshot] = await Promise.all([
        getDocs(query(collection(db, "jobs"), where("selectedWorkerId", "==", workerId))),
        getDocs(query(collection(db, "jobs"), where("activeWorkerId", "==", workerId))),
      ]);
      await Promise.all([
        ...selectedSnapshot.docs.map((item) => migrateLegacyWorkerAssignment(item.id, item.data())),
        ...legacySnapshot.docs.map((item) => migrateLegacyWorkerAssignment(item.id, item.data())),
      ]);
      const assignedStatuses: JobStatus[] = ["assigned", "in_progress", "completed"];
      const mergedDocs = new Map<string, QueryDocumentSnapshot<DocumentData> | DocumentData>();
      selectedSnapshot.docs.forEach((item) => mergedDocs.set(item.id, item));
      legacySnapshot.docs.forEach((item) => mergedDocs.set(item.id, item));
      const jobs = [...mergedDocs.entries()]
        .map(([id, item]) => mapJob(item, id))
        .filter((job) => assignedStatuses.includes(job.status));

      return sortJobsByDate(jobs);
    } catch (error) {
      debugError("jobService", "listJobsBySelectedWorker:failed", error, { workerId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async getJob(jobId: string) {
    try {
      const snapshot = await getDoc(doc(db, "jobs", jobId));
      if (!snapshot.exists()) {
        return null;
      }

      const data = snapshot.data();
      console.log("[DEBUG job]", {
        id: snapshot.id,
        status: data.status ?? null,
        selectedWorkerId: data.selectedWorkerId ?? null,
        activeWorkerId: data.activeWorkerId ?? null,
      });

      await migrateLegacyWorkerAssignment(snapshot.id, data);
      const normalizedData = await normalizeInconsistentJobState(snapshot.id, data);

      return mapJob(normalizedData, snapshot.id);
    } catch (error) {
      debugError("jobService", "getJob:failed", error, { jobId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async updateJobStatus({ jobId, nextStatus, actorUserId }: UpdateJobStatusInput) {
    try {
      debugLog("jobService", "updateJobStatus:start", {
        jobId,
        nextStatus,
        actorUserId,
      });
      const job = await this.getJob(jobId);

      if (!job) {
        throw new Error("La changa solicitada no existe.");
      }

      const isClient = job.clientId === actorUserId;
      const isSelectedWorker = job.selectedWorkerId === actorUserId;

      if (!isClient && !isSelectedWorker) {
        throw new Error("No tienes permisos para cambiar el estado de esta changa.");
      }

      const isValidTransition =
        (["open", "assigned", "in_progress"].includes(job.status) && nextStatus === "cancelled" && isClient);

      if (!isValidTransition) {
        throw new Error("No se puede realizar ese cambio de estado.");
      }

      await updateDoc(doc(db, "jobs", jobId), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });

      const recipientId = isSelectedWorker ? job.clientId : job.selectedWorkerId;

      if (recipientId) {
        await notificationService.create({
          userId: recipientId,
          type: "job",
          title: "Estado de la changa actualizado",
          body: `La changa "${job.title}" cambió a ${getStatusLabel(nextStatus)}.`,
          jobId,
          roleTarget: recipientId === job.clientId ? "client" : "worker",
          action: "view_job",
        });
      }
    } catch (error) {
      debugError("jobService", "updateJobStatus:failed", error, {
        jobId,
        nextStatus,
        actorUserId,
      });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async cancelJob(jobId: string) {
    try {
      console.log("[QCHANGA:jobService] cancelJob:start", {
        jobId,
        uid: auth.currentUser?.uid ?? null,
      });

      const actorUserId = auth.currentUser?.uid;

      if (!actorUserId) {
        throw new Error("No hay una sesi valida para cancelar la changa.");
      }

      const job = await this.getJob(jobId);

      if (!job) {
        throw new Error("La changa solicitada no existe.");
      }

      if (job.clientId !== actorUserId) {
        throw new Error("Solo el solicitante creador puede cancelar esta changa.");
      }

      if (!canCancelJob(job)) {
        console.log("[QCHANGA:jobService] cancelJob:blocked", {
          jobId,
          status: job.status,
          selectedWorkerId: job.selectedWorkerId,
        });
        throw new Error("No podés cancelar una changa en curso o finalizada.");
      }

      const batch = writeBatch(db);
      const relatedApplicationsSnapshot = await getDocs(
        query(collection(db, "applications"), where("jobId", "==", jobId)),
      );

      relatedApplicationsSnapshot.docs
        .map((snapshot) => ({
          id: snapshot.id,
          status: snapshot.data().status ?? "pending",
        }))
        .forEach((application) => {
          if (application.status === "accepted") {
            batch.update(doc(db, "applications", application.id), {
              status: "cancelled",
              updatedAt: serverTimestamp(),
            });
            return;
          }

          if (application.status === "pending") {
            batch.update(doc(db, "applications", application.id), {
              status: "rejected",
              updatedAt: serverTimestamp(),
            });
          }
        });

      console.log("[QCHANGA:jobService] cancelJob:allowed", {
        jobId,
        status: job.status,
        selectedWorkerId: job.selectedWorkerId,
      });

      if (job.status === "assigned" && job.selectedWorkerId) {
        const notificationText = "La changa fue cancelada antes de iniciar.";
        batch.set(doc(collection(db, "notifications")), {
          userId: job.selectedWorkerId,
          type: "payment",
          title: "La changa fue cancelada antes de iniciar",
          message: notificationText,
          body: notificationText,
          relatedJobId: jobId,
          relatedApplicationId: null,
          jobId,
          referenceId: jobId,
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      batch.update(doc(db, "jobs", jobId), {
        status: "cancelled",
        selectedWorkerId: null,
        activeWorkerId: deleteField(),
        applicantsCount: 0,
        cancelledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();

      console.log("[QCHANGA:jobService] cancelJob:success", {
        jobId,
        uid: actorUserId,
      });
    } catch (error) {
      console.error("[QCHANGA:jobService] cancelJob:failed", {
        jobId,
        uid: auth.currentUser?.uid ?? null,
        error,
      });
      debugError("jobService", "cancelJob:failed", error, { jobId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async reactivateJob(jobId: string) {
    try {
      console.log("[QCHANGA:jobService] reactivateJob:start", {
        jobId,
        uid: auth.currentUser?.uid ?? null,
      });
      const actorUserId = auth.currentUser?.uid;

      if (!actorUserId) {
        throw new Error("No hay una sesi valida para reactivar la changa.");
      }

      const job = await this.getJob(jobId);

      if (!job) {
        throw new Error("La changa solicitada no existe.");
      }

      if (job.clientId !== actorUserId) {
        throw new Error("Solo el solicitante creador puede reactivar esta changa.");
      }

      if (job.status !== "cancelled") {
        throw new Error("Esta changa no se puede reactivar desde este estado.");
      }

      const payload: {
        status: "open";
        paymentStatus: "pending";
        updatedAt: ReturnType<typeof serverTimestamp>;
        selectedWorkerId?: null;
        activeWorkerId?: null | ReturnType<typeof deleteField>;
      } = {
        status: "open",
        paymentStatus: "pending",
        updatedAt: serverTimestamp(),
      };

      if (!job.startedAt) {
        payload.selectedWorkerId = null;
        payload.activeWorkerId = deleteField();
      }

      await updateDoc(doc(db, "jobs", jobId), payload);

      console.log("[QCHANGA:jobService] reactivateJob:success", {
        jobId,
        uid: actorUserId,
      });
    } catch (error) {
      console.error("[QCHANGA:jobService] reactivateJob:failed", {
        jobId,
        uid: auth.currentUser?.uid ?? null,
        error,
      });
      debugError("jobService", "reactivateJob:failed", error, { jobId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async assignWorker(jobId: string, workerId: string) {
    try {
      debugLog("jobService", "assignWorker:start", { jobId, workerId });
      await updateDoc(doc(db, "jobs", jobId), {
        status: "assigned",
        selectedWorkerId: workerId,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      debugError("jobService", "assignWorker:failed", error, { jobId, workerId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async canClientStartJob(clientId: string, currentJobId: string) {
    const authUid = auth.currentUser?.uid;

    if (!authUid || authUid !== clientId) {
      throw new Error("No hay una sesi valida para iniciar la changa.");
    }

    const snapshot = await getDocs(
      query(
        collection(db, "jobs"),
        where("clientId", "==", authUid),
      ),
    );
    const jobs = snapshot.docs.map((item) => ({
      id: item.id,
      clientId: item.data().clientId ?? null,
      selectedWorkerId: item.data().selectedWorkerId ?? null,
      status: item.data().status ?? null,
      paymentStatus: item.data().paymentStatus ?? null,
    }));
    console.log("[DEBUG client active jobs]", jobs);
    const busyJobs = jobs.filter((job) => job.id !== currentJobId && job.status === "in_progress");
    console.log("[DEBUG canClientStartJob busyJobs]", busyJobs);

    return busyJobs.length === 0;
  },

  async startJob(jobId: string) {
    try {
      const actorUserId = auth.currentUser?.uid;

      if (!actorUserId) {
        throw new Error("No hay una sesi valida para iniciar la changa.");
      }

      const job = await this.getJob(jobId);

      if (!job) {
        throw new Error("La changa solicitada no existe.");
      }

      if (job.clientId !== actorUserId) {
        throw new Error("Solo el solicitante puede iniciar la changa.");
      }

      if (job.status !== "assigned") {
        throw new Error("Solo se pueden iniciar changas asignadas.");
      }

      if (!job.selectedWorkerId) {
        throw new Error("Primero tenes que seleccionar un changero.");
      }

      console.log("[QCHANGA:jobService] startJob:checking-active-job", {
        jobId,
        clientId: job.clientId,
      });
      const canStart = await this.canClientStartJob(job.clientId, jobId);

      if (!canStart) {
        console.log("[QCHANGA:jobService] startJob:blocked-active-job", {
          jobId,
          clientId: job.clientId,
        });
        throw new Error("Ya tenés una changa en curso. Finalizala antes de iniciar otra.");
      }

      await updateDoc(doc(db, "jobs", jobId), {
        status: "in_progress",
        startedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await notificationService.create({
        userId: job.selectedWorkerId,
        type: "job",
        title: "La changa fue iniciada correctamente",
        body: `La changa "${job.title}" está en curso.`,
        jobId,
        roleTarget: "worker",
        action: "view_job",
      });
      console.log("[QCHANGA:jobService] startJob:success", {
        jobId,
        clientId: job.clientId,
        workerId: job.selectedWorkerId,
      });
    } catch (error) {
      debugError("jobService", "startJob:failed", error, { jobId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async withdrawFromAssignedJob(jobId: string) {
    try {
      console.log("[QCHANGA:jobService] withdrawAssignedJob:start", {
        jobId,
        uid: auth.currentUser?.uid ?? null,
      });

      const actorUserId = auth.currentUser?.uid;

      if (!actorUserId) {
        throw new Error("No hay una sesi valida para abandonar la changa.");
      }

      const job = await this.getJob(jobId);

      if (!job) {
        throw new Error("La changa solicitada no existe.");
      }

      if (job.selectedWorkerId !== actorUserId) {
        throw new Error("Solo el postulante asignado puede abandonar esta changa.");
      }

      if (job.status !== "assigned" || job.startedAt) {
        throw new Error("Solo se puede abandonar una changa asignada que todavía no inició.");
      }

      const applicationId = `${jobId}_${actorUserId}`;
      const applicationRef = doc(db, "applications", applicationId);
      const applicationSnapshot = await getDoc(applicationRef);
      const batch = writeBatch(db);

      if (applicationSnapshot.exists()) {
        batch.update(applicationRef, {
          status: "withdrawn",
          updatedAt: serverTimestamp(),
        });
      }

      batch.update(doc(db, "jobs", jobId), {
        status: "open",
        selectedWorkerId: null,
        activeWorkerId: deleteField(),
        applicantsCount: 0,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(collection(db, "notifications")), {
        userId: job.clientId,
        type: "job",
        title: "El postulante abandonó la changa",
        message: "El postulante abandonó la changa antes de iniciar.",
        body: "El postulante abandonó la changa antes de iniciar.",
        relatedJobId: jobId,
        relatedApplicationId: applicationSnapshot.exists() ? applicationId : null,
        jobId,
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      console.log("[QCHANGA:jobService] withdrawAssignedJob:success", {
        jobId,
        uid: actorUserId,
      });
    } catch (error) {
      console.error("[QCHANGA:jobService] withdrawAssignedJob:failed", {
        jobId,
        uid: auth.currentUser?.uid ?? null,
        error,
      });
      debugError("jobService", "withdrawFromAssignedJob:failed", error, { jobId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async stopInProgressJobByWorker(jobId: string, reason: string) {
    try {
      console.log("[QCHANGA:jobService] stopJobByWorker:start", {
        jobId,
        uid: auth.currentUser?.uid ?? null,
        reason,
      });

      const actorUserId = auth.currentUser?.uid;
      const normalizedReason = reason.trim();

      if (!actorUserId) {
        throw new Error("No hay una sesi valida para detener la changa.");
      }

      if (!normalizedReason) {
        throw new Error("Debes indicar un motivo para detener la changa.");
      }

      const job = await this.getJob(jobId);

      if (!job) {
        throw new Error("La changa solicitada no existe.");
      }

      if (job.selectedWorkerId !== actorUserId) {
        throw new Error("Solo el postulante asignado puede detener esta changa.");
      }

      if (job.status !== "in_progress") {
        throw new Error("Solo se puede detener una changa en curso.");
      }

      if (!job.startedAt) {
        throw new Error("La changa no tiene hora de inicio.");
      }

      const endedAt = new Date();
      const workedMinutes = calculateWorkedMinutes(job.startedAt, endedAt);
      const finalTotal = calculateJobTotal(job.hourlyRate, workedMinutes);
      const message = "El postulante detuvo la changa. Revisá el detalle y el pago pendiente.";

      const batch = writeBatch(db);
      batch.update(doc(db, "jobs", jobId), {
        status: "completed",
        completedAt: serverTimestamp(),
        workedMinutes,
        finalTotal,
        paymentStatus: "pending",
        stoppedBy: "worker",
        stopReason: normalizedReason,
        activeWorkerId: deleteField(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(collection(db, "notifications")), {
        userId: job.clientId,
        type: "job",
        title: "La changa fue detenida por el postulante",
        message,
        body: message,
        relatedJobId: jobId,
        relatedApplicationId: null,
        jobId,
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      console.log("[QCHANGA:jobService] stopJobByWorker:success", {
        jobId,
        uid: actorUserId,
        workedMinutes,
        finalTotal,
        reason: normalizedReason,
      });
    } catch (error) {
      console.error("[QCHANGA:jobService] stopJobByWorker:failed", {
        jobId,
        uid: auth.currentUser?.uid ?? null,
        error,
      });
      debugError("jobService", "stopInProgressJobByWorker:failed", error, { jobId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async completeJob(jobId: string) {
    try {
      console.log("[QCHANGA:completeJob:start]", { jobId, uid: auth.currentUser?.uid ?? null });
      const actorUserId = auth.currentUser?.uid;

      if (!actorUserId) {
        throw new Error("No hay una sesi valida para finalizar la changa.");
      }

      const job = await this.getJob(jobId);

      if (!job) {
        throw new Error("La changa solicitada no existe.");
      }

      if (job.clientId !== actorUserId) {
        throw new Error("Solo el solicitante puede finalizar la changa.");
      }

      if (job.status !== "in_progress") {
        throw new Error("Solo se pueden finalizar changas en curso.");
      }

      if (!job.startedAt) {
        throw new Error("La changa no tiene hora de inicio.");
      }

      const endedAt = new Date();
      const workedMinutes = calculateWorkedMinutes(job.startedAt, endedAt);
      const finalTotal = calculateJobTotal(job.hourlyRate, workedMinutes);
      const message = `La changa fue finalizada correctamente. Duración: ${workedMinutes} minutos. Total a pagar: $${finalTotal}. Base mínima: $6.000 desde los 30 minutos.`;

      await updateDoc(doc(db, "jobs", jobId), {
        status: "completed",
        completedAt: serverTimestamp(),
        workedMinutes,
        finalTotal,
        paymentStatus: "pending",
        updatedAt: serverTimestamp(),
      });

      await notificationService.create({
        userId: job.clientId,
        type: "job",
        title: "La changa fue finalizada correctamente",
        body: message,
        jobId,
        roleTarget: "client",
        action: "view_job",
      });

      if (job.selectedWorkerId) {
        await notificationService.create({
          userId: job.selectedWorkerId,
          type: "job",
          title: "La changa fue finalizada correctamente",
          body: message,
          jobId,
          roleTarget: "worker",
          action: "view_job",
        });
      }

      console.log("[QCHANGA:completeJob:success]", {
        jobId,
        workedMinutes,
        finalTotal,
      });

      return {
        workedMinutes,
        finalTotal,
      };
    } catch (error) {
      console.error("[QCHANGA:completeJob:failed]", {
        jobId,
        error,
      });
      debugError("jobService", "completeJob:failed", error, { jobId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async markJobPaid(jobId: string) {
    try {
      console.log("[QCHANGA:markJobPaid:start]", { jobId, uid: auth.currentUser?.uid ?? null });
      const actorUserId = auth.currentUser?.uid;

      if (!actorUserId) {
        throw new Error("No hay una sesi valida para confirmar el pago.");
      }

      const job = await this.getJob(jobId);

      if (!job) {
        throw new Error("La changa solicitada no existe.");
      }

      if (job.clientId !== actorUserId) {
        throw new Error("Solo el solicitante de la changa puede confirmar el pago.");
      }

      if (job.status !== "completed") {
        throw new Error("Solo se puede confirmar el pago de changas finalizadas.");
      }

      if (!canMarkJobPaid(job)) {
        throw new Error("No corresponde confirmar pago para esta changa.");
      }

      await updateDoc(doc(db, "jobs", jobId), {
        paymentStatus: "paid",
        paidAt: serverTimestamp(),
        paymentConfirmedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const message = "El pago de la changa fue confirmado. La changa quedó concluida correctamente.";

      await notificationService.create({
        userId: job.clientId,
        type: "payment",
        title: "El pago de la changa fue confirmado",
        body: message,
        jobId,
        roleTarget: "client",
        action: "view_payment",
      });

      if (job.selectedWorkerId) {
        await notificationService.create({
          userId: job.selectedWorkerId,
          type: "payment",
          title: "El pago de la changa fue confirmado",
          body: message,
          jobId,
          roleTarget: "worker",
          action: "view_payment",
        });
      }

      console.log("[QCHANGA:markJobPaid:success]", { jobId });
    } catch (error) {
      console.error("[QCHANGA:markJobPaid:failed]", {
        jobId,
        error,
      });
      debugError("jobService", "markJobPaid:failed", error, { jobId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async deleteJob(jobId: string) {
    try {
      console.log("[QCHANGA:deleteJob:start]", {
        jobId,
        uid: auth.currentUser?.uid ?? null,
      });
      const actorUserId = auth.currentUser?.uid;

      if (!actorUserId) {
        throw new Error("No hay una sesi valida para eliminar la changa.");
      }

      const job = await this.getJob(jobId);

      if (!job) {
        throw new Error("La changa solicitada no existe.");
      }

      if (job.clientId !== actorUserId) {
        throw new Error("Solo el solicitante creador puede eliminar esta changa.");
      }

      const canDeleteOpenJob =
        job.status === "open" &&
        job.applicantsCount === 0 &&
        job.selectedWorkerId === null &&
        job.startedAt === null;

      if (!canDeleteOpenJob) {
        throw new Error("Solo se pueden eliminar changas abiertas sin postulantes.");
      }

      await deleteDoc(doc(db, "jobs", jobId));

      console.log("[QCHANGA:deleteJob:success]", {
        jobId,
        uid: actorUserId,
      });
    } catch (error) {
      console.error("[QCHANGA:deleteJob:failed]", {
        jobId,
        uid: auth.currentUser?.uid ?? null,
        error,
      });
      debugError("jobService", "deleteJob:failed", error, { jobId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },

  async updateJobPayment({ jobId, actorUserId, paymentStatus, paymentPreferenceId }: UpdateJobPaymentInput) {
    try {
      const job = await this.getJob(jobId);

      if (!job) {
        throw new Error("La changa solicitada no existe.");
      }

      if (job.clientId !== actorUserId) {
        throw new Error("Solo el solicitante de la changa puede iniciar o actualizar el pago.");
      }

      if (!job.selectedWorkerId) {
        throw new Error("Primero tenes que seleccionar un changero.");
      }

      if (!["pending", "paid", "failed", "refunded"].includes(paymentStatus)) {
        throw new Error("Estado de pago invalido.");
      }

      if (paymentStatus === "paid" && !isJobPaymentDue(job)) {
        throw new Error("No corresponde confirmar pago para esta changa.");
      }

      await updateDoc(doc(db, "jobs", jobId), {
        paymentStatus,
        paymentPreferenceId: paymentPreferenceId ?? job.paymentPreferenceId ?? null,
        paidAt: paymentStatus === "paid" ? serverTimestamp() : null,
        paymentConfirmedAt: paymentStatus === "paid" ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });

      if (job.selectedWorkerId) {
        const paymentMessage =
          paymentStatus === "paid"
            ? `El pago de la changa fue confirmado por $${job.finalTotal ?? 0}.`
            : `El pago de "${job.title}" esta ${paymentStatus}.`;

        await notificationService.create({
          userId: job.selectedWorkerId,
          type: "payment",
          title: paymentStatus === "paid" ? "El pago de la changa fue confirmado" : "El estado de pago de la changa fue actualizado",
          body: paymentMessage,
          jobId,
          roleTarget: "worker",
          action: "view_payment",
        });
      }
    } catch (error) {
      debugError("jobService", "updateJobPayment:failed", error, {
        jobId,
        actorUserId,
        paymentStatus,
      });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapJobError(error));
    }
  },
};
