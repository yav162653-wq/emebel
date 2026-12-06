import type { z } from "zod";
import {
  csrfTokenResponseSchema,
  emailSchema,
  externalProvidersResponseSchema,
  loginSchema,
  okResponseSchema,
  passwordChangeSchema,
  profileSchema,
  publicIdentitySchema,
  publicUserSchema,
  registerSchema,
  tokenSchema,
} from "../../../../lib/api-zod/src";

export type LoginDto = z.infer<typeof loginSchema>;
export type RegisterDto = z.infer<typeof registerSchema>;
export type ProfileUpdateDto = z.infer<typeof profileSchema>;
export type PasswordChangeDto = z.infer<typeof passwordChangeSchema>;
export type EmailDto = z.infer<typeof emailSchema>;
export type TokenDto = z.infer<typeof tokenSchema>;
export type UserResponseDto = z.infer<typeof publicUserSchema>;
export type IdentityResponseDto = z.infer<typeof publicIdentitySchema>;
export type IdentityListResponseDto = z.infer<typeof publicIdentitySchema>[];
export type ExternalProvidersResponseDto = z.infer<typeof externalProvidersResponseSchema>;
export type CsrfTokenResponseDto = z.infer<typeof csrfTokenResponseSchema>;
export type PasswordChangeResponseDto = z.infer<typeof okResponseSchema>;
