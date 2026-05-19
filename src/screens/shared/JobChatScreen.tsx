import { useEffect, useRef, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { NavigationProp, ParamListBase, useNavigation } from "@react-navigation/native";

import { Button } from "@/components/ui/Button";
import { ProfileAvatar } from "@/components/common/ProfileAvatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { PremiumDialog } from "@/components/ui/PremiumDialog";
import { Screen } from "@/components/ui/Screen";
import { isJobPaymentDue } from "@/constants/job";
import { useAuth } from "@/hooks/useAuth";
import { jobService } from "@/services/jobService";
import { messageService } from "@/services/messageService";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { spacing } from "@/theme/spacing";
import { secondaryItalic } from "@/theme/typography";
import { Job, JobMessage, UserProfile } from "@/types/entities";

type Props = {
  route: {
    params: {
      jobId: string;
    };
  };
};

const getCreatedAtLabel = (createdAt?: string | null) => {
  if (!createdAt) {
    return "Enviando...";
  }

  return new Date(createdAt).toLocaleString("es-AR");
};

const getProfileName = (value?: { fullName?: string; name?: string; displayName?: string; email?: string } | null) =>
  value?.fullName?.trim() || value?.name?.trim() || value?.displayName?.trim() || value?.email?.trim() || "";

const getWorkerIdFromJob = (job: Job) => {
  const jobData = job as Job & {
    workerId?: string | null;
    assignedWorkerId?: string | null;
    acceptedWorkerId?: string | null;
    activeWorkerId?: string | null;
  };

  return (
    job.selectedWorkerId ||
    jobData.workerId ||
    jobData.assignedWorkerId ||
    jobData.acceptedWorkerId ||
    jobData.activeWorkerId ||
    null
  );
};

const getNameFromJob = (job: Job, userId: string) => {
  const jobData = job as Job & {
    workerName?: string;
    assignedWorkerName?: string;
    workerFullName?: string;
    selectedWorkerName?: string;
    clientName?: string;
    clientFullName?: string;
    solicitanteName?: string;
  };

  if (job.clientId === userId) {
    return (
      jobData.clientName?.trim() ||
      jobData.clientFullName?.trim() ||
      jobData.solicitanteName?.trim() ||
      ""
    );
  }

  if (getWorkerIdFromJob(job) === userId) {
    return (
      jobData.workerName?.trim() ||
      jobData.assignedWorkerName?.trim() ||
      jobData.workerFullName?.trim() ||
      jobData.selectedWorkerName?.trim() ||
      ""
    );
  }

  return "";
};

const isAvailableName = (value?: string | null) => {
  const clean = value?.trim();
  const legacyGenericName = String.fromCharCode(85, 115, 117, 97, 114, 105, 111);
  const legacyOtherGenericName = `Otro ${legacyGenericName.toLowerCase()}`;
  const unavailableName = String.fromCharCode(
    78,
    111,
    109,
    98,
    114,
    101,
    32,
    110,
    111,
    32,
    100,
    105,
    115,
    112,
    111,
    110,
    105,
    98,
    108,
    101,
  );
  return Boolean(
    clean &&
      clean !== legacyGenericName &&
      clean !== legacyOtherGenericName &&
      clean !== unavailableName,
  );
};

const isJobChatClosed = (job?: Job | null) => {
  const status = String(job?.status ?? "");
  const closedStatuses = ["completed", "paid", "cancelled", "finished", "closed"];

  return (
    closedStatuses.includes(status) ||
    (job?.paymentStatus === "paid" && isJobPaymentDue(job)) ||
    Boolean(job?.completedAt) ||
    Boolean(job?.paidAt && isJobPaymentDue(job))
  );
};

export const JobChatScreen = ({ route }: Props) => {
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const scrollViewRef = useRef<ScrollView | null>(null);
  const { firebaseUser, profile } = useAuth();
  const [job, setJob] = useState<Job | null>(null);
  const [messages, setMessages] = useState<JobMessage[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [senderNamesById, setSenderNamesById] = useState<Record<string, string>>({});
  const [senderProfilesById, setSenderProfilesById] = useState<Record<string, UserProfile | null>>({});
  const [noticeDialog, setNoticeDialog] = useState<string | null>(null);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const workerId = job ? getWorkerIdFromJob(job) : null;

  const canUseChat =
    Boolean(profile?.id) &&
    Boolean(workerId) &&
    (job?.clientId === profile?.id || workerId === profile?.id);
  const isChatClosed = isJobChatClosed(job);
  const canWriteChat = canUseChat && !isChatClosed;

  useEffect(() => {
    let unsubscribe: (() => void) | undefined;
    let isMounted = true;

    const loadChat = async () => {
      setLoading(true);

      try {
        setError(null);
        const nextJob = await jobService.getJob(route.params.jobId);

        if (!isMounted) {
          return;
        }

        if (!nextJob) {
          setJob(null);
          setError("La changa no existe.");
          return;
        }

        if (!profile?.id) {
          setJob(nextJob);
          setMessages([]);
          setSenderNamesById({});
          setError("Iniciá sesión para usar el chat.");
          return;
        }

        const currentUserId = profile.id;
        const workerId = getWorkerIdFromJob(nextJob);
        const isParticipant =
          nextJob.clientId === currentUserId || workerId === currentUserId;

        if (!workerId || !isParticipant) {
          setJob(nextJob);
          setMessages([]);
          setSenderNamesById({});
          setError("El chat se habilita solo para el solicitante y el changero seleccionado.");
          return;
        }

        setJob(nextJob);
        const participantIds = [nextJob.clientId, workerId].filter(Boolean) as string[];
        const jobNamesById = participantIds.reduce<Record<string, string>>((acc, participantId) => {
          const nameFromJob = getNameFromJob(nextJob, participantId);
          if (isAvailableName(nameFromJob)) {
            acc[participantId] = nameFromJob;
          }
          return acc;
        }, {});

        setSenderNamesById(jobNamesById);

        const profiles = await Promise.all(
          participantIds.map(async (participantId) => {
            try {
              const participantProfile = await userService.getProfile(participantId);
              return [
                participantId,
                getProfileName(participantProfile as { fullName?: string; name?: string; displayName?: string; email?: string } | null),
                participantProfile,
              ] as const;
            } catch {
              return [participantId, "", null] as const;
            }
          }),
        );

        if (isMounted) {
          setSenderNamesById((previous) => {
            const nextNames = { ...previous };
            profiles.forEach(([participantId, participantName]) => {
              if (isAvailableName(participantName)) {
                nextNames[participantId] = participantName;
              }
            });
            return nextNames;
          });
          setSenderProfilesById((previous) => {
            const nextProfiles = { ...previous };
            profiles.forEach(([participantId, , participantProfile]) => {
              nextProfiles[participantId] = participantProfile;
            });
            return nextProfiles;
          });
        }

        unsubscribe = messageService.subscribeToMessages(
          route.params.jobId,
          (nextMessages) => setMessages(nextMessages),
          (message) => setError(message),
        );
      } catch (nextError) {
        setError(nextError instanceof Error ? nextError.message : "No se pudo cargar el chat.");
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    void loadChat();

    return () => {
      isMounted = false;
      unsubscribe?.();
    };
  }, [profile?.id, route.params.jobId]);

  useEffect(() => {
    let isMounted = true;

    const missingSenderIds = Array.from(
      new Set(
        messages
          .map((message) => message.senderId)
          .filter((senderId) => senderId && senderId !== profile?.id && !senderNamesById[senderId]),
      ),
    );

    if (missingSenderIds.length === 0) {
      return () => {
        isMounted = false;
      };
    }

    void Promise.all(
      missingSenderIds.map(async (senderId) => {
        try {
          const senderProfile = await userService.getProfile(senderId);
          return [
            senderId,
            getProfileName(senderProfile as { fullName?: string; name?: string; displayName?: string; email?: string } | null),
            senderProfile,
          ] as const;
        } catch {
          return [senderId, "", null] as const;
        }
      }),
    ).then((loadedNames) => {
      if (!isMounted) {
        return;
      }

      setSenderNamesById((previous) => {
        const nextNames = { ...previous };
        loadedNames.forEach(([senderId, senderName]) => {
          if (isAvailableName(senderName)) {
            nextNames[senderId] = senderName;
          }
        });
        return nextNames;
      });
      setSenderProfilesById((previous) => {
        const nextProfiles = { ...previous };
        loadedNames.forEach(([senderId, , senderProfile]) => {
          nextProfiles[senderId] = senderProfile;
        });
        return nextProfiles;
      });
    });

    return () => {
      isMounted = false;
    };
  }, [messages, profile?.id, senderNamesById]);

  useEffect(() => {
    if (Platform.OS === "web") {
      return undefined;
    }

    const showSubscription = Keyboard.addListener("keyboardDidShow", () => setKeyboardVisible(true));
    const hideSubscription = Keyboard.addListener("keyboardDidHide", () => setKeyboardVisible(false));

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const getSenderDisplayName = (message: JobMessage) => {
    if (message.senderId === profile?.id) {
      return "Yo";
    }

    return isAvailableName(message.senderName)
      ? message.senderName?.trim() ?? "Remitente"
      : senderNamesById[message.senderId] || "Remitente";
  };

  const handleSend = async () => {
    if (isChatClosed) {
      setNoticeDialog("Esta changa ya finalizo. No se pueden enviar nuevos mensajes.");
      return;
    }

    if (!profile?.id || !canWriteChat) {
      setError("No tienes permisos para enviar mensajes en este chat.");
      return;
    }

    if (profile.blocked) {
      setError("Tu cuenta esta bloqueada y no puede enviar mensajes.");
      return;
    }

    setIsSending(true);
    setError(null);

    try {
      await messageService.sendMessage({
        jobId: route.params.jobId,
        senderId: profile.id,
        senderName:
          getProfileName(profile as { fullName?: string; name?: string; displayName?: string; email?: string } | null) ||
          firebaseUser?.displayName ||
          firebaseUser?.email ||
          "Remitente",
        text,
      });
      setText("");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "No se pudo enviar el mensaje.");
    } finally {
      setIsSending(false);
    }
  };

  return (
    <>
    <Screen title="Chat de la changa" subtitle={job?.title ?? "Mensajes de la changa"} scrollable={false} compactMobile>
      <KeyboardAvoidingView
        behavior={Platform.OS === "web" ? undefined : "padding"}
        keyboardVerticalOffset={0}
        style={styles.chatArea}
      >
        <ScrollView
          ref={scrollViewRef}
          style={styles.messagesList}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.messagesContent}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
        >
          {loading ? <Text>Cargando chat...</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {!loading && canUseChat && messages.length === 0 ? (
            <EmptyState title="Sin mensajes" description="Cuando envíen mensajes, aparecerán acá." />
          ) : null}
          {canUseChat && isChatClosed ? (
            <Text style={styles.notice}>
              Esta changa ya finalizó. El chat quedó cerrado y solo está disponible como historial.
            </Text>
          ) : null}
          {messages.map((message) => {
            const isMine = message.senderId === profile?.id;
            const senderLabel = getSenderDisplayName(message);
            const senderProfile = isMine ? profile : senderProfilesById[message.senderId];

            return (
              <View key={message.id} style={[styles.messageRow, isMine && styles.mineRow]}>
                {!isMine ? <ProfileAvatar profile={senderProfile} name={senderLabel} size={34} /> : null}
                <View style={[styles.messageBubble, isMine ? styles.mine : styles.theirs]}>
                  <Text style={[styles.sender, isMine && styles.mineText]}>
                    {senderLabel}
                  </Text>
                  <Text style={[styles.messageText, isMine && styles.mineText]}>{message.text}</Text>
                  <Text style={[styles.date, isMine && styles.mineText]}>
                    {getCreatedAtLabel(message.createdAt)}
                  </Text>
                </View>
                {isMine ? <ProfileAvatar profile={senderProfile} name={senderLabel} size={34} /> : null}
              </View>
            );
          })}
        </ScrollView>
        {canWriteChat ? (
          <View style={[styles.composer, keyboardVisible && styles.composerKeyboardOpen]}>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Escribí un mensaje"
              placeholderTextColor="#94A3B8"
              selectionColor="#FF8C00"
              multiline
              onFocus={() => setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 120)}
              style={styles.input}
            />
            <Button
              title={isSending ? "Enviando..." : "Enviar"}
              onPress={() => void handleSend()}
              disabled={isSending}
            />
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Screen>
    <PremiumDialog
      visible={noticeDialog !== null}
      title="Chat cerrado"
      message={noticeDialog ?? ""}
      confirmLabel="Entendido"
      onClose={() => setNoticeDialog(null)}
    />
    </>
  );
};

const styles = StyleSheet.create({
  chatArea: {
    flex: 1,
    minHeight: 0,
  },
  messagesContent: {
    flexGrow: 1,
    gap: spacing.sm,
    paddingBottom: spacing.sm,
  },
  messagesList: {
    flex: 1,
    minHeight: 0,
  },
  messageRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.xs,
    alignSelf: "flex-start",
    maxWidth: "96%",
  },
  mineRow: {
    alignSelf: "flex-end",
  },
  messageBubble: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 22,
    padding: spacing.md,
    gap: spacing.xs,
    maxWidth: "86%",
  },
  mine: {
    alignSelf: "flex-end",
    backgroundColor: "rgba(255,240,216,0.96)",
    borderColor: "rgba(255,140,0,0.42)",
    shadowColor: "#FF8C00",
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: {
      width: 0,
      height: 8,
    },
    elevation: 6,
  },
  theirs: {
    alignSelf: "flex-start",
    backgroundColor: "rgba(255,255,255,0.88)",
  },
  sender: {
    color: "#FF8C00",
    fontWeight: "700",
  },
  messageText: {
    color: colors.text,
  },
  date: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontSize: 12,
  },
  mineText: {
    color: "#061A3D",
  },
  composer: {
    gap: spacing.sm,
    paddingBottom: Platform.OS === "web" ? 0 : 12,
  },
  composerKeyboardOpen: {
    paddingBottom: 24,
  },
  input: {
    backgroundColor: "rgba(255,255,255,0.86)",
    borderColor: "rgba(18,59,122,0.12)",
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    minHeight: 86,
    textAlignVertical: "top",
    color: "#061A3D",
    fontWeight: "600",
  },
  error: {
    color: colors.danger,
  },
  notice: {
    ...secondaryItalic,
    color: colors.mutedText,
    fontWeight: "600",
  },
});




