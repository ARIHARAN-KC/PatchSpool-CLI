import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import {
  convertToModelMessages,
  streamText,
  safeValidateUIMessages,
  type InferUITools,
  type LanguageModelUsage,
  type UIMessage,
} from "ai";
import { db } from "@patchspool/database/client";
import type { Prisma } from "@patchspool/database";
import {
  chatModelSchema,
  getToolContracts,
  Mode,
  modeSchema,
  type ModeType,
  type ToolContracts,
} from "@patchspool/shared";
import { buildSystemPrompt } from "../system-prompt";
import type { AuthenticatedEnv } from "../middleware/require-auth";
import { getChatErrorMessage, resolveChatModel } from "../lib/models";

type ChatMessageMetadata = {
  mode?: ModeType;
  model?: string;
  durationMs?: number;
  usage?: LanguageModelUsage;
};

type PatchSpoolUIMessage = UIMessage<ChatMessageMetadata, never, InferUITools<ToolContracts>>;

const submitSchema = z.object({
  id: z.string(),
  messages: z
    .array(
      z.custom<PatchSpoolUIMessage>((value) => {
        return value != null && typeof value === "object" && "id" in value && "parts" in value;
      }),
    )
    .min(1),
  mode: modeSchema,
  model: chatModelSchema,
});

const submitValidator = zValidator("json", submitSchema, (result, c) => {
  if (!result.success) {
    const modelError = result.error.issues.find((issue) => issue.path[0] === "model");
    return c.json({ error: modelError?.message ?? "Invalid request body" }, 400);
  }
});

function hasPendingToolCalls(message: PatchSpoolUIMessage) {
  return message.parts.some((part) => {
    if (part.type === "dynamic-tool" || part.type.startsWith("tool-")) {
      const state = (part as { state?: string }).state;
      return state !== "output-available" && state !== "output-error";
    }

    return false;
  });
};

const app = new Hono<AuthenticatedEnv>()
  .post(
    "/",
    submitValidator,
    async (c) => {
      const userId = c.get("userId");
      const { id, messages, mode, model } = c.req.valid("json");

      const session = await db.session.findUnique({
        where: { id, userId },
      });

      if (!session) {
        return c.json({ error: "Session not found" }, 404);
      }

      const startTime = Date.now();
      const tools = getToolContracts(mode);
      const chatModel = resolveChatModel(model);
      const previousMessages = Array.isArray(session.messages)
        ? (session.messages as unknown as PatchSpoolUIMessage[])
        : [];
      const mergedMessages = [...previousMessages];
      
      for (const message of messages) {
        const incomingMessage = {
          ...message,
          metadata: { ...message.metadata, mode, model },
        } satisfies PatchSpoolUIMessage;

        const existingMessageIndex = mergedMessages.findIndex((m) => m.id === incomingMessage.id);

        if (existingMessageIndex === -1) {
          mergedMessages.push(incomingMessage);
        } else {
          mergedMessages[existingMessageIndex] = incomingMessage;
        }
      }

      // History can include tools from a previous Build turn while this turn is in Plan mode.
      const historyTools = getToolContracts(Mode.BUILD);
      const validation = await safeValidateUIMessages<PatchSpoolUIMessage>({
        messages: mergedMessages,
        tools: historyTools,
      });
      if (!validation.success) {
        return c.json({ error: "Invalid chat history" }, 400);
      }

      const nextMessages = validation.data;
      const modelMessages = await convertToModelMessages(nextMessages, {
        tools: historyTools,
        ignoreIncompleteToolCalls: true,
      });
      let completedUsage: LanguageModelUsage | null = null;
      let streamFailed = false;

      const result = streamText({
        model: chatModel,
        system: buildSystemPrompt({ mode }),
        messages: modelMessages,
        tools,
        maxRetries: 0,
        abortSignal: c.req.raw.signal,
        onError({ error }) {
          streamFailed = true;
          console.warn("OpenRouter stream failed", getChatErrorMessage(error));
        },
        onFinish(event) {
          completedUsage = event.totalUsage;
        },
      });

      return result.toUIMessageStreamResponse<PatchSpoolUIMessage>({
        originalMessages: nextMessages,
        generateMessageId: () => crypto.randomUUID(),
        messageMetadata({ part }) {
          if (part.type === "start") {
            return { mode, model };
          }

          if (part.type !== "finish") return undefined;

          return {
            mode,
            model,
            durationMs: Date.now() - startTime,
            ...(completedUsage ? { usage: completedUsage } : {}),
          };
        },
        async onFinish(event) {
          if (event.isAborted || streamFailed || !event.finishReason || event.finishReason === "error") return;

          if (hasPendingToolCalls(event.responseMessage)) return;

          const saved = await db.session.updateMany({
            where: { id, userId, updatedAt: session.updatedAt },
            data: {
              messages: event.messages as unknown as Prisma.InputJsonValue,
            },
          });
          if (saved.count === 0) {
            throw new Error("This session changed during the reply. Reopen the session and try again.");
          }
        },
        onError(error) {
          return getChatErrorMessage(error);
        },
      });
    },
  );

export default app;
