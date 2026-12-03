import { z } from 'zod';

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Must be a 6-digit hex color like #2563EB');

export const themeConfigSchema = z.object({
  primary: hexColorSchema.optional(),
  primaryDark: hexColorSchema.optional(),
  primaryLight: hexColorSchema.optional(),
  headerBg: hexColorSchema.optional(),
  headerText: hexColorSchema.optional(),
  buttonBg: hexColorSchema.optional(),
  buttonText: hexColorSchema.optional(),
  background: hexColorSchema.optional(),
  surface: hexColorSchema.optional(),
  text: hexColorSchema.optional(),
  textMuted: hexColorSchema.optional(),
});

export const mobilePhoneSchema = z
  .string()
  .trim()
  .min(10, 'Enter a valid 10-digit mobile number')
  .max(15, 'Mobile number is too long');
