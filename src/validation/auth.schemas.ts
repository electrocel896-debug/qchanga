import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().min(1, "Ingresa tu correo electronico o DNI."),
  password: z.string().min(6, "La contrasena debe tener al menos 6 caracteres."),
});

export const registerSchema = z.object({
  firstName: z.string().trim().min(2, "Ingresa tu nombre."),
  lastName: z.string().trim().min(2, "Ingresa tu apellido."),
  phone: z.string().regex(/^\d{8,12}$/, "Ingresa solo numeros, sin 0 ni prefijo."),
  address: z.string().trim().min(5, "Ingresa tu direccion."),
  dni: z.string().regex(/^\d{7,8}$/, "Ingresa un DNI valido."),
  email: z.string().email("Ingresa un email valido."),
  password: z.string().min(6, "La contrasena debe tener al menos 6 caracteres."),
  confirmPassword: z.string().min(6, "Confirma tu contrasena."),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Las contrasenas no coinciden.",
  path: ["confirmPassword"],
});

export type LoginFormValues = z.infer<typeof loginSchema>;
export type RegisterFormValues = z.infer<typeof registerSchema>;
