import { isUuid } from './server-access'
import type { PublicQuizQuestion, QuizFeedbackItem, QuizQuestion } from './types'

export function sanitizeQuizQuestionsForStudent(questions: QuizQuestion[]): PublicQuizQuestion[] {
  return questions.map((q) => ({
    id: q.id,
    prompt: q.prompt,
    options: [...q.options],
  }))
}

export function validateStudentQuizAnswers(
  answers: unknown,
  questions: QuizQuestion[]
): { ok: true; answers: number[] } | { ok: false; error: string } {
  if (!Array.isArray(answers)) {
    return { ok: false, error: 'answers must be an array of option indices' }
  }
  if (answers.length !== questions.length) {
    return {
      ok: false,
      error: `Expected ${questions.length} answer${questions.length === 1 ? '' : 's'}, received ${answers.length}`,
    }
  }

  const normalized: number[] = []
  for (let i = 0; i < questions.length; i++) {
    const val = answers[i]
    if (typeof val !== 'number' || !Number.isInteger(val)) {
      return { ok: false, error: `Answer for question ${i + 1} must be an integer index` }
    }
    if (val < 0 || val >= questions[i].options.length) {
      return { ok: false, error: `Answer for question ${i + 1} is out of range` }
    }
    normalized.push(val)
  }

  return { ok: true, answers: normalized }
}

export function gradeQuizSubmission(
  questions: QuizQuestion[],
  answers: number[],
  passScorePct: number
): { scorePct: number; passed: boolean; feedback: QuizFeedbackItem[] } {
  if (questions.length === 0) {
    return { scorePct: 0, passed: false, feedback: [] }
  }

  let correctCount = 0
  const feedback: QuizFeedbackItem[] = questions.map((question, idx) => {
    const correct = answers[idx] === question.correctIndex
    if (correct) correctCount += 1
    const item: QuizFeedbackItem = { questionId: question.id, correct }
    if (question.explanation && question.explanation.trim()) {
      item.explanation = question.explanation.trim()
    }
    return item
  })

  const scorePct = Math.round((correctCount / questions.length) * 100)
  return {
    scorePct,
    passed: scorePct >= passScorePct,
    feedback,
  }
}

export interface ValidatedAdminQuizPayload {
  module_id: string
  title: string
  pass_score_pct: number
  xp_reward: number
  is_published: boolean
  questions_json: QuizQuestion[]
}

export function validateAdminQuizPayload(
  body: unknown
): { ok: true; data: ValidatedAdminQuizPayload } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Request payload must be a JSON object' }
  }

  const raw = body as Record<string, unknown>
  const moduleId = String(raw.module_id ?? '').trim()
  if (!isUuid(moduleId)) {
    return { ok: false, error: 'Valid module_id UUID is required' }
  }

  const title = String(raw.title ?? '').trim()
  if (!title) {
    return { ok: false, error: 'Quiz title is required' }
  }
  if (title.length > 150) {
    return { ok: false, error: 'Quiz title must be 150 characters or fewer' }
  }

  const passScoreRaw = raw.pass_score_pct === undefined ? 80 : Number(raw.pass_score_pct)
  if (!Number.isInteger(passScoreRaw) || passScoreRaw < 1 || passScoreRaw > 100) {
    return { ok: false, error: 'pass_score_pct must be an integer between 1 and 100' }
  }

  const xpRewardRaw = raw.xp_reward === undefined ? 50 : Number(raw.xp_reward)
  if (!Number.isInteger(xpRewardRaw) || xpRewardRaw < 0 || xpRewardRaw > 500) {
    return { ok: false, error: 'xp_reward must be an integer between 0 and 500' }
  }

  const isPublished = raw.is_published === undefined ? true : Boolean(raw.is_published)

  const rawQuestions = raw.questions_json
  if (!Array.isArray(rawQuestions) || rawQuestions.length < 1 || rawQuestions.length > 10) {
    return { ok: false, error: 'questions_json must contain between 1 and 10 questions' }
  }

  const questions: QuizQuestion[] = []
  const seenIds = new Set<string>()
  for (let i = 0; i < rawQuestions.length; i++) {
    const q = rawQuestions[i]
    if (!q || typeof q !== 'object') {
      return { ok: false, error: `Question ${i + 1} must be an object` }
    }
    const qObj = q as Record<string, unknown>
    const id = String(qObj.id ?? `q-${i + 1}`).trim()
    const prompt = String(qObj.prompt ?? '').trim()
    if (!id) {
      return { ok: false, error: `Question ${i + 1} must have an id` }
    }
    if (seenIds.has(id)) {
      return { ok: false, error: `Duplicate question id "${id}"` }
    }
    seenIds.add(id)
    if (!prompt) {
      return { ok: false, error: `Question ${i + 1} prompt is required` }
    }

    if (!Array.isArray(qObj.options) || qObj.options.length < 2 || qObj.options.length > 4) {
      return { ok: false, error: `Question ${i + 1} must have between 2 and 4 options` }
    }

    const options = qObj.options.map((opt) => String(opt ?? '').trim())
    if (options.some((opt) => !opt)) {
      return { ok: false, error: `Question ${i + 1} contains an empty option` }
    }

    const correctIndex = Number(qObj.correctIndex)
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
      return {
        ok: false,
        error: `Question ${i + 1} correctIndex must be an integer between 0 and ${options.length - 1}`,
      }
    }

    const explanation =
      typeof qObj.explanation === 'string' && qObj.explanation.trim()
        ? qObj.explanation.trim()
        : undefined

    questions.push({
      id,
      prompt,
      options,
      correctIndex,
      ...(explanation ? { explanation } : {}),
    })
  }

  return {
    ok: true,
    data: {
      module_id: moduleId,
      title,
      pass_score_pct: passScoreRaw,
      xp_reward: xpRewardRaw,
      is_published: isPublished,
      questions_json: questions,
    },
  }
}
