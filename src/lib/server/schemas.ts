import "server-only";
import { z } from "zod";

const password = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(200, "Password is too long.")
  .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "Include at least one letter and one number.");

export const registerSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  password,
  displayName: z.string().trim().min(1, "Enter your name.").max(80),
});

export const loginSchema = z.object({
  email: z.string().trim().min(1).max(254),
  password: z.string().min(1).max(200),
});

export const profileSchema = z.object({ displayName: z.string().trim().min(1).max(80) });

export const passwordChangeSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: password });

export const apiKeySchema = z.object({
  apiKey: z
    .string()
    .trim()
    .min(10, "That key looks too short.")
    .max(512, "That key looks too long.")
    .regex(/^[\x21-\x7e]+$/, "API keys cannot contain spaces or special characters."),
});

const modelId = z.string().trim().min(1).max(120).regex(/^[A-Za-z0-9._:\-/]+$/, "Invalid model id.");

export const chatSchema = z.object({
  conversationId: z.uuid().optional(),
  provider: z.string().min(1).max(32),
  model: modelId,
  mode: z.enum(["send", "regenerate", "edit"]).default("send"),
  content: z.string().max(100_000, "Message is too long (100,000 characters max).").optional(),
  messageId: z.uuid().optional(),
});

export const conversationPatchSchema = z
  .object({
    title: z.string().trim().min(1).max(120).optional(),
    archived: z.boolean().optional(),
    systemPrompt: z.string().max(8000).optional(),
    temperature: z.number().min(0).max(2).nullable().optional(),
  })
  .strict();

export const preferencesSchema = z
  .object({
    theme: z.enum(["system", "light", "dark"]).optional(),
    defaultProvider: z.string().max(32).nullable().optional(),
    defaultModel: modelId.nullable().optional(),
    memoryEnabled: z.boolean().optional(),
    sendOnEnter: z.boolean().optional(),
  })
  .strict();

export const memorySchema = z.object({ content: z.string().trim().min(1).max(1000) });
export const memoryPatchSchema = z.object({ content: z.string().trim().min(1).max(1000).optional(), enabled: z.boolean().optional() }).strict();

export const adminUserPatchSchema = z
  .object({ status: z.enum(["active", "suspended"]).optional(), role: z.enum(["user", "admin"]).optional() })
  .strict();

export const deleteAccountSchema = z.object({ confirm: z.literal("DELETE") });

export const uuidParam = z.uuid();
