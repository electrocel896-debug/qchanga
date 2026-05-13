import { z } from "zod";

import { JOB_CATEGORIES } from "@/constants/categories";

const genderValues = ["femenino", "masculino", "no_binario", "prefiero_no_decir"] as const;
const dniValidationMessage = "Ingresá un DNI válido, solo números, de 7 u 8 dígitos.";

export const profileSchema = z
  .object({
    fullName: z.string().min(3, "Nombre demasiado corto."),
    phone: z.string().regex(/^\d{8,12}$/, "Ingresa solo numeros, sin 0 ni prefijo."),
    nationality: z.string().optional(),
    dni: z
      .string()
      .regex(/^\d{7,8}$/, dniValidationMessage),
    address: z.string().optional(),
    street: z.string().trim().min(2, "Ingresa una calle valida."),
    streetNumber: z.string().trim().min(1, "Ingresa el numero."),
    postalCode: z.string().trim().min(4, "Ingresa un codigo postal valido."),
    city: z.string().trim().min(2, "Ingresa una ciudad valida."),
    birthDate: z.string().optional(),
    age: z.coerce.number().min(18, "Debes ser mayor de 18 anos."),
    gender: z.enum(genderValues, {
      errorMap: () => ({ message: "Selecciona un genero valido." }),
    }),
    profilePhotoUrl: z
      .string()
      .refine((value) => value.length === 0 || /^https?:\/\/.+/i.test(value), "Ingresa una URL valida.")
      .optional(),
    dniPhotoUrl: z
      .string()
      .min(1, "Carga la foto frente del DNI.")
      .refine((value) => value.length === 0 || /^https?:\/\/.+/i.test(value), "Ingresa una URL valida."),
    dniBackPhotoUrl: z
      .string()
      .min(1, "Carga la foto dorso del DNI.")
      .refine((value) => value.length === 0 || /^https?:\/\/.+/i.test(value), "Ingresa una URL valida."),
    selfieUrl: z
      .string()
      .min(1, "Carga la foto selfie.")
      .refine((value) => value.length === 0 || /^https?:\/\/.+/i.test(value), "Ingresa una URL valida."),
    bio: z.string().trim().max(300, "La descripcion es demasiado larga.").optional(),
    categories: z.array(z.enum(JOB_CATEGORIES)),
  });

export type ProfileFormValues = z.infer<typeof profileSchema>;
