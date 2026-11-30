import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { APICallError } from "ai";
import { HTTPException } from "hono/http-exception";
import { chatModelSchema } from "@patchspool/shared";

const openrouter = createOpenRouter();

export function resolveChatModel(modelId: string) {
  const id = chatModelSchema.parse(modelId);

  if (!process.env.OPENROUTER_API_KEY?.trim()) {
    throw new HTTPException(503, { message: "Set OPENROUTER_API_KEY on the PatchSpool server." });
  }

  return openrouter.chat(id, {
    // Cap endpoint prices in addition to requiring a free model ID.
    provider: {
      require_parameters: true,
      max_price: { prompt: 0, completion: 0, request: 0 },
    },
  });
}

export function getChatErrorMessage(error: unknown) {
  if (APICallError.isInstance(error)) {
    switch (error.statusCode) {
      case 401:
      case 403:
        return "OpenRouter rejected the request. Check the server's API key and its permissions.";
      case 402:
        return "OpenRouter rejected the free request. Check the API key's account and limits.";
      case 429:
        return "OpenRouter's free rate limit was reached. Wait and try again.";
      case 404:
      case 503:
        return "The selected free model is unavailable. Try a different model with /models.";
    }
  }

  return "Chat failed. Try again or select another free model with /models.";
}
