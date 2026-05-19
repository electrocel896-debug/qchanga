import { jobService } from "@/services/jobService";
import { isJobPaymentDue } from "@/constants/job";
import { appConfig } from "@/config/env";
import { Job } from "@/types/entities";

type StartJobPaymentInput = {
  job: Job;
  clientId: string;
};

type StartJobPaymentResult = {
  preferenceId: string;
  checkoutUrl: string | null;
  mode: "backend" | "simulated";
};

const paymentsApiUrl = appConfig.urls.paymentsApiUrl;

const getJobAmount = (job: Job) => job.finalTotal ?? 0;

const createSimulatedPreference = (job: Job): StartJobPaymentResult => ({
  preferenceId: `mp_sim_${job.id}_${Date.now()}`,
  checkoutUrl: null,
  mode: "simulated",
});

export const paymentService = {
  async startJobPayment({ job, clientId }: StartJobPaymentInput): Promise<StartJobPaymentResult> {
    if (job.clientId !== clientId) {
      throw new Error("Solo el solicitante de la changa puede iniciar el pago.");
    }

    if (!job.selectedWorkerId) {
      throw new Error("Primero tenes que seleccionar un changero.");
    }

    if (job.status !== "completed") {
      throw new Error("La changa debe estar finalizada para iniciar el pago.");
    }

    const amount = getJobAmount(job);

    if (!isJobPaymentDue(job) || !amount || amount <= 0) {
      throw new Error("La changa necesita un total final mayor a cero para iniciar el pago.");
    }

    let result: StartJobPaymentResult;

    if (paymentsApiUrl) {
      const response = await fetch(`${paymentsApiUrl}/mercadopago/preferences`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          jobId: job.id,
          title: job.title,
          amount,
          clientId,
          workerId: job.selectedWorkerId,
        }),
      });

      if (!response.ok) {
        throw new Error("No se pudo crear la preferencia de pago.");
      }

      const data = await response.json();

      result = {
        preferenceId: String(data.preferenceId ?? data.id ?? ""),
        checkoutUrl: typeof data.checkoutUrl === "string" ? data.checkoutUrl : data.init_point ?? null,
        mode: "backend",
      };
    } else if (appConfig.isDevelopment) {
      result = createSimulatedPreference(job);
    } else {
      throw new Error("Falta configurar EXPO_PUBLIC_PAYMENTS_API_URL para pagos en produccion.");
    }

    if (!result.preferenceId) {
      throw new Error("La preferencia de pago no devolvio un identificador valido.");
    }

    await jobService.updateJobPayment({
      jobId: job.id,
      actorUserId: clientId,
      paymentStatus: "pending",
      paymentPreferenceId: result.preferenceId,
    });

    return result;
  },

  async confirmSimulatedPayment({ job, clientId }: StartJobPaymentInput) {
    if (!job.paymentPreferenceId?.startsWith("mp_sim_")) {
      throw new Error("Esta changa no tiene un pago simulado pendiente.");
    }

    await jobService.updateJobPayment({
      jobId: job.id,
      actorUserId: clientId,
      paymentStatus: "paid",
      paymentPreferenceId: job.paymentPreferenceId,
    });
  },
};
