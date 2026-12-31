import { askDeepSeek } from "@/lib/ai/deepseek"
import { buildClassifierPrompt } from "@/lib/ai/prompts"
import { AiError } from "@/lib/ai/types"
import type { PublicCourse, QuestionAnalysis } from "@/lib/chatbot/types"
import { questionAnalysisSchema, type ChatRequest } from "@/lib/validations/chat-schema"

function parseAnalysis(text: string): QuestionAnalysis | null {
  try {
    const parsed = questionAnalysisSchema.safeParse(JSON.parse(text))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/** Asks the model what the student wants. The result selects a query; it never holds an answer. */
export async function analyzeQuestion(
  request: ChatRequest,
  courses: PublicCourse[],
  pageCourse?: PublicCourse
): Promise<QuestionAnalysis> {
  const messages = [
    { role: "system" as const, content: buildClassifierPrompt(courses, pageCourse) },
    ...(request.history ?? []),
    { role: "user" as const, content: request.message },
  ]
  for (let attempt = 0; attempt < 2; attempt++) {
    const analysis = parseAnalysis(await askDeepSeek(messages, { json: true, maxTokens: 300 }))
    if (analysis) return analysis
  }
  throw new AiError("bad_response", "The classifier did not return the expected JSON")
}
