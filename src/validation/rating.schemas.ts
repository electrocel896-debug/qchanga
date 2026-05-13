import { z } from "zod";

export const createRatingSchema = z.object({
  score: z.coerce.number().int().min(1, "El puntaje minimo es 1.").max(5, "El puntaje maximo es 5."),
  comment: z.string().max(300, "El comentario es demasiado largo.").optional(),
});

export type CreateRatingFormValues = z.infer<typeof createRatingSchema>;
