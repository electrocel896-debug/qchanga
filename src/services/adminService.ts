import { collection, doc, getDocs, query, serverTimestamp, updateDoc, where } from "firebase/firestore";

import { db } from "@/config/firebase";
import { getCategoryLabel, normalizeJobCategory } from "@/constants/categories";
import { isJobPaymentDue } from "@/constants/job";
import { Job, Report, ReportStatus, ReportType, UserProfile } from "@/types/entities";

export type AdminMetrics = {
  usersCount: number;
  jobsCount: number;
  openJobsCount: number;
  assignedJobsCount: number;
  completedJobsCount: number;
  paidPaymentsCount: number;
  pendingPaymentsCount: number;
};

export type AdminDashboard = {
  metrics: AdminMetrics;
  recentJobs: Job[];
  recentUsers: UserProfile[];
  openReports: Report[];
};

const mapDate = (value: unknown) => {
  if (value && typeof value === "object" && "toDate" in value) {
    const date = (value as { toDate?: () => Date }).toDate?.();
    return date?.toISOString?.() ?? null;
  }

  return null;
};

const mapJob = (id: string, data: Record<string, unknown>): Job => ({
  id,
  clientId: typeof data.clientId === "string" ? data.clientId : "",
  title: typeof data.title === "string" ? data.title : "",
  category: normalizeJobCategory(typeof data.category === "string" ? data.category : null),
  categoryLabel:
    typeof data.categoryLabel === "string"
      ? data.categoryLabel
      : getCategoryLabel(typeof data.category === "string" ? data.category : null),
  description: typeof data.description === "string" ? data.description : "",
  latitude: typeof data.latitude === "number" ? data.latitude : null,
  longitude: typeof data.longitude === "number" ? data.longitude : null,
  locationConfirmed: data.locationConfirmed === true,
  locationText: typeof data.locationText === "string" ? data.locationText : "",
  address: typeof data.address === "string" ? data.address : "",
  city: typeof data.city === "string" ? data.city : "",
  province: typeof data.province === "string" ? data.province : "",
  estimatedHours: typeof data.estimatedHours === "number" ? data.estimatedHours : null,
  hourlyRate: typeof data.hourlyRate === "number" ? data.hourlyRate : null,
  estimatedTotal: typeof data.estimatedTotal === "number" ? data.estimatedTotal : null,
  fixedPrice: typeof data.fixedPrice === "number" ? data.fixedPrice : null,
  status: typeof data.status === "string" ? (data.status as Job["status"]) : "open",
  paymentMethod: typeof data.paymentMethod === "string" ? (data.paymentMethod as Job["paymentMethod"]) : "to_agree",
  paymentStatus: typeof data.paymentStatus === "string" ? (data.paymentStatus as Job["paymentStatus"]) : "pending",
  paymentPreferenceId: typeof data.paymentPreferenceId === "string" ? data.paymentPreferenceId : null,
  paidAt: mapDate(data.paidAt),
  paymentConfirmedAt: mapDate(data.paymentConfirmedAt),
  scheduledDate: typeof data.scheduledDate === "string" ? data.scheduledDate : "",
  images: Array.isArray(data.images)
    ? data.images.filter((item): item is string => typeof item === "string")
    : [],
  selectedWorkerId:
    typeof data.selectedWorkerId === "string"
      ? data.selectedWorkerId
      : typeof data.activeWorkerId === "string"
        ? data.activeWorkerId
        : null,
  applicantsCount: typeof data.applicantsCount === "number" ? data.applicantsCount : 0,
  startedAt: mapDate(data.startedAt),
  completedAt: mapDate(data.completedAt),
  finalTotal: typeof data.finalTotal === "number" ? data.finalTotal : null,
  workedMinutes: typeof data.workedMinutes === "number" ? data.workedMinutes : null,
  createdAt: mapDate(data.createdAt),
  updatedAt: mapDate(data.updatedAt),
});

const mapUser = (id: string, data: Record<string, unknown>): UserProfile => ({
  id,
  role: data.role === "client" || data.role === "worker" || data.role === "admin" ? data.role : null,
  canHire: data.canHire === false ? false : true,
  canWork: data.canWork === true,
  canPostJobs: data.canPostJobs === true,
  isIdentityVerified: data.isIdentityVerified === true,
  kycProvider: typeof data.kycProvider === "string" ? data.kycProvider : null,
  kycSessionId: typeof data.kycSessionId === "string" ? data.kycSessionId : null,
  kycStatus:
    data.kycStatus === "pending" ||
    data.kycStatus === "in_review" ||
    data.kycStatus === "approved" ||
    data.kycStatus === "rejected" ||
    data.kycStatus === "expired"
      ? data.kycStatus
      : null,
  kycScore: typeof data.kycScore === "number" ? data.kycScore : null,
  fullName: typeof data.fullName === "string" ? data.fullName : "",
  email: typeof data.email === "string" ? data.email : "",
  phone: typeof data.phone === "string" ? data.phone : "",
  nationality: typeof data.nationality === "string" ? data.nationality : "",
  dni: typeof data.dni === "string" ? data.dni : "",
  address: typeof data.address === "string" ? data.address : "",
  currentLatitude: typeof data.currentLatitude === "number" ? data.currentLatitude : null,
  currentLongitude: typeof data.currentLongitude === "number" ? data.currentLongitude : null,
  isAvailable: typeof data.isAvailable === "boolean" ? data.isAvailable : false,
  workRadiusKm: typeof data.workRadiusKm === "number" ? data.workRadiusKm : null,
  age: typeof data.age === "number" ? data.age : null,
  gender: typeof data.gender === "string" ? data.gender : "",
  profilePhotoUrl: typeof data.profilePhotoUrl === "string" ? data.profilePhotoUrl : "",
  dniPhotoUrl: typeof data.dniPhotoUrl === "string" ? data.dniPhotoUrl : "",
  dniBackPhotoUrl: typeof data.dniBackPhotoUrl === "string" ? data.dniBackPhotoUrl : "",
  selfieUrl: typeof data.selfieUrl === "string" ? data.selfieUrl : "",
  rejectionReason: typeof data.rejectionReason === "string" ? data.rejectionReason : null,
  bio: typeof data.bio === "string" ? data.bio : "",
  isActive: typeof data.isActive === "boolean" ? data.isActive : false,
  blocked: typeof data.blocked === "boolean" ? data.blocked : false,
  blockedAt: mapDate(data.blockedAt),
  verifiedAt: mapDate(data.verifiedAt),
  birthDate: typeof data.birthDate === "string" ? data.birthDate : "",
  isAdult: typeof data.isAdult === "boolean" ? data.isAdult : false,
  city: typeof data.city === "string" ? data.city : "",
  categories: Array.isArray(data.categories) ? (data.categories as UserProfile["categories"]) : [],
  averageRating: typeof data.averageRating === "number" ? data.averageRating : 0,
  ratingsCount: typeof data.ratingsCount === "number" ? data.ratingsCount : 0,
  reviewsCount: typeof data.reviewsCount === "number" ? data.reviewsCount : 0,
  createdAt: mapDate(data.createdAt),
  updatedAt: mapDate(data.updatedAt),
});

const mapReport = (id: string, data: Record<string, unknown>): Report => ({
  id,
  type: typeof data.type === "string" ? data.type as ReportType : "job",
  targetId: typeof data.targetId === "string" ? data.targetId : "",
  reporterId: typeof data.reporterId === "string" ? data.reporterId : "",
  relatedUserId: typeof data.relatedUserId === "string" ? data.relatedUserId : null,
  relatedJobId: typeof data.relatedJobId === "string" ? data.relatedJobId : null,
  reason: typeof data.reason === "string" ? data.reason : "",
  details: typeof data.details === "string" ? data.details : "",
  status: data.status === "open" ? "pending" : typeof data.status === "string" ? data.status as ReportStatus : "pending",
  createdAt: mapDate(data.createdAt),
  updatedAt: mapDate(data.updatedAt),
});

const sortByCreatedAt = <T extends { createdAt?: string | null }>(items: T[]) =>
  [...items].sort((left, right) => {
    const leftValue = left.createdAt ? Date.parse(left.createdAt) : 0;
    const rightValue = right.createdAt ? Date.parse(right.createdAt) : 0;
    return rightValue - leftValue;
  });

export const adminService = {
  async getDashboard(): Promise<AdminDashboard> {
    const [usersSnapshot, jobsSnapshot, reportsSnapshot] = await Promise.all([
      getDocs(collection(db, "users")),
      getDocs(collection(db, "jobs")),
      getDocs(query(collection(db, "reports"), where("status", "==", "pending"))),
    ]);

    const users = usersSnapshot.docs.map((item) => mapUser(item.id, item.data()));
    const jobs = jobsSnapshot.docs.map((item) => mapJob(item.id, item.data()));
    const reports = reportsSnapshot.docs.map((item) => mapReport(item.id, item.data()));

    return {
      metrics: {
        usersCount: users.length,
        jobsCount: jobs.length,
        openJobsCount: jobs.filter((job) => job.status === "open").length,
        assignedJobsCount: jobs.filter((job) => job.status === "assigned").length,
        completedJobsCount: jobs.filter((job) => job.status === "completed").length,
        paidPaymentsCount: jobs.filter((job) => job.paymentStatus === "paid" && isJobPaymentDue(job)).length,
        pendingPaymentsCount: jobs.filter((job) => job.paymentStatus === "pending").length,
      },
      recentJobs: sortByCreatedAt(jobs).slice(0, 10),
      recentUsers: sortByCreatedAt(users).slice(0, 10),
      openReports: sortByCreatedAt(reports),
    };
  },

  async updateReportStatus(reportId: string, status: ReportStatus) {
    await updateDoc(doc(db, "reports", reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  },

  async blockUser(userId: string) {
    await updateDoc(doc(db, "users", userId), {
      blocked: true,
      blockedAt: serverTimestamp(),
      isActive: false,
      updatedAt: serverTimestamp(),
    });
  },
};
