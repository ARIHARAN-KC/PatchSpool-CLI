import { z } from "zod";

export const DEFAULT_CHAT_MODEL_ID = "openrouter/free";

export const SUPPORTED_CHAT_MODELS = [
  DEFAULT_CHAT_MODEL_ID,
  "google/gemma-4-31b-it:free",
  "nvidia/nemotron-3-ultra-550b-a55b:free",
] as const;

export const chatModelSchema = z.enum(SUPPORTED_CHAT_MODELS, {
  error: "Choose a supported free OpenRouter model.",
});

export type SupportedChatModelId = z.infer<typeof chatModelSchema>;
