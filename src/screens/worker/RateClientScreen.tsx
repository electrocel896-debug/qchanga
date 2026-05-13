import { useEffect, useState } from "react";
import { Text } from "react-native";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";

import { FormTextField } from "@/components/forms/FormTextField";
import { Button } from "@/components/ui/Button";
import { Screen } from "@/components/ui/Screen";
import { useAuth } from "@/hooks/useAuth";
import { ratingService } from "@/services/ratingService";
import { colors } from "@/theme/colors";
import { Review } from "@/types/entities";
import { WorkerStackScreenProps } from "@/types/navigation";
import { CreateRatingFormValues, createRatingSchema } from "@/validation/rating.schemas";

type Props = WorkerStackScreenProps<"RateClient">;

export const RateClientScreen = ({ route, navigation }: Props) => {
  const { profile } = useAuth();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [existingReview, setExistingReview] = useState<Review | null>(null);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { control, handleSubmit } = useForm<CreateRatingFormValues>({
    resolver: zodResolver(createRatingSchema),
    defaultValues: {
      score: 5,
      comment: "",
    },
  });

  useEffect(() => {
    const loadReview = async () => {
      if (!profile?.id) {
        setLoading(false);
        return;
      }

      try {
        setSubmitError(null);
        const review = await ratingService.getByJobAndReviewer(route.params.jobId, profile.id);
        setExistingReview(review);
      } catch (error) {
        setSubmitError(error instanceof Error ? error.message : "No se pudo cargar la resena.");
      } finally {
        setLoading(false);
      }
    };

    void loadReview();
  }, [profile?.id, route.params.jobId]);

  const onSubmit = async (values: CreateRatingFormValues) => {
    if (!profile?.id) {
      setSubmitError("No hay una sesión activa.");
      return;
    }

    if (existingReview) {
      setSubmitError("La resena ya fue enviada.");
      return;
    }

    setSubmitError(null);
    setSuccess(null);
    setIsSubmitting(true);

    try {
      await ratingService.createRating({
        jobId: route.params.jobId,
        fromUserId: profile.id,
        toUserId: route.params.clientId,
        rating: values.score,
        comment: values.comment ?? "",
      });
      const review = await ratingService.getByJobAndReviewer(route.params.jobId, profile.id);
      setExistingReview(review);
      setSuccess("Calificación enviada");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo enviar la calificación.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Screen title="Calificar solicitante" subtitle="Disponible al finalizar la changa.">
      {loading ? <Text>Cargando resena...</Text> : null}
      {success ? <Text style={{ color: colors.success, fontWeight: "600" }}>{success}</Text> : null}
      {existingReview ? (
        <Text style={{ color: colors.mutedText }}>La resena ya fue enviada.</Text>
      ) : null}
      <FormTextField control={control} name={"score"} label="Puntaje (1 a 5)" />
      <FormTextField control={control} name={"comment"} label="Comentario" multiline />
      {submitError ? <Text style={{ color: colors.danger }}>{submitError}</Text> : null}
      <Button
        title={isSubmitting ? "Enviando..." : "Enviar calificación"}
        onPress={handleSubmit(onSubmit)}
        disabled={isSubmitting || loading || Boolean(existingReview)}
      />
    </Screen>
  );
};



