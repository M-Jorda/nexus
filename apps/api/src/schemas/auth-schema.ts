import { z } from 'zod'
import { isValidFirstName } from '@nexus/types'

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})


export const verifyTotpSchema = z.object({
  code: z.string().length(6),
  challengeToken: z.string().optional(),
})


export const refreshBodySchema = z.object({
  refreshToken: z.string().optional(),
})


// Mel, 2026-11-04 (NEXUS Alpha): an account created from the app, with an
// invitation code (lib/invite-code.ts). 12 characters at least, as
// scripts/create-user.ts.
export const MIN_PASSWORD = 12

export const registerSchema = z.object({
  inviteCode: z.string().trim().min(1).max(60),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(MIN_PASSWORD).max(200),
  firstName: z
    .string()
    .trim()
    .transform((name) => name.replace(/ +/g, ' '))
    .refine((name) => isValidFirstName(name), 'first name'),
})
