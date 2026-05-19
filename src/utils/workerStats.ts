import { Job, Review, UserProfile } from "@/types/entities";

export type WorkerStats = {
  totalEarned: number;
  workedMinutes: number;
  completedJobsCount: number;
  averageRating: number | null;
  reviewsCount: number;
  fulfillmentRate: number | null;
  lastJobTitle: string | null;
  lastJobDate: string | null;
};

const getTimestamp = (value?: string | null) => {
  if (!value) {
    return 0;
  }

  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
};

const isCompletedOrPaidWorkerJob = (job: Job) => job.status === "completed" || job.paymentStatus === "paid";

const getPaymentSummaryAmount = (job: Job) => {
  const paymentSummary = job.paymentSummary;

  if (paymentSummary && typeof paymentSummary.totalAmount === "number") {
    return paymentSummary.totalAmount;
  }

  return null;
};

export const getWorkerJobAmount = (job: Job) => {
  if (!isCompletedOrPaidWorkerJob(job)) {
    return 0;
  }

  const paymentSummaryAmount = getPaymentSummaryAmount(job);

  if (paymentSummaryAmount !== null) {
    return paymentSummaryAmount;
  }

  if (typeof job.finalTotal === "number") {
    return job.finalTotal;
  }

  if (typeof job.hourlyRate === "number" && typeof job.workedMinutes === "number") {
    return Math.round((job.hourlyRate / 60) * job.workedMinutes);
  }

  return 0;
};

export const getDurationLabel = (workedMinutes: number | null | undefined) => {
  if (!workedMinutes || workedMinutes <= 0) {
    return "0 min";
  }

  const hours = Math.floor(workedMinutes / 60);
  const minutes = workedMinutes % 60;

  if (hours === 0) {
    return `${minutes} min`;
  }

  if (minutes === 0) {
    return `${hours} h`;
  }

  return `${hours} h ${minutes} min`;
};

export const getFulfillmentRateLabel = (fulfillmentRate: number | null) =>
  fulfillmentRate === null ? "Sin datos" : `${Math.round(fulfillmentRate)}%`;

export const buildWorkerStats = (
  jobs: Job[],
  reviews: Review[],
  profile?: UserProfile | null,
): WorkerStats => {
  const completedJobs = jobs.filter(isCompletedOrPaidWorkerJob);
  const cancelledByWorkerCount = jobs.filter(
    (job) => job.status === "cancelled" && job.stoppedBy === "worker",
  ).length;
  const reviewsCount = reviews.length || profile?.reviewsCount || profile?.ratingsCount || 0;
  const averageRating =
    reviews.length > 0
      ? Number((reviews.reduce((total, review) => total + review.rating, 0) / reviews.length).toFixed(2))
      : typeof profile?.averageRating === "number" && reviewsCount > 0
        ? profile.averageRating
        : null;
  const fulfillmentBase = completedJobs.length + cancelledByWorkerCount;
  const lastJob = [...completedJobs].sort((left, right) => {
    const leftTime = getTimestamp(left.paidAt ?? left.completedAt ?? left.updatedAt ?? left.createdAt);
    const rightTime = getTimestamp(right.paidAt ?? right.completedAt ?? right.updatedAt ?? right.createdAt);
    return rightTime - leftTime;
  })[0];

  return {
    totalEarned: completedJobs.reduce((total, job) => total + getWorkerJobAmount(job), 0),
    workedMinutes: completedJobs.reduce((total, job) => total + (job.workedMinutes ?? 0), 0),
    completedJobsCount: completedJobs.length,
    averageRating,
    reviewsCount,
    fulfillmentRate: fulfillmentBase > 0 ? (completedJobs.length / fulfillmentBase) * 100 : null,
    lastJobTitle: lastJob?.title ?? null,
    lastJobDate: lastJob?.paidAt ?? lastJob?.completedAt ?? lastJob?.updatedAt ?? lastJob?.createdAt ?? null,
  };
};

export const getWorkerStatsFromProfile = (profile?: UserProfile | null): WorkerStats => ({
  totalEarned: profile?.workerTotalEarned ?? 0,
  workedMinutes: profile?.workerWorkedMinutes ?? 0,
  completedJobsCount: profile?.workerCompletedJobsCount ?? 0,
  averageRating:
    typeof profile?.workerAverageRating === "number"
      ? profile.workerAverageRating
      : typeof profile?.averageRating === "number" && (profile.reviewsCount ?? profile.ratingsCount ?? 0) > 0
        ? profile.averageRating
        : null,
  reviewsCount: profile?.workerReviewsCount ?? profile?.reviewsCount ?? profile?.ratingsCount ?? 0,
  fulfillmentRate: typeof profile?.workerFulfillmentRate === "number" ? profile.workerFulfillmentRate : null,
  lastJobTitle: profile?.workerLastJobTitle ?? null,
  lastJobDate: profile?.workerLastJobDate ?? null,
});
