import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { FormTextField } from "@/components/forms/FormTextField";
import { ProfileAvatar } from "@/components/common/ProfileAvatar";
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { ratingService } from "@/services/ratingService";
import { userService } from "@/services/userService";
import { colors } from "@/theme/colors";
import { Review, UserProfile } from "@/types/entities";
import { ClientStackScreenProps } from "@/types/navigation";
import { CreateRatingFormValues, createRatingSchema } from "@/validation/rating.schemas";

type Props = ClientStackScreenProps<"RateWorker">;

export const RateWorkerScreen = ({ route, navigation }: Props) => {
  const { profile } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [existingReview, setExistingReview] = useState<Review | null>(null);
  const [workerProfile, setWorkerProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { control, handleSubmit, setValue, watch } = useForm<CreateRatingFormValues>({
    resolver: zodResolver(createRatingSchema),
    defaultValues: {
      score: 5,
      comment: "",
    },
  });
  const selectedScore = watch("score");

  useEffect(() => {
    const loadReview = async () => {
      if (!profile?.id) {
        setLoading(false);
        return;
      }

      try {
        setSubmitError(null);
        const [review, loadedWorkerProfile] = await Promise.all([
          ratingService.getByJobAndReviewer(route.params.jobId, profile.id, route.params.workerId),
          userService.getPublicProfile(route.params.workerId),
        ]);
        setExistingReview(review);
        setWorkerProfile(loadedWorkerProfile);
      } catch (error) {
        setSubmitError(error instanceof Error ? error.message : "No se pudo cargar la calificación.");
      } finally {
        setLoading(false);
      }
    };

    void loadReview();
  }, [profile?.id, route.params.jobId, route.params.workerId]);

  const onSubmit = async (values: CreateRatingFormValues) => {
    if (!profile?.id) {
      setSubmitError("No hay una sesión activa.");
      return;
    }

    if (existingReview) {
      setSubmitError("Ya calificaste esta changa.");
      return;
    }

    setSubmitError(null);
    setSuccess(null);
    setIsSubmitting(true);

    try {
      await ratingService.createRating({
        jobId: route.params.jobId,
        fromUserId: profile.id,
        toUserId: route.params.workerId,
        rating: values.score,
        comment: values.comment ?? "",
      });
      const review = await ratingService.getByJobAndReviewer(
        route.params.jobId,
        profile.id,
        route.params.workerId,
      );
      setExistingReview(review);
      setSuccess("Calificación enviada");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo enviar la calificación.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Screen title="Calificar changero" subtitle="Disponible cuando la changa está finalizada.">
      {loading ? <Text>Cargando calificación...</Text> : null}
      {success ? <Text style={styles.success}>{success}</Text> : null}
      <View style={styles.targetHeader}>
        <ProfileAvatar profile={workerProfile} name={workerProfile?.fullName || "Changero"} size={52} />
        <Text style={styles.meta}>{workerProfile?.fullName || "Changero verificado"}</Text>
      </View>
      {existingReview ? <Text style={styles.meta}>Ya calificaste esta changa.</Text> : null}
      {!existingReview ? (
        <>
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((score) => (
              <Pressable
                key={score}
                onPress={() => setValue("score", score, { shouldValidate: true })}
                disabled={isSubmitting}
              >
                <Text style={styles.star}>{score <= selectedScore ? "★" : "☆"}</Text>
              </Pressable>
            ))}
          </View>
          <FormTextField control={control} name="comment" label="Comentario opcional" multiline />
        </>
      ) : null}
      {submitError ? <Text style={styles.error}>{submitError}</Text> : null}
      {!existingReview ? (
        <Button
          title={isSubmitting ? "Enviando..." : "Enviar calificación"}
          onPress={handleSubmit(onSubmit)}
          disabled={isSubmitting || loading}
        />
      ) : null}
    </Screen>
  );
};

const styles = StyleSheet.create({
  starsRow: {
    flexDirection: "row",
    gap: 8,
  },
  targetHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  star: {
    color: colors.accent,
    fontSize: 34,
    fontWeight: "800",
  },
  success: {
    color: colors.success,
    fontWeight: "600",
  },
  meta: {
    color: colors.mutedText,
  },
  error: {
    color: colors.danger,
  },
});



