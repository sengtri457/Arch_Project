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
