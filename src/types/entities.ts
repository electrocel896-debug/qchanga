import { JOB_CATEGORIES } from "@/constants/categories";
import { JOB_STATUSES, PAYMENT_METHODS } from "@/constants/job";

export type UserRole = "client" | "worker" | "admin";
export type VerificationStatus = "not_started" | "pending" | "approved" | "rejected";
export type KycStatus = "pending" | "in_review" | "approved" | "rejected" | "expired";
export type JobCategory = (typeof JOB_CATEGORIES)[number];
export type JobStatus = (typeof JOB_STATUSES)[number];
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export type JobPaymentStatus = "pending" | "paid" | "failed" | "refunded";

export interface UserProfile {
  id: string;
  role: UserRole | null;
  verificationStatus?: VerificationStatus;
  pushToken?: string | null;
  canHire: boolean;
  canWork: boolean;
  canPostJobs: boolean;
  isIdentityVerified: boolean;
  kycProvider?: string | null;
  kycSessionId?: string | null;
  kycStatus?: KycStatus | null;
  kycScore?: number | null;
  externalVerificationPayload?: { provider: string; ref: string } | null;
  fullName: string;
  email: string;
  phone: string;
  phoneCountryCode?: string;
  phoneLocal?: string;
  countryCode?: string;
  nationality: string;
  dni: string;
  dniNormalized?: string;
  address: string;
  street?: string;
  streetNumber?: string;
  currentLatitude: number | null;
  currentLongitude: number | null;
  isAvailable: boolean;
  workRadiusKm: number | null;
  age: number | null;
  gender: string;
  profilePhotoUrl: string;
  profilePhotoURL?: string;
  photoURL?: string;
  verifiedSelfieUrl?: string;
  avatarSource?: "kyc_selfie" | "user_upload" | "default" | null;
  dniPhotoUrl: string;
  dniFrontUrl?: string;
  dniBackPhotoUrl: string;
  dniBackUrl?: string;
  selfieUrl: string;
  rejectionReason?: string | null;
  bio: string;
  isActive: boolean;
  accountStatus?: "active" | "deleted" | "deactivated";
  termsAccepted?: boolean;
  termsAcceptedAt?: string | null;
  termsVersion?: string | null;
  privacyAccepted?: boolean;
  privacyAcceptedAt?: string | null;
  privacyVersion?: string | null;
  legalAcceptedAt?: string | null;
  deletedAt?: string | null;
  deleteReason?: string | null;
  deleteReasonDetail?: string | null;
  disabled?: boolean;
  blocked?: boolean;
  blockedAt?: string | null;
  verifiedAt?: string | null;
  birthDate?: string;
  isAdult: boolean;
  postalCode?: string;
  city?: string;
  categories: JobCategory[];
  averageRating?: number;
  ratingsCount?: number;
  reviewsCount?: number;
  workerTotalEarned?: number;
  workerWorkedMinutes?: number;
  workerCompletedJobsCount?: number;
  workerAverageRating?: number | null;
  workerReviewsCount?: number;
  workerFulfillmentRate?: number | null;
  workerLastJobTitle?: string | null;
  workerLastJobDate?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface Job {
  id: string;
  clientId: string;
  title: string;
  category: JobCategory;
  categoryLabel?: string;
  description: string;
  latitude: number | null;
  longitude: number | null;
  location?: { lat: number; lng: number } | null;
  locationConfirmed?: boolean;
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
  status: JobStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: JobPaymentStatus;
  paymentPreferenceId: string | null;
  paymentSummary?: {
    totalAmount?: number | null;
  } | null;
  paidAt?: string | null;
  paymentConfirmedAt?: string | null;
  scheduledDate: string;
  images: string[];
  selectedWorkerId: string | null;
  applicantsCount: number;
  startedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
  stoppedBy?: "worker" | "client" | null;
  stopReason?: string | null;
  archived?: boolean;
  finalTotal: number | null;
  workedMinutes: number | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface JobApplication {
  id: string;
  jobId: string;
  workerId: string;
  message: string;
  proposedRate: number | null;
  status:
    | "pending"
    | "accepted"
    | "assigned"
    | "in_progress"
    | "rejected"
    | "withdrawn"
    | "cancelled"
    | "completed"
    | "skipped";
  createdAt?: string | null;
  updatedAt?: string | null;
  withdrawnAt?: string | null;
}

export interface Rating {
  id: string;
  jobId: string;
  fromUserId: string;
  toUserId: string;
  score: number;
  comment?: string;
  createdAt?: string;
}

export interface Review {
  id: string;
  jobId: string;
  fromUserId: string;
  toUserId: string;
  fromDniNormalized?: string;
  toDniNormalized?: string;
  identityKey?: string;
  rating: number;
  comment: string;
  reviewerRole: UserRole;
  createdAt?: string | null;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  body?: string;
  read: boolean;
  type: "system" | "application" | "job" | "payment" | "message" | "rating";
  roleTarget?: "client" | "worker" | null;
  action?: "view_applicants" | "view_job" | "view_payment" | "open_chat" | null;
  relatedJobId?: string | null;
  relatedApplicationId?: string | null;
  jobId?: string | null;
  referenceId?: string;
  senderId?: string | null;
  recipientId?: string | null;
  createdAt?: string | null;
}

export interface JobMessage {
  id: string;
  jobId: string;
  senderId: string;
  senderName?: string;
  text: string;
  createdAt?: string | null;
}

export type ReportType = "user" | "job" | "payment" | "app" | "message" | "support" | "report";
export type ReportStatus = "pending" | "reviewed" | "resolved";

export interface Report {
  id: string;
  type: ReportType;
  targetId: string;
  reporterId: string;
  relatedUserId?: string | null;
  relatedJobId?: string | null;
  reason: string;
  details: string;
  status: ReportStatus;
  createdAt?: string | null;
  updatedAt?: string | null;
}
