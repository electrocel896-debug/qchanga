import { z } from "zod";

import { JOB_CATEGORIES } from "@/constants/categories";
import { PAYMENT_METHODS } from "@/constants/job";

const numberFromInput = (requiredMessage: string, invalidMessage: string) =>
  z.preprocess((value) => {
    if (value === "" || value === null || typeof value === "undefined") {
      return undefined;
    }

    if (typeof value === "string") {
      const normalizedValue = Number(value.replace(",", "."));
      return Number.isNaN(normalizedValue) ? value : normalizedValue;
    }

    return value;
  }, z.number({ required_error: requiredMessage }).positive(invalidMessage));

export const createJobSchema = z.object({
  title: z.string().trim().min(5, "El titulo es demasiado corto."),
  category: z.preprocess(
    (value) => (typeof value === "string" && value.trim().length === 0 ? undefined : value),
    z.enum(JOB_CATEGORIES, {
      required_error: "Seleccioná una categoría para continuar.",
      invalid_type_error: "Seleccioná una categoría para continuar.",
    }),
  ),
  description: z.string().trim().min(15, "Describí mejor la changa."),
  address: z
    .string()
    .trim()
    .min(1, "Ingresa una calle valida.")
    .regex(/^[\p{L}\p{N}. ]+$/u, "Ingresa una calle valida."),
  streetNumber: z.string().trim().min(1, "Ingresa el numero."),
  city: z.string().trim().min(2, "Ingresa una ciudad valida."),
  province: z.string().trim().min(2, "Ingresa una provincia valida."),
  estimatedHours: numberFromInput("Ingresa las horas estimadas.", "Ingresa horas estimadas validas."),
  paymentMethod: z.enum(PAYMENT_METHODS),
});

export type CreateJobFormValues = z.infer<typeof createJobSchema>;
