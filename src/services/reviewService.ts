import {
  DocumentData,
  QueryDocumentSnapshot,
  collection,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { db } from "@/config/firebase";
import { Review } from "@/types/entities";

const mapReviewError = (error: unknown) => {
  console.error("[QCHANGA:reviews:failed]", error);
  return "No se pudieron cargar las reseñas.";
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

export const reviewService = {
  async listReceived(userId: string, maxCount = 3, dniNormalized?: string) {
    try {
      const reviewsById = new Map<string, Review>();

      if (dniNormalized) {
        const identitySnapshot = await getDocs(
          query(collection(db, "ratings"), where("toDniNormalized", "==", dniNormalized)),
        );
        identitySnapshot.docs.forEach((item) => reviewsById.set(item.id, mapReview(item, item.id)));
      }

      const snapshot = await getDocs(
        query(collection(db, "ratings"), where("toUserId", "==", userId)),
      );
      snapshot.docs.forEach((item) => reviewsById.set(item.id, mapReview(item, item.id)));

      const revieweeSnapshot = await getDocs(
        query(collection(db, "ratings"), where("revieweeId", "==", userId)),
      );
      revieweeSnapshot.docs.forEach((item) => reviewsById.set(item.id, mapReview(item, item.id)));

      return Array.from(reviewsById.values())
        .sort((left, right) => {
          const leftTime = left.createdAt ? new Date(left.createdAt).getTime() : 0;
          const rightTime = right.createdAt ? new Date(right.createdAt).getTime() : 0;
          return rightTime - leftTime;
        })
        .slice(0, maxCount);
    } catch (error) {
      throw new Error(mapReviewError(error));
    }
  },

  async getSummary(userId: string, dniNormalized?: string) {
    try {
      const reviewsById = new Map<string, Review>();

      if (dniNormalized) {
        const identitySnapshot = await getDocs(
          query(collection(db, "ratings"), where("toDniNormalized", "==", dniNormalized)),
        );
        identitySnapshot.docs.forEach((item) => reviewsById.set(item.id, mapReview(item, item.id)));
      }

      const snapshot = await getDocs(
        query(collection(db, "ratings"), where("toUserId", "==", userId)),
      );
      snapshot.docs.forEach((item) => reviewsById.set(item.id, mapReview(item, item.id)));
      const revieweeSnapshot = await getDocs(
        query(collection(db, "ratings"), where("revieweeId", "==", userId)),
      );
      revieweeSnapshot.docs.forEach((item) => reviewsById.set(item.id, mapReview(item, item.id)));
      const reviews = Array.from(reviewsById.values());
      const latestReviews = await this.listReceived(userId, 3, dniNormalized);
      const reviewsCount = reviews.length;
      const averageRating =
        reviewsCount > 0
          ? Number((reviews.reduce((total, review) => total + review.rating, 0) / reviewsCount).toFixed(1))
          : null;

      console.log("[QCHANGA:reviews] workerSummary", {
        workerId: userId,
        averageRating,
        reviewsCount,
        latestCount: latestReviews.length,
      });

      return {
        averageRating,
        reviewsCount,
        reviews: latestReviews,
      };
    } catch (error) {
      throw new Error(mapReviewError(error));
    }
  },
};
