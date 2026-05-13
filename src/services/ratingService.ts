import { FirebaseError } from "firebase/app";
import {
  DocumentData,
  QueryDocumentSnapshot,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from "firebase/firestore";

import { db } from "@/config/firebase";
import { notificationService } from "@/services/notificationService";
import { Review, UserRole } from "@/types/entities";
import { debugError, debugLog } from "@/utils/debug";

export type CreateReviewInput = Omit<Review, "id" | "createdAt" | "reviewerRole">;

const mapRatingError = (error: unknown) => {
  if (!(error instanceof FirebaseError)) {
    return error instanceof Error ? error.message : "No se pudo procesar la resena.";
  }

  switch (error.code) {
    case "permission-denied":
      return "No tienes permisos para calificar esta changa.";
    case "not-found":
      return "No se encontro la changa o el usuario a calificar.";
    case "already-exists":
      return "Ya enviaste tu resena para esta changa.";
    case "unavailable":
      return "Firestore no esta disponible en este momento.";
    default:
      return "Ocurri un error al operar sobre rese.";
  }
};

const mapReview = (snapshot: QueryDocumentSnapshot<DocumentData> | DocumentData, id?: string) => {
  const data = "data" in snapshot ? snapshot.data() : snapshot;

  return {
    id: id ?? data.id,
    jobId: data.jobId ?? "",
    fromUserId: data.fromUserId ?? "",
    toUserId: data.toUserId ?? "",
    fromDniNormalized: typeof data.fromDniNormalized === "string" ? data.fromDniNormalized : undefined,
    toDniNormalized: typeof data.toDniNormalized === "string" ? data.toDniNormalized : undefined,
    identityKey: typeof data.identityKey === "string" ? data.identityKey : undefined,
    rating: typeof data.rating === "number" ? data.rating : 0,
    comment: data.comment ?? "",
    reviewerRole: data.reviewerRole ?? "client",
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? null,
  } satisfies Review;
};

const getWorkerIdFromJob = (job: DocumentData) => {
  if (typeof job.selectedWorkerId === "string") {
    return job.selectedWorkerId;
  }

  if (typeof job.workerId === "string") {
    return job.workerId;
  }

  if (typeof job.assignedWorkerId === "string") {
    return job.assignedWorkerId;
  }

  if (typeof job.acceptedWorkerId === "string") {
    return job.acceptedWorkerId;
  }

  if (typeof job.activeWorkerId === "string") {
    return job.activeWorkerId;
  }

  if (job.worker && typeof job.worker.id === "string") {
    return job.worker.id;
  }

  return null;
};

const isCompletedForRating = (job: DocumentData) =>
  job.status === "completed" ||
  job.status === "paid" ||
  Boolean(job.completedAt) ||
  job.paymentStatus === "pending" ||
  job.paymentStatus === "paid";

export const ratingService = {
  getReviewId(jobId: string, fromUserId: string, toUserId: string) {
    return `${jobId}_${fromUserId}_${toUserId}`;
  },

  async getByJobAndReviewer(jobId: string, fromUserId: string, toUserId?: string) {
    try {
      if (toUserId) {
        const snapshot = await getDoc(doc(db, "ratings", this.getReviewId(jobId, fromUserId, toUserId)));
        return snapshot.exists() ? mapReview(snapshot.data(), snapshot.id) : null;
      }

      const snapshot = await getDocs(
        query(
          collection(db, "ratings"),
          where("jobId", "==", jobId),
          where("fromUserId", "==", fromUserId),
          limit(1),
        ),
      );
      return snapshot.empty ? null : mapReview(snapshot.docs[0], snapshot.docs[0].id);
    } catch (error) {
      debugError("ratingService", "getByJobAndReviewer:failed", error, { jobId, fromUserId });
      throw new Error(mapRatingError(error));
    }
  },

  async createRating(data: CreateReviewInput) {
    try {
      console.log("[QCHANGA:rating:start]", {
        jobId: data.jobId,
        fromUserId: data.fromUserId,
        toUserId: data.toUserId,
        rating: data.rating,
      });
      debugLog("ratingService", "createReview:start", {
        jobId: data.jobId,
        fromUserId: data.fromUserId,
        toUserId: data.toUserId,
      });

      const jobRef = doc(db, "jobs", data.jobId);
      let reviewRef = doc(db, "ratings", this.getReviewId(data.jobId, data.fromUserId, data.toUserId));
      let createdReviewerId = data.fromUserId;
      let createdRevieweeId = data.toUserId;

      await runTransaction(db, async (transaction) => {
        const jobSnapshot = await transaction.get(jobRef);

        if (!jobSnapshot.exists()) {
          throw new FirebaseError("not-found", "Job not found.");
        }

        const job = jobSnapshot.data();
        const workerId = getWorkerIdFromJob(job);
        const currentUserId = data.fromUserId;
        const isRequester = currentUserId === job.clientId;
        const isWorker = currentUserId === workerId;
        const isCompleted = isCompletedForRating(job);
        const reviewerId = isRequester ? job.clientId : isWorker ? workerId : currentUserId;
        const revieweeId = isRequester ? workerId : isWorker ? job.clientId : data.toUserId;
        const reviewerRole: UserRole = isRequester ? "client" : "worker";
        const revieweeRole: UserRole = isRequester ? "worker" : "client";

        const permissionDebugPayload = {
          currentUserId,
          jobId: data.jobId,
          job,
          reviewerId,
          revieweeId,
          clientId: job.clientId,
          workerId: job.workerId ?? workerId,
          assignedWorkerId: job.assignedWorkerId ?? null,
          acceptedWorkerId: job.acceptedWorkerId ?? null,
          status: job.status,
          completedAt: job.completedAt ?? null,
          paymentStatus: job.paymentStatus ?? null,
          workedMinutes: job.workedMinutes ?? null,
          finalTotal: job.finalTotal ?? null,
        };

        console.log("[RATING_PERMISSION_DEBUG]", permissionDebugPayload);

        if (!isCompleted || !workerId || !revieweeId || (!isRequester && !isWorker)) {
          console.log("[REVIEW_PERMISSION_BLOCKED]", permissionDebugPayload);
          throw new Error("No tienes permisos para calificar esta changa.");
        }

        reviewRef = doc(db, "ratings", this.getReviewId(data.jobId, reviewerId, revieweeId));
        createdReviewerId = reviewerId;
        createdRevieweeId = revieweeId;
        const toUserRef = doc(db, "users", revieweeId);
        const fromUserRef = doc(db, "users", reviewerId);
        const publicProfileRef = doc(db, "publicProfiles", revieweeId);
        const existingReview = await transaction.get(reviewRef);
        const userSnapshot = await transaction.get(toUserRef);
        const fromUserSnapshot = await transaction.get(fromUserRef);

        if (existingReview.exists()) {
          throw new Error("Ya enviaste tu resena para esta changa.");
        }

        if (!userSnapshot.exists()) {
          throw new FirebaseError("not-found", "User not found.");
        }

        const user = userSnapshot.data();
        const fromUser = fromUserSnapshot.exists() ? fromUserSnapshot.data() : null;
        const toDniNormalized = typeof user.dniNormalized === "string" ? user.dniNormalized : "";
        const fromDniNormalized =
          fromUser && typeof fromUser.dniNormalized === "string" ? fromUser.dniNormalized : "";
        const currentAverage = typeof user.averageRating === "number" ? user.averageRating : 0;
        const currentCount =
          typeof user.reviewsCount === "number"
            ? user.reviewsCount
            : typeof user.ratingsCount === "number"
              ? user.ratingsCount
              : 0;
        const nextCount = currentCount + 1;
        const nextAverage = Number((((currentAverage * currentCount) + data.rating) / nextCount).toFixed(2));

        transaction.set(reviewRef, {
          jobId: data.jobId,
          fromUserId: reviewerId,
          toUserId: revieweeId,
          reviewerId,
          revieweeId,
          fromDniNormalized,
          toDniNormalized,
          identityKey: toDniNormalized || revieweeId,
          rating: data.rating,
          comment: data.comment.trim(),
          reviewerRole,
          revieweeRole,
          createdAt: serverTimestamp(),
        });

        transaction.update(toUserRef, {
          averageRating: nextAverage,
          reviewsCount: nextCount,
          ratingsCount: nextCount,
          updatedAt: serverTimestamp(),
        });
        transaction.set(publicProfileRef, {
          averageRating: nextAverage,
          reviewsCount: nextCount,
          ratingsCount: nextCount,
          updatedAt: serverTimestamp(),
        }, { merge: true });
      });

      await notificationService.create({
        userId: createdRevieweeId,
        type: "rating",
        title: "Nueva calificaci recibida",
        body: "Recibiste una nueva calificaci.",
        jobId: data.jobId,
      });

      console.log("[QCHANGA:rating:success]", {
        jobId: data.jobId,
        fromUserId: createdReviewerId,
        toUserId: createdRevieweeId,
        rating: data.rating,
      });

      return reviewRef;
    } catch (error) {
      console.error("[QCHANGA:rating:failed]", {
        jobId: data.jobId,
        fromUserId: data.fromUserId,
        toUserId: data.toUserId,
        error,
      });
      debugError("ratingService", "createReview:failed", error, {
        jobId: data.jobId,
        fromUserId: data.fromUserId,
        toUserId: data.toUserId,
      });
      throw new Error(mapRatingError(error));
    }
  },

  async listReceived(userId: string, dniNormalized?: string) {
    const reviewsById = new Map<string, Review>();

    if (dniNormalized) {
      const snapshot = await getDocs(
        query(collection(db, "ratings"), where("toDniNormalized", "==", dniNormalized)),
      );
      snapshot.docs.forEach((item) => reviewsById.set(item.id, mapReview(item, item.id)));
    }

    const snapshot = await getDocs(
      query(collection(db, "ratings"), where("toUserId", "==", userId)),
    );
    snapshot.docs.forEach((item) => reviewsById.set(item.id, mapReview(item, item.id)));

    const revieweeSnapshot = await getDocs(
      query(collection(db, "ratings"), where("revieweeId", "==", userId)),
    );
    revieweeSnapshot.docs.forEach((item) => reviewsById.set(item.id, mapReview(item, item.id)));

    return Array.from(reviewsById.values()).sort((left, right) => {
      const leftTime = left.createdAt ? new Date(left.createdAt).getTime() : 0;
      const rightTime = right.createdAt ? new Date(right.createdAt).getTime() : 0;
      return rightTime - leftTime;
    });
  },

  async getReputationByIdentity(userId: string, dniNormalized?: string) {
    const reviews = await this.listReceived(userId, dniNormalized);
    const reviewsCount = reviews.length;
    const averageRating =
      reviewsCount > 0
        ? Number((reviews.reduce((total, review) => total + review.rating, 0) / reviewsCount).toFixed(2))
        : 0;

    return {
      averageRating,
      reviewsCount,
      ratingsCount: reviewsCount,
    };
  },
};
