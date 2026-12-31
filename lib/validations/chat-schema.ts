import { z } from "zod"
import { CHAT_INTENTS, MAX_HISTORY_LENGTH, MAX_HISTORY_MESSAGES, MAX_MESSAGE_LENGTH } from "@/lib/chatbot/types"

export const MAX_REQUEST_LENGTH = 40_000

export const chatRequestSchema = z.object({
  message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(MAX_HISTORY_LENGTH),
      })
    )
    .max(MAX_HISTORY_MESSAGES)
    .optional(),
  /** Slug of the course page the student is on, so "this course" can be understood. */
  pageCourse: z
    .string()
    .regex(/^[a-z0-9-]{1,120}$/i)
    .optional(),
})

export type ChatRequest = z.infer<typeof chatRequestSchema>
export type ChatHistoryMessage = NonNullable<ChatRequest["history"]>[number]

/** The classifier's JSON. An intent we do not know becomes UNKNOWN, which gets the safe reply. */
export const questionAnalysisSchema = z.object({
  intent: z.enum(CHAT_INTENTS).catch("UNKNOWN"),
  courseNames: z
    .array(z.string())
    .default([])
    .transform((names) => [...new Set(names.map((n) => n.trim().slice(0, 100)).filter(Boolean))].slice(0, 5)),
  requiresMultipleCourses: z.boolean().default(false),
})
