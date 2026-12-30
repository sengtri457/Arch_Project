"use client"

import { useState } from "react"
import { CheckCircle2, ClipboardCheck, Loader2, RotateCcw, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useModuleQuiz, useSubmitQuiz } from "@/lib/react-query/hooks/use-gamification"
import type { QuizSubmitResult } from "@/lib/gamification/types"

interface ChapterQuizCardProps {
  userId: string | undefined
  moduleId: string | undefined
  unlocked: boolean
  onQuizPassed?: (result: QuizSubmitResult) => void
}

export function ChapterQuizCard({
  userId,
  moduleId,
  unlocked,
  onQuizPassed,
}: ChapterQuizCardProps) {
  const { data, isLoading, error, refetch } = useModuleQuiz(userId, moduleId, unlocked)
  const submitQuiz = useSubmitQuiz()

  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({})
  const [lastResult, setLastResult] = useState<QuizSubmitResult | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  if (!unlocked || !userId || !moduleId) return null

  if (isLoading) {
    return (
      <div className="border-t border-zinc-850 pt-5">
        <div className="bg-zinc-900/40 border border-zinc-800 rounded-xl p-5 animate-pulse space-y-3">
          <div className="h-4 bg-zinc-800 rounded w-40" />
          <div className="h-10 bg-zinc-800/80 rounded-lg" />
          <div className="h-10 bg-zinc-800/80 rounded-lg" />
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="border-t border-zinc-850 pt-5">
        <div className="bg-zinc-900/40 border border-red-900/40 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-red-300">
            Could not load this chapter quiz. Please try again.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            className="border-zinc-700 text-zinc-200 hover:bg-zinc-800 cursor-pointer"
          >
            Retry
          </Button>
        </div>
      </div>
    )
  }

  const quiz = data?.quiz
  const summary = data?.summary
  if (!quiz) return null

  const allAnswered = quiz.questions.every((q) => typeof selectedAnswers[q.id] === "number")
  const hasPassed = Boolean(summary?.passed || lastResult?.passed)
  const feedbackByQuestion = new Map(
    (lastResult?.feedback ?? []).map((item) => [item.questionId, item])
  )

  const handleSelect = (questionId: string, optionIdx: number) => {
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionIdx }))
  }

  const handleSubmit = async () => {
    if (!allAnswered || submitQuiz.isPending) return
    setSubmitError(null)
    try {
      const answers = quiz.questions.map((q) => selectedAnswers[q.id])
      const result = await submitQuiz.mutateAsync({ moduleId: quiz.moduleId, answers })
      setLastResult(result)
      if (result.passed) {
        onQuizPassed?.(result)
      }
    } catch (err: any) {
      setSubmitError(err?.message || "Failed to submit quiz answers.")
    }
  }

  const handleRetry = () => {
    setLastResult(null)
    setSelectedAnswers({})
    setSubmitError(null)
  }

  const statusLabel = hasPassed
    ? quiz.xpReward > 0
      ? `Passed (+${quiz.xpReward} XP)`
      : "Passed"
    : summary && summary.attemptCount > 0 && summary.bestScorePct !== null
    ? `Retry: Best ${summary.bestScorePct}%`
    : "Not Started"

  return (
    <div className="border-t border-zinc-850 pt-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-4 h-4 text-[#9ACD32]" aria-hidden="true" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-200">
            {quiz.title}
          </h3>
        </div>
        <span
          className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
            hasPassed
              ? "bg-[#9ACD32]/15 text-[#9ACD32] border-[#9ACD32]/40"
              : summary && summary.attemptCount > 0
              ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
              : "bg-zinc-900 text-zinc-300 border-zinc-700"
          }`}
        >
          {statusLabel}
        </span>
      </div>

      <div className="bg-zinc-900/40 border border-zinc-800 rounded-xl p-5 space-y-5">
        <p className="text-xs text-zinc-400">
          Pass score: <span className="text-zinc-200 font-semibold">{quiz.passScorePct}%</span>
          {" · "}
          Reward: <span className="text-[#9ACD32] font-semibold">+{quiz.xpReward} XP</span>
          {" · "}
          Unlimited retries
        </p>

        {lastResult && (
          <div
            role="status"
            className={`p-3.5 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
              lastResult.passed
                ? "bg-[#9ACD32]/10 border-[#9ACD32]/40 text-zinc-100"
                : "bg-amber-950/30 border-amber-700/40 text-amber-100"
            }`}
          >
            <div className="flex items-center gap-2">
              {lastResult.passed ? (
                <CheckCircle2 className="w-4 h-4 text-[#9ACD32] shrink-0" aria-hidden="true" />
              ) : (
                <XCircle className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
              )}
              <span>
                You scored <strong>{lastResult.scorePct}%</strong> (required {lastResult.passScorePct}%).
                {lastResult.passed
                  ? lastResult.xpAwarded > 0
                    ? ` Earned +${lastResult.xpAwarded} XP.`
                    : " Quiz already passed earlier."
                  : " Review the feedback below and try again."}
              </span>
            </div>
          </div>
        )}

        {submitError && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-red-950/30 border border-red-900/50 text-red-300 text-xs"
          >
            {submitError}
          </div>
        )}

        <div className="space-y-5">
          {quiz.questions.map((question, qIdx) => {
            const feedback = feedbackByQuestion.get(question.id)
            return (
              <fieldset key={question.id} className="space-y-2.5">
                <legend className="text-sm font-medium text-white leading-snug">
                  {qIdx + 1}. {question.prompt}
                </legend>
                <div className="space-y-2">
                  {question.options.map((option, optIdx) => {
                    const checked = selectedAnswers[question.id] === optIdx
                    return (
                      <label
                        key={`${question.id}-${optIdx}`}
                        className={`flex items-center gap-3 min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs transition-colors cursor-pointer focus-within:ring-2 focus-within:ring-[#9ACD32] ${
                          checked
                            ? "bg-[#9ACD32]/10 border-[#9ACD32]/50 text-white"
                            : "bg-zinc-950/60 border-zinc-800 text-zinc-300 hover:border-zinc-700"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`quiz-${quiz.quizId}-${question.id}`}
                          value={optIdx}
                          checked={checked}
                          onChange={() => handleSelect(question.id, optIdx)}
                          className="accent-[#9ACD32] w-4 h-4 shrink-0 cursor-pointer"
                        />
                        <span className="leading-snug">{option}</span>
                      </label>
                    )
                  })}
                </div>
                {feedback && (
                  <p
                    className={`text-xs flex items-start gap-1.5 pt-0.5 ${
                      feedback.correct ? "text-[#9ACD32]" : "text-amber-300"
                    }`}
                  >
                    {feedback.correct ? (
                      <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {feedback.correct ? "Correct." : "Incorrect."}
                      {feedback.explanation ? ` ${feedback.explanation}` : ""}
                    </span>
                  </p>
                )}
              </fieldset>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={!allAnswered || submitQuiz.isPending}
            className={`min-h-[44px] px-6 rounded-xl font-semibold text-xs ${
              !allAnswered || submitQuiz.isPending
                ? "cursor-not-allowed opacity-60"
                : "cursor-pointer"
            }`}
            style={{ backgroundColor: "#9ACD32", color: "#000" }}
          >
            {submitQuiz.isPending ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" aria-hidden="true" />
                Grading quiz...
              </>
            ) : lastResult ? (
              "Submit Again"
            ) : (
              "Submit Quiz"
            )}
          </Button>
          {lastResult && (
            <Button
              type="button"
              variant="outline"
              onClick={handleRetry}
              className="min-h-[44px] px-4 rounded-xl border-zinc-700 text-zinc-200 hover:bg-zinc-800 text-xs cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
              Clear Answers
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
