import { FirebaseError } from "firebase/app";
import {
  DocumentData,
  QueryDocumentSnapshot,
  addDoc,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";

import { db } from "@/config/firebase";
import { isJobPaymentDue } from "@/constants/job";
import { notificationService } from "@/services/notificationService";
import { userService } from "@/services/userService";
import { JobMessage } from "@/types/entities";
import { debugError } from "@/utils/debug";

export type CreateJobMessageInput = {
  jobId: string;
  senderId: string;
  senderName?: string;
  text: string;
};

const mapMessageError = (error: unknown) => {
  if (!(error instanceof FirebaseError)) {
    return "No se pudo procesar el mensaje.";
  }

  switch (error.code) {
    case "permission-denied":
      return "No tienes permisos para usar el chat de esta changa.";
    case "not-found":
      return "La changa solicitada no existe.";
    case "unavailable":
      return "Firestore no esta disponible en este momento.";
    default:
      return "Ocurrio un error al operar sobre mensajes.";
  }
};

const mapMessage = (
  snapshot: QueryDocumentSnapshot<DocumentData> | DocumentData,
  id?: string,
) => {
  const data = "data" in snapshot ? snapshot.data() : snapshot;

  return {
    id: id ?? data.id,
    jobId: data.jobId ?? "",
    senderId: data.senderId ?? "",
    senderName: typeof data.senderName === "string" ? data.senderName : undefined,
    text: data.text ?? "",
    createdAt: data.createdAt?.toDate?.()?.toISOString?.() ?? null,
  } satisfies JobMessage;
};

const getChatRef = (jobId: string) => doc(db, "chats", jobId);
const getMessagesCollection = (jobId: string) => collection(db, "chats", jobId, "messages");
const INAPPROPRIATE_MESSAGE_ERROR = "No se puede enviar este mensaje porque contiene lenguaje inapropiado.";

const normalizeForModeration = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

const INAPPROPRIATE_PATTERNS = [
  /\b(put[ao]s?|mierda|pelotud[ao]s?|bolud[ao]s?|idiot[ao]s?|imbecil(?:es)?|forr[ao]s?|hdp|hijo de puta|conchud[ao]s?|pajer[ao]s?|tarad[ao]s?)\b/,
  /\b(kill|matar|te mato|morite|amenaza|romperte|cagarte a pi[nñ]as|hacerte mierda)\b/,
  /\b(sexo|sexual|porno|pornografia|desnud[ao]s?|nude|xxx|pija|pene|vagina|concha|tetas|coger|garchar)\b/,
  /\b(negro de mierda|puto de mierda|discapacitado de mierda|villero|inmigrante de mierda|jud[ií]o de mierda|bolita|paragua)\b/,
  /\b(tarjeta|clave|password|contrasena|contraseña|cvv|cbu|alias|token|codigo de seguridad)\b.*\b(enviame|pasame|dame|comparti|decime)\b/,
];

const hasInappropriateContent = (value: string) => {
  const normalizedValue = normalizeForModeration(value);
  return INAPPROPRIATE_PATTERNS.some((pattern) => pattern.test(normalizedValue));
};

const isJobChatClosed = (job: DocumentData) => {
  const status = String(job.status ?? "");
  const closedStatuses = ["completed", "paid", "cancelled", "finished", "closed"];

  return (
    closedStatuses.includes(status) ||
    (job.paymentStatus === "paid" && isJobPaymentDue({
      status,
      workedMinutes: typeof job.workedMinutes === "number" ? job.workedMinutes : null,
      finalTotal: typeof job.finalTotal === "number" ? job.finalTotal : null,
      paymentStatus: job.paymentStatus,
    })) ||
    Boolean(job.completedAt) ||
    Boolean(job.paidAt && isJobPaymentDue({
      status,
      workedMinutes: typeof job.workedMinutes === "number" ? job.workedMinutes : null,
      finalTotal: typeof job.finalTotal === "number" ? job.finalTotal : null,
      paymentStatus: job.paymentStatus,
    }))
  );
};

export const messageService = {
  async listMessages(jobId: string) {
    try {
      const snapshot = await getDocs(query(getMessagesCollection(jobId), orderBy("createdAt", "asc")));
      return snapshot.docs.map((item) => mapMessage(item, item.id));
    } catch (error) {
      debugError("messageService", "listMessages:failed", error, { jobId });
      throw new Error(mapMessageError(error));
    }
  },

  subscribeToMessages(
    jobId: string,
    onNext: (messages: JobMessage[]) => void,
    onError: (message: string) => void,
  ) {
    return onSnapshot(
      query(getMessagesCollection(jobId), orderBy("createdAt", "asc")),
      (snapshot) => {
        const messages = snapshot.docs.map((item) => mapMessage(item, item.id));
        console.log("[QCHANGA:chat:receive]", {
          jobId,
          count: messages.length,
        });
        onNext(messages);
      },
      (error) => {
        console.error("[QCHANGA:chat:error]", {
          jobId,
          error,
        });
        debugError("messageService", "subscribeToMessages:failed", error, { jobId });
        onError(mapMessageError(error));
      },
    );
  },

  async sendMessage({ jobId, senderId, senderName, text }: CreateJobMessageInput) {
    const normalizedText = text.trim();

    if (!normalizedText) {
      throw new Error("Ingresa un mensaje.");
    }

    if (hasInappropriateContent(normalizedText)) {
      throw new Error(INAPPROPRIATE_MESSAGE_ERROR);
    }

    try {
      console.log("[QCHANGA:chat:send]", {
        jobId,
        senderId,
        textLength: normalizedText.length,
      });
      const senderProfile = await userService.getProfile(senderId);

      if (senderProfile?.blocked) {
        throw new Error("Tu cuenta esta bloqueada y no puede enviar mensajes.");
      }

      const profileName = (senderProfile as { name?: string } | null)?.name;
      const resolvedSenderName =
        senderName?.trim() ||
        senderProfile?.fullName?.trim() ||
        profileName?.trim() ||
        senderProfile?.email?.trim() ||
        "Remitente";

      const jobSnapshot = await getDoc(doc(db, "jobs", jobId));

      if (!jobSnapshot.exists()) {
        throw new FirebaseError("not-found", "Job not found.");
      }

      const job = jobSnapshot.data();

      if (isJobChatClosed(job)) {
        throw new Error("Esta changa ya finalizó. No se pueden enviar nuevos mensajes.");
      }

      if (!job.selectedWorkerId && typeof job.activeWorkerId === "string") {
        await updateDoc(doc(db, "jobs", jobId), {
          selectedWorkerId: job.activeWorkerId,
          activeWorkerId: deleteField(),
          updatedAt: serverTimestamp(),
        });
        job.selectedWorkerId = job.activeWorkerId;
      }

      const workerId = job.selectedWorkerId ?? null;

      if (!workerId) {
        throw new Error("El chat se habilita cuando hay un changero asignado.");
      }

      const chatRef = getChatRef(jobId);
      const chatSnapshot = await getDoc(chatRef);

      if (!chatSnapshot.exists()) {
        await setDoc(chatRef, {
          jobId,
          clientId: job.clientId,
          workerId,
          participantIds: [job.clientId, workerId],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          lastMessage: null,
          lastMessageAt: null,
        });
      }

      const messageRef = await addDoc(getMessagesCollection(jobId), {
        jobId,
        senderId,
        senderName: resolvedSenderName,
        text: normalizedText,
        createdAt: serverTimestamp(),
      });

      await updateDoc(chatRef, {
        lastMessage: normalizedText,
        lastMessageAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const recipientId = senderId === job.clientId ? workerId : job.clientId;

      if (recipientId) {
        await notificationService.create({
          userId: recipientId,
          type: "message",
          title: "Nuevo mensaje",
          body: `Recibiste un mensaje en "${job.title ?? "una changa"}".`,
          jobId,
          roleTarget: recipientId === job.clientId ? "client" : "worker",
          action: "open_chat",
          senderId,
          recipientId,
        });
      }

      return messageRef;
    } catch (error) {
      console.error("[QCHANGA:chat:error]", {
        jobId,
        senderId,
        error,
      });
      debugError("messageService", "sendMessage:failed", error, { jobId, senderId });
      if (error instanceof Error && !(error instanceof FirebaseError)) {
        throw error;
      }

      throw new Error(mapMessageError(error));
    }
  },
};
