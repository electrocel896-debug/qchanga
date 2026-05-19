import { FirebaseError } from "firebase/app";
import {
  DocumentData,
  QueryDocumentSnapshot,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  deleteField,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";

import { auth, db } from "@/config/firebase";
import { userService } from "@/services/userService";
import { JobApplication } from "@/types/entities";
import { debugError, debugLog } from "@/utils/debug";

export type CreateApplicationInput = Pick<JobApplication, "jobId" | "workerId">;

const mapApplicationError = (error: unknown) => {
  if (!(error instanceof FirebaseError)) {
    return "No se pudo procesar la postulacion.";
  }

  switch (error.code) {
    case "failed-precondition":
      return "Firestore requiere un indice para listar postulaciones por changa o changero y fecha. Revisa el link de indice en la consola.";
    case "permission-denied":
      return "No tienes permisos para operar sobre esta postulacion.";
    case "already-exists":
      return "Ya existe una postulacion para esta changa.";
    case "not-found":
      return "No se encontro la postulacion o la changa asociada.";
    case "unavailable":
      return "Firestore no esta disponible en este momento.";
    default:
      return "Ocurrio un error al operar sobre postulaciones.";
  }
};

const mapApplication = (
  snapshot: QueryDocumentSnapshot<DocumentData> | DocumentData,
  id?: string,
) => {
  const data = "data" in snapshot ? snapshot.data() : snapshot;

  return {
    id: id ?? data.id,
    jobId: data.jobId ?? "",
    workerId: data.workerId ?? "",
    message: "",
    proposedRate: null,
    status: data.status ?? "pending",
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? null,
    updatedAt: data.updatedAt?.toDate?.()?.toISOString?.() ?? null,
    withdrawnAt:
      data.withdrawnAt?.toDate?.()?.toISOString?.() ??
      (typeof data.withdrawnAt === "string" ? data.withdrawnAt : null),
  } satisfies JobApplication;
};

const sortApplicationsByDate = (applications: JobApplication[]) =>
  [...applications].sort((left, right) => {
    const leftValue = left.createdAt ? Date.parse(left.createdAt) : 0;
    const rightValue = right.createdAt ? Date.parse(right.createdAt) : 0;
    return rightValue - leftValue;
  });

const WORKER_BLOCKING_JOB_STATUSES = ["assigned", "in_progress"];
const WORKER_VERIFICATION_MESSAGE = "Tu identidad está en revisión. Te avisaremos cuando sea aprobada.";

export const applicationService = {
  getApplicationId(jobId: string, workerId: string) {
    return `${jobId}_${workerId}`;
  },

  async canWorkerApply(workerId: string, targetJobId: string) {
    console.log("[QCHANGA:applicationService] applyToJob:checking-worker-availability", {
      workerId,
      targetJobId,
    });

    const targetJobSnapshot = await getDoc(doc(db, "jobs", targetJobId));

    if (!targetJobSnapshot.exists() || targetJobSnapshot.data().status !== "open") {
      console.log("[QCHANGA:applicationService] applyToJob:blocked-job-not-open", {
        workerId,
        targetJobId,
      });
      throw new Error("Esta changa ya no está disponible.");
    }

    const selectedWorkerJobsSnapshot = await getDocs(
      query(collection(db, "jobs"), where("selectedWorkerId", "==", workerId)),
    );
    const legacyWorkerJobsSnapshot = await getDocs(
      query(collection(db, "jobs"), where("activeWorkerId", "==", workerId)),
    );

    await Promise.all(
      legacyWorkerJobsSnapshot.docs.map((item) =>
        updateDoc(doc(db, "jobs", item.id), {
          selectedWorkerId: typeof item.data().activeWorkerId === "string" ? item.data().activeWorkerId : null,
          activeWorkerId: deleteField(),
          updatedAt: serverTimestamp(),
        }),
      ),
    );

    const jobsEncontrados = [...selectedWorkerJobsSnapshot.docs, ...legacyWorkerJobsSnapshot.docs].map((item) => ({
      id: item.id,
      title: item.data().title ?? "",
      selectedWorkerId: item.data().selectedWorkerId ?? item.data().activeWorkerId ?? null,
      status: item.data().status ?? null,
      startedAt: item.data().startedAt?.toDate?.()?.toISOString?.() ?? null,
      paymentStatus: item.data().paymentStatus ?? null,
    }));
    console.log("[DEBUG worker jobs]", jobsEncontrados);
    const blockingJobs = jobsEncontrados.filter((job) =>
      job.id !== targetJobId &&
      job.selectedWorkerId === workerId &&
      WORKER_BLOCKING_JOB_STATUSES.includes(job.status),
    );
    console.log("[DEBUG canWorkerApply blockingJobs]", blockingJobs.map((job) => ({
      id: job.id,
      title: job.title,
      status: job.status,
      selectedWorkerId: job.selectedWorkerId,
      startedAt: job.startedAt,
      paymentStatus: job.paymentStatus,
    })));

    if (blockingJobs.length > 0) {
      const blockingJob = blockingJobs[0];
      console.log("[QCHANGA:applicationService] applyToJob:blocked-worker-busy", {
        workerId,
        targetJobId,
        busyJobId: blockingJob.id,
        busyJobTitle: blockingJob.title,
      });
      throw new Error("Ya tenés una changa asignada o en curso. Finalizala antes de postularte a otra.");
    }

    const applicationId = this.getApplicationId(targetJobId, workerId);
    const duplicated = await getDoc(doc(db, "applications", applicationId));

    if (duplicated.exists() && ["pending", "accepted", "assigned", "in_progress"].includes(duplicated.data().status)) {
      console.log("[QCHANGA:applicationService] applyToJob:blocked-duplicate", {
        workerId,
        targetJobId,
        applicationId,
        status: duplicated.data().status,
      });
      throw new Error("Ya te postulaste a esta changa.");
    }

    return true;
  },

  async applyToJob(data: CreateApplicationInput) {
    const currentUser = auth.currentUser;
    const workerId = currentUser?.uid;

    try {
      if (!currentUser || !workerId) {
        console.log("[QCHANGA:applyToJob:debug]", {
          uid: auth.currentUser?.uid,
          profile: null,
        });
        throw new Error("No hay sesión activa.");
      }

      debugLog("applicationService", "applyToJob:start", {
        jobId: data.jobId,
        workerId,
      });
      const workerProfile = await userService.getProfile(workerId);
      console.log("[QCHANGA:applyToJob:debug]", {
        uid: auth.currentUser?.uid,
        profile: workerProfile,
      });

      if (
        !workerProfile?.canWork ||
        workerProfile.verificationStatus !== "approved" ||
        workerProfile.isIdentityVerified !== true
      ) {
        console.log("[QCHANGA:applicationService] applyToJob:blocked-verification", {
          uid: auth.currentUser?.uid,
          workerId,
          verificationStatus: workerProfile?.verificationStatus ?? null,
          kycStatus: workerProfile?.kycStatus ?? null,
          isIdentityVerified: workerProfile?.isIdentityVerified ?? null,
          canWork: workerProfile?.canWork ?? null,
          required: {
            verificationStatus: "approved",
            isIdentityVerified: true,
            canWork: true,
          },
        });
        throw new Error(WORKER_VERIFICATION_MESSAGE);
      }

      await this.canWorkerApply(workerId, data.jobId);
      const jobRef = doc(db, "jobs", data.jobId);
      const jobSnapshot = await getDoc(jobRef);

      if (!jobSnapshot.exists()) {
        throw new FirebaseError("not-found", "Job not found.");
      }

      const job = jobSnapshot.data();

      if (job.status !== "open") {
        console.log("[QCHANGA:applicationService] applyToJob:blocked-job-not-open", {
          workerId,
          targetJobId: data.jobId,
        });
        throw new Error("Esta changa ya no está disponible.");
      }

      const applicationId = this.getApplicationId(data.jobId, workerId);
      const applicationRef = doc(db, "applications", applicationId);
      const duplicated = await getDoc(applicationRef);

      if (duplicated.exists() && ["pending", "accepted", "assigned", "in_progress"].includes(duplicated.data().status)) {
        console.log("[QCHANGA:applicationService] applyToJob:blocked-duplicate", {
          workerId,
          targetJobId: data.jobId,
          applicationId,
          status: duplicated.data().status,
        });
        throw new Error("Ya te postulaste a esta changa.");
      }

      if (
        duplicated.exists() &&
        ["withdrawn", "rejected", "cancelled", "completed"].includes(duplicated.data().status)
      ) {
        console.log("[QCHANGA:applicationService] applyToJob:reapply-after-withdrawn", {
          jobId: data.jobId,
          workerId,
          applicationId,
          previousStatus: duplicated.data().status,
        });
      }

      const batch = writeBatch(db);
      const clientNotificationRef = doc(collection(db, "notifications"));
      const workerNotificationRef = doc(collection(db, "notifications"));
      const workerName = workerProfile?.fullName || "Un changero";
      const jobTitle = typeof job.title === "string" ? job.title : "tu changa";
      const clientNotificationMessage = `${workerName} se postuló a tu changa: ${jobTitle}`;
      const workerNotificationMessage = `Te postulaste a la changa: ${jobTitle}`;

      batch.set(applicationRef, {
        jobId: data.jobId,
        workerId,
        message: "",
        proposedRate: null,
        status: "pending",
        createdAt:
          duplicated.exists() && duplicated.data().createdAt
            ? duplicated.data().createdAt
            : serverTimestamp(),
        reappliedAt: duplicated.exists() ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      });

      batch.update(jobRef, {
        applicantsCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      batch.set(clientNotificationRef, {
        id: clientNotificationRef.id,
        userId: job.clientId,
        type: "application",
        title: "Nuevo postulante",
        message: clientNotificationMessage,
        body: clientNotificationMessage,
        relatedJobId: data.jobId,
        relatedApplicationId: applicationId,
        jobId: data.jobId,
        referenceId: data.jobId,
        roleTarget: "client",
        action: "view_applicants",
        read: false,
        createdAt: serverTimestamp(),
      });

      batch.set(workerNotificationRef, {
        id: workerNotificationRef.id,
        userId: workerId,
        type: "application",
        title: "Postulación enviada",
        message: workerNotificationMessage,
        body: workerNotificationMessage,
        relatedJobId: data.jobId,
        relatedApplicationId: applicationId,
        jobId: data.jobId,
        referenceId: data.jobId,
        roleTarget: "worker",
        action: "view_job",
        read: false,
        createdAt: serverTimestamp(),
      });

      console.log("[QCHANGA:notifications] create", {
        id: clientNotificationRef.id,
        userId: job.clientId,
        title: "Nuevo postulante",
        message: clientNotificationMessage,
        type: "application",
        relatedJobId: data.jobId,
        relatedApplicationId: applicationId,
      });
      console.log("[QCHANGA:notifications] create", {
        id: workerNotificationRef.id,
        userId: workerId,
        title: "Postulación enviada",
        message: workerNotificationMessage,
        type: "application",
        relatedJobId: data.jobId,
        relatedApplicationId: applicationId,
      });

      await batch.commit();

      debugLog("applicationService", "applyToJob:success", {
        jobId: data.jobId,
        workerId,
      });
      console.log("[QCHANGA:applicationService] applyToJob:success", {
        jobId: data.jobId,
        workerId,
        applicationId,
      });
      return applicationRef;
    } catch (error) {
      debugError("applicationService", "applyToJob:failed", error, {
        jobId: data.jobId,
        workerId: workerId ?? data.workerId,
      });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }

      throw new Error(mapApplicationError(error));
    }
  },

  async listByJob(jobId: string) {
    try {
      const snapshot = await getDocs(
        query(
          collection(db, "applications"),
          where("jobId", "==", jobId),
          orderBy("createdAt", "desc"),
        ),
      );
      return sortApplicationsByDate(snapshot.docs.map((item) => mapApplication(item, item.id)));
    } catch (error) {
      debugError("applicationService", "listByJob:failed", error, { jobId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapApplicationError(error));
    }
  },

  async listByWorker(workerId: string) {
    try {
      const snapshot = await getDocs(
        query(
          collection(db, "applications"),
          where("workerId", "==", workerId),
          orderBy("createdAt", "desc"),
        ),
      );
      return sortApplicationsByDate(snapshot.docs.map((item) => mapApplication(item, item.id)));
    } catch (error) {
      debugError("applicationService", "listByWorker:failed", error, { workerId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapApplicationError(error));
    }
  },

  async getByJobAndWorker(jobId: string, workerId: string) {
    try {
      const snapshot = await getDoc(doc(db, "applications", this.getApplicationId(jobId, workerId)));
      return snapshot.exists() ? mapApplication(snapshot.data(), snapshot.id) : null;
    } catch (error) {
      debugError("applicationService", "getByJobAndWorker:failed", error, {
        jobId,
        workerId,
      });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapApplicationError(error));
    }
  },

  async updateStatus(applicationId: string, status: JobApplication["status"]) {
    try {
      debugLog("applicationService", "updateStatus:start", { applicationId, status });
      await updateDoc(doc(db, "applications", applicationId), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      debugError("applicationService", "updateStatus:failed", error, {
        applicationId,
        status,
      });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapApplicationError(error));
    }
  },

  async skipApplication(applicationId: string) {
    try {
      debugLog("applicationService", "skipApplication:start", { applicationId });
      await updateDoc(doc(db, "applications", applicationId), {
        status: "skipped",
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      debugError("applicationService", "skipApplication:failed", error, { applicationId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapApplicationError(error));
    }
  },

  async restoreApplication(applicationId: string) {
    try {
      debugLog("applicationService", "restoreApplication:start", { applicationId });
      await updateDoc(doc(db, "applications", applicationId), {
        status: "pending",
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      debugError("applicationService", "restoreApplication:failed", error, { applicationId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapApplicationError(error));
    }
  },

  async withdrawApplication(jobId: string, workerId: string) {
    const applicationId = this.getApplicationId(jobId, workerId);
    const currentUser = auth.currentUser;

    try {
      console.log("[QCHANGA:applicationService] withdrawApplication:start", {
        jobId,
        workerId,
        applicationId,
      });

      if (!currentUser || currentUser.uid !== workerId) {
        throw new FirebaseError("permission-denied", "Invalid worker session.");
      }

      const jobRef = doc(db, "jobs", jobId);
      const applicationRef = doc(db, "applications", applicationId);
      const [jobSnapshot, applicationSnapshot] = await Promise.all([
        getDoc(jobRef),
        getDoc(applicationRef),
      ]);

      if (!jobSnapshot.exists()) {
        throw new FirebaseError("not-found", "Job not found.");
      }

      if (!applicationSnapshot.exists()) {
        throw new FirebaseError("not-found", "Application not found.");
      }

      const job = jobSnapshot.data();
      const application = applicationSnapshot.data();

      if (application.workerId !== workerId || application.jobId !== jobId) {
        throw new FirebaseError("permission-denied", "Invalid application owner.");
      }

      if (application.status !== "pending") {
        throw new Error("Solo podes retirar postulaciones pendientes.");
      }

      const notificationMessage = "Un postulante retiró su postulación.";
      const batch = writeBatch(db);
      const notificationRef = doc(collection(db, "notifications"));

      batch.update(applicationRef, {
        status: "withdrawn",
        withdrawnAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.update(jobRef, {
        applicantsCount: increment(-1),
        updatedAt: serverTimestamp(),
      });

      batch.set(notificationRef, {
        id: notificationRef.id,
        userId: job.clientId,
        type: "application",
        title: "Postulación retirada",
        message: notificationMessage,
        body: notificationMessage,
        relatedJobId: jobId,
        relatedApplicationId: applicationId,
        jobId,
        referenceId: jobId,
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();

      console.log("[QCHANGA:applicationService] withdrawApplication:success", {
        jobId,
        workerId,
        applicationId,
      });
    } catch (error) {
      console.error("[QCHANGA:applicationService] withdrawApplication:failed", {
        jobId,
        workerId,
        applicationId,
        error,
      });
      debugError("applicationService", "withdrawApplication:failed", error, {
        jobId,
        workerId,
        applicationId,
      });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }

      throw new Error(mapApplicationError(error));
    }
  },

  async acceptApplication(jobId: string, applicationId: string, clientId: string) {
    try {
      console.log("[QCHANGA:acceptApplicant:start]", {
        jobId,
        applicationId,
        clientId,
      });
      debugLog("applicationService", "acceptApplication:start", {
        jobId,
        applicationId,
        clientId,
      });
      const jobRef = doc(db, "jobs", jobId);
      const jobSnapshot = await getDoc(jobRef);

      if (!jobSnapshot.exists()) {
        throw new FirebaseError("not-found", "Job not found.");
      }

      const job = jobSnapshot.data();

      if (job.clientId !== clientId) {
        throw new FirebaseError("permission-denied", "Invalid owner.");
      }

      if (job.status !== "open") {
        throw new Error("Solo puedes asignar postulaciones en changas abiertas.");
      }

      const applications = await this.listByJob(jobId);
      const selectedApplication = applications.find((item) => item.id === applicationId);

      if (!selectedApplication) {
        throw new Error("No se encontro la postulacion seleccionada.");
      }

      if (selectedApplication.status !== "pending") {
        throw new Error("La postulacion seleccionada ya no esta disponible.");
      }

      console.log("[QCHANGA:applicationService] acceptApplication:checking-worker-availability", {
        jobId,
        applicationId,
        workerId: selectedApplication.workerId,
      });
      const workerJobsSnapshot = await getDocs(
        query(
          collection(db, "jobs"),
          where("selectedWorkerId", "==", selectedApplication.workerId),
        ),
      );
      const busyJobs = workerJobsSnapshot.docs
        .map((item) => ({
          id: item.id,
          title: item.data().title ?? "",
          status: item.data().status ?? null,
          selectedWorkerId: item.data().selectedWorkerId ?? null,
          startedAt: item.data().startedAt?.toDate?.()?.toISOString?.() ?? null,
          paymentStatus: item.data().paymentStatus ?? null,
        }))
        .filter((job) =>
          job.id !== jobId && ["assigned", "in_progress"].includes(job.status ?? ""),
        );

      if (busyJobs.length > 0) {
        const blockingJob = busyJobs[0];
        console.log("[QCHANGA:applicationService] acceptApplication:blocked-worker-busy", {
          jobId,
          applicationId,
          workerId: selectedApplication.workerId,
          blockingJobId: blockingJob.id,
          blockingJobTitle: blockingJob.title,
        });
        throw new Error("Postulante ocupado o no disponible en este momento.");
      }

      const batch = writeBatch(db);

      applications.forEach((application) => {
        const nextStatus =
          application.id === applicationId
            ? "accepted"
            : application.status === "pending"
              ? "rejected"
              : application.status;

        if (nextStatus !== application.status) {
          batch.update(doc(db, "applications", application.id), {
            status: nextStatus,
            updatedAt: serverTimestamp(),
          });
        }
      });

      batch.update(jobRef, {
        status: "assigned",
        selectedWorkerId: selectedApplication.workerId,
        applicantsCount: 1,
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, "chats", jobId), {
        id: jobId,
        jobId,
        clientId,
        workerId: selectedApplication.workerId,
        participantIds: [clientId, selectedApplication.workerId],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        lastMessage: null,
        lastMessageAt: null,
      });

      batch.set(doc(collection(db, "notifications")), {
        userId: selectedApplication.workerId,
        type: "application",
        title: "Postulacion aceptada",
        body: "Uno de tus changas postulados fue aceptado.",
        jobId,
        referenceId: jobId,
        relatedJobId: jobId,
        relatedApplicationId: applicationId,
        roleTarget: "worker",
        action: "view_job",
        read: false,
        createdAt: serverTimestamp(),
      });

      await batch.commit();
      console.log("[QCHANGA:acceptApplicant:success]", {
        jobId,
        applicationId,
        clientId,
        workerId: selectedApplication.workerId,
      });
      console.log("[QCHANGA:applicationService] acceptApplication:success", {
        jobId,
        applicationId,
        clientId,
        workerId: selectedApplication.workerId,
      });
    } catch (error) {
      console.error("[QCHANGA:acceptApplicant:failed]", {
        jobId,
        applicationId,
        clientId,
        error,
      });
      debugError("applicationService", "acceptApplication:failed", error, {
        jobId,
        applicationId,
        clientId,
      });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }

      throw new Error(mapApplicationError(error));
    }
  },

  async rejectApplication(jobId: string, applicationId: string, clientId: string) {
    try {
      debugLog("applicationService", "rejectApplication:start", {
        jobId,
        applicationId,
        clientId,
      });
      const jobSnapshot = await getDoc(doc(db, "jobs", jobId));

      if (!jobSnapshot.exists()) {
        throw new FirebaseError("not-found", "Job not found.");
      }

      const job = jobSnapshot.data();

      if (job.clientId !== clientId) {
        throw new FirebaseError("permission-denied", "Invalid owner.");
      }

      const applicationSnapshot = await getDoc(doc(db, "applications", applicationId));

      if (!applicationSnapshot.exists()) {
        throw new Error("No se encontro la postulacion seleccionada.");
      }

      if (applicationSnapshot.data().status !== "pending") {
        throw new Error("Solo puedes rechazar postulaciones pendientes.");
      }

      await updateDoc(doc(db, "applications", applicationId), {
        status: "rejected",
        updatedAt: serverTimestamp(),
      });

      await updateDoc(doc(db, "jobs", jobId), {
        applicantsCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      debugError("applicationService", "rejectApplication:failed", error, {
        jobId,
        applicationId,
        clientId,
      });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }
      throw new Error(mapApplicationError(error));
    }
  },
};
