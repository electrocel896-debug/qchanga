import {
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
import { Report, ReportStatus, ReportType } from "@/types/entities";

type CreateReportInput = {
  type: ReportType;
  targetId?: string;
  reporterId: string;
  relatedUserId?: string;
  relatedJobId?: string;
  reason: string;
  details?: string;
};

const mapDate = (value: unknown) => {
  if (value && typeof value === "object" && "toDate" in value) {
    const date = (value as { toDate?: () => Date }).toDate?.();
    return date?.toISOString?.() ?? null;
  }

  return null;
};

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

const sortByDateDesc = (reports: Report[]) =>
  [...reports].sort((left, right) => {
    const leftValue = left.createdAt ? Date.parse(left.createdAt) : 0;
    const rightValue = right.createdAt ? Date.parse(right.createdAt) : 0;
    return rightValue - leftValue;
  });

export const reportService = {
  async createReport({ type, targetId, reporterId, relatedUserId, relatedJobId, reason, details }: CreateReportInput) {
    const normalizedReason = reason.trim();
    const normalizedDetails = details?.trim() ?? "";
    const normalizedRelatedUserId = relatedUserId?.trim() ?? "";
    const normalizedRelatedJobId = relatedJobId?.trim() ?? "";
    const normalizedTargetId =
      targetId?.trim() ||
      (type === "user" ? normalizedRelatedUserId : type === "job" || type === "payment" ? normalizedRelatedJobId : type);

    if (!normalizedReason) {
      throw new Error("Ingresa un motivo para el reporte.");
    }

    const reportRef = doc(collection(db, "reports"));
    const reportPayload = {
      type,
      targetId: normalizedTargetId,
      reporterId,
      relatedUserId: normalizedRelatedUserId || null,
      relatedJobId: normalizedRelatedJobId || null,
      reason: normalizedReason,
      details: normalizedDetails,
      status: "pending",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    console.log("createReport:writing", {
      collection: "reports",
      reportId: reportRef.id,
      payload: reportPayload,
    });

    await setDoc(reportRef, reportPayload);

    console.log("createReport:success", {
      collection: "reports",
      reportId: reportRef.id,
    });

    return reportRef;
  },

  async listOpenReports() {
    const snapshot = await getDocs(query(collection(db, "reports"), where("status", "==", "pending")));
    return sortByDateDesc(snapshot.docs.map((item) => mapReport(item.id, item.data())));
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
