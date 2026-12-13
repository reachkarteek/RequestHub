import { z } from 'zod';

/** Mirrors the server policy: 10–128 chars, letters and numbers (FR-002). */
export const passwordSchema = z
  .string()
  .min(10, 'At least 10 characters')
  .max(128, 'At most 128 characters')
  .regex(/[A-Za-z]/, 'Include at least one letter')
  .regex(/\d/, 'Include at least one number');

export const emailSchema = z.string().trim().min(1, 'Email is required').email('Enter a valid email').max(254);
