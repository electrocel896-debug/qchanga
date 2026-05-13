export const JOB_STATUSES = [
  "open",
  "assigned",
  "in_progress",
  "completed",
  "cancelled",
] as const;

export function getStatusLabel(status: string) {
  switch (status) {
    case "open":
      return "Disponible";
    case "assigned":
      return "Asignada";
    case "in_progress":
      return "En curso";
    case "completed":
      return "Completada";
    case "paid":
      return "Pagada";
    case "cancelled":
      return "Cancelado";
    default:
      return status;
  }
}

type PayableJobState = {
  status: string;
  workedMinutes: number | null;
  finalTotal: number | null;
  paymentStatus?: string | null;
};

export const MINIMUM_PAYABLE_MINUTES = 30;

export function isJobPaymentDue(job: PayableJobState) {
  return (
    job.status === "completed" &&
    (job.workedMinutes ?? 0) >= MINIMUM_PAYABLE_MINUTES &&
    (job.finalTotal ?? 0) > 0
  );
}

export function canMarkJobPaid(job: PayableJobState) {
  return isJobPaymentDue(job) && job.paymentStatus === "pending";
}

export function isCompletedWithoutPayment(job: PayableJobState) {
  return job.status === "completed" && !isJobPaymentDue(job);
}

export function getJobStatusLabel(
  status: string,
  paymentStatus?: string | null,
  paymentState?: PayableJobState,
) {
  if (paymentState && isCompletedWithoutPayment(paymentState)) {
    return "Finalizada sin pago";
  }

  if (status === "completed" && paymentStatus === "paid") {
    return getStatusLabel("paid");
  }

  return getStatusLabel(status);
}

export function getPaymentStatusLabel(status: string | null | undefined) {
  switch (status) {
    case "pending":
      return "Pendiente";
    case "paid":
      return "Pagado";
    case "failed":
      return "Fallido";
    case "refunded":
      return "Reintegrado";
    default:
      return status ?? "Sin estado";
  }
}

export function getJobPaymentStatusLabel(job: PayableJobState) {
  if (isCompletedWithoutPayment(job)) {
    return "Sin pago";
  }

  return getPaymentStatusLabel(job.paymentStatus);
}

export function getJobPaidAtLabel(job: PayableJobState & { paidAt?: string | null }) {
  if (!isJobPaymentDue(job) || job.paymentStatus !== "paid") {
    return "No";
  }

  return job.paidAt ?? "No";
}

export function getApplicationStatusLabel(status: string | null | undefined) {
  switch (status) {
    case "pending":
      return "Pendiente";
    case "accepted":
      return "Aceptada";
    case "assigned":
      return "Asignada";
    case "in_progress":
      return "En curso";
    case "rejected":
      return "Rechazada";
    case "withdrawn":
      return "Retirado";
    case "skipped":
      return "Omitido";
    case "cancelled":
      return "Cancelada";
    default:
      return status ?? "Sin estado";
  }
}

export function getReportStatusLabel(status: string | null | undefined) {
  switch (status) {
    case "pending":
      return "Pendiente";
    case "open":
      return "Abierto";
    case "reviewed":
      return "Revisado";
    case "resolved":
      return "Resuelto";
    case "rejected":
      return "Rechazado";
    default:
      return status ?? "Sin estado";
  }
}

export function getPaymentMethodLabel(method: string | null | undefined) {
  switch (method) {
    case "cash":
      return "Efectivo";
    case "transfer":
      return "Transferencia";
    case "to_agree":
      return "A coordinar";
    default:
      return method ?? "Sin definir";
  }
}

const toDate = (value: string | Date | null | undefined) => {
  if (!value) {
    return null;
  }

  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export function calculateWorkedMinutes(
  startedAt: string | Date | null | undefined,
  endedAt: string | Date | null | undefined = new Date(),
) {
  const start = toDate(startedAt);
  const end = toDate(endedAt);

  if (!start || !end || end.getTime() <= start.getTime()) {
    return 0;
  }

  return Math.floor((end.getTime() - start.getTime()) / 60000);
}

export const MINIMUM_JOB_TOTAL = 6000;

export function calculateJobTotal(hourlyRate: number | null | undefined, workedMinutes: number) {
  if (workedMinutes < 30) {
    return 0;
  }

  if (workedMinutes <= 60) {
    return MINIMUM_JOB_TOTAL;
  }

  const extra = Math.round(((hourlyRate ?? 0) / 60) * (workedMinutes - 60));
  return MINIMUM_JOB_TOTAL + extra;
}

export function getElapsedTimeLabel(
  startedAt: string | Date | null | undefined,
  endedAt: string | Date | null | undefined = new Date(),
) {
  const start = toDate(startedAt);
  const end = toDate(endedAt);

  if (!start || !end || end.getTime() <= start.getTime()) {
    return "00:00:00";
  }

  const totalSeconds = Math.floor((end.getTime() - start.getTime()) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
}

export const PAYMENT_METHODS = [
  "cash",
  "transfer",
  "to_agree",
] as const;
