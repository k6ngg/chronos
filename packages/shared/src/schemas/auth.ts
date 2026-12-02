import { z } from 'zod';

export const registerInputSchema = z.object({
  name: z.string().trim().min(2, 'Nome deve ter pelo menos 2 caracteres').max(120),
  email: z.string().trim().toLowerCase().email('E-mail inválido').max(255),
  password: z
    .string()
    .min(8, 'Senha deve ter pelo menos 8 caracteres')
    .max(128, 'Senha muito longa'),
});

export const loginInputSchema = z.object({
  email: z.string().trim().toLowerCase().email('E-mail inválido').max(255),
  password: z.string().min(1, 'Informe a senha').max(128),
});

export const authUserSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().email(),
});

export const authSessionResponseSchema = z.object({
  accessToken: z.string(),
  expiresAt: z.number().int(),
  user: authUserSchema,
});

export type RegisterInput = z.infer<typeof registerInputSchema>;
export type LoginInput = z.infer<typeof loginInputSchema>;
export type AuthUser = z.infer<typeof authUserSchema>;
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;
