"use client"

import { useEffect, useState } from "react"
import { ClipboardCheck, Loader2, Plus, Trash2, X } from "lucide-react"
import Swal from "sweetalert2"
import { Button } from "@/components/ui/button"
import type { QuizQuestion } from "@/lib/gamification/types"

const ToastSwal = Swal.mixin({
  customClass: {
    confirmButton: "bg-[#9ACD32] text-black font-bold px-6 py-2 rounded-xl mx-2",
    cancelButton: "bg-zinc-800 text-white font-bold px-6 py-2 rounded-xl mx-2",
  },
  buttonsStyling: false,
})

function createEmptyQuestion(index: number): QuizQuestion {
  const uniqueId =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${index}`
  return {
    id: `q-${uniqueId}`,
    prompt: "",
    options: ["", ""],
    correctIndex: 0,
    explanation: "",
  }
}

interface ModuleQuizModalProps {
  moduleId: string
  moduleTitle: string
  onClose: () => void
  onSaved: (hasQuiz: boolean) => void
}

export function ModuleQuizModal({
  moduleId,
  moduleTitle,
  onClose,
  onSaved,
}: ModuleQuizModalProps) {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [hasExistingQuiz, setHasExistingQuiz] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  const [title, setTitle] = useState(`${moduleTitle} Quiz`)
  const [passScorePct, setPassScorePct] = useState(80)
  const [xpReward, setXpReward] = useState(50)
  const [isPublished, setIsPublished] = useState(true)
  const [questions, setQuestions] = useState<QuizQuestion[]>([createEmptyQuestion(1)])

  const [reloadTick, setReloadTick] = useState(0)

  const handleRetryLoad = () => {
    setLoading(true)
    setLoadError(null)
    setReloadTick((tick) => tick + 1)
  }

  useEffect(() => {
    let cancelled = false

    async function fetchQuiz() {
      try {
        const res = await fetch(`/api/admin/quizzes?moduleId=${encodeURIComponent(moduleId)}`, {
          cache: "no-store",
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) {
          throw new Error(json.error || "Failed to load quiz")
        }
        if (cancelled) return

        if (json.quiz) {
          setHasExistingQuiz(true)
          setTitle(json.quiz.title || `${moduleTitle} Quiz`)
          setPassScorePct(Number(json.quiz.pass_score_pct) || 80)
          setXpReward(Number(json.quiz.xp_reward ?? 50))
          setIsPublished(json.quiz.is_published !== false)
          const loadedQuestions = Array.isArray(json.quiz.questions_json)
            ? (json.quiz.questions_json as QuizQuestion[])
            : []
          setQuestions(
            loadedQuestions.length > 0
              ? loadedQuestions.map((q) => ({
                  ...q,
                  options: Array.isArray(q.options) ? [...q.options] : ["", ""],
                  explanation: q.explanation || "",
                }))
              : [createEmptyQuestion(1)]
          )
        } else {
          setHasExistingQuiz(false)
          setTitle(`${moduleTitle} Quiz`)
          setPassScorePct(80)
          setXpReward(50)
          setIsPublished(true)
          setQuestions([createEmptyQuestion(1)])
        }
      } catch (err: any) {
        if (!cancelled) {
          setLoadError(err?.message || "Failed to load quiz")
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void fetchQuiz()
    return () => {
      cancelled = true
    }
  }, [moduleId, moduleTitle, reloadTick])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onClose])

  const updateQuestion = (index: number, patch: Partial<QuizQuestion>) => {
    setQuestions((prev) =>
      prev.map((q, idx) => (idx === index ? { ...q, ...patch } : q))
    )
  }

  const updateOption = (qIdx: number, optIdx: number, value: string) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIdx) return q
        const nextOptions = [...q.options]
        nextOptions[optIdx] = value
        return { ...q, options: nextOptions }
      })
    )
  }

  const addOption = (qIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIdx || q.options.length >= 4) return q
        return { ...q, options: [...q.options, ""] }
      })
    )
  }

  const removeOption = (qIdx: number, optIdx: number) => {
    setQuestions((prev) =>
      prev.map((q, idx) => {
        if (idx !== qIdx || q.options.length <= 2) return q
        const nextOptions = q.options.filter((_, i) => i !== optIdx)
        const nextCorrect =
          q.correctIndex >= nextOptions.length
            ? nextOptions.length - 1
            : q.correctIndex === optIdx
            ? 0
            : q.correctIndex > optIdx
            ? q.correctIndex - 1
            : q.correctIndex
        return { ...q, options: nextOptions, correctIndex: nextCorrect }
      })
    )
  }

  const addQuestion = () => {
    if (questions.length >= 10) return
    setQuestions((prev) => [...prev, createEmptyQuestion(prev.length + 1)])
  }

  const removeQuestion = (qIdx: number) => {
    if (questions.length <= 1) return
    setQuestions((prev) => prev.filter((_, idx) => idx !== qIdx))
  }

  const handleSave = async () => {
    setValidationError(null)
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setValidationError("Quiz title is required.")
      return
    }
    if (trimmedTitle.length > 150) {
      setValidationError("Quiz title must be 150 characters or fewer.")
      return
    }
    if (!Number.isInteger(passScorePct) || passScorePct < 1 || passScorePct > 100) {
      setValidationError("Pass score must be a whole number between 1 and 100.")
      return
    }
    if (!Number.isInteger(xpReward) || xpReward < 0 || xpReward > 500) {
      setValidationError("XP reward must be a whole number between 0 and 500.")
      return
    }

    for (let i = 0; i < questions.length; i++) {
      const q = questions[i]
      if (!q.prompt.trim()) {
        setValidationError(`Question ${i + 1} prompt is required.`)
        return
      }
      if (q.options.length < 2 || q.options.length > 4) {
        setValidationError(`Question ${i + 1} must have between 2 and 4 options.`)
        return
      }
      if (q.options.some((opt) => !opt.trim())) {
        setValidationError(`Question ${i + 1} has an empty option.`)
        return
      }
      if (q.correctIndex < 0 || q.correctIndex >= q.options.length) {
        setValidationError(`Question ${i + 1} needs a valid correct answer.`)
        return
      }
    }

    setSaving(true)
    try {
      const res = await fetch("/api/admin/quizzes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          module_id: moduleId,
          title: trimmedTitle,
          pass_score_pct: passScorePct,
          xp_reward: xpReward,
          is_published: isPublished,
          questions_json: questions.map((q) => ({
            id: q.id,
            prompt: q.prompt.trim(),
            options: q.options.map((o) => o.trim()),
            correctIndex: q.correctIndex,
            ...(q.explanation?.trim() ? { explanation: q.explanation.trim() } : {}),
          })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setValidationError(json.error || "Failed to save quiz.")
        return
      }
      setHasExistingQuiz(true)
      onSaved(true)
      onClose()
      ToastSwal.fire({
        icon: "success",
        title: "Chapter quiz saved",
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 2000,
      })
    } catch (err: any) {
      setValidationError(err?.message || "Failed to save quiz.")
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    const confirm = await ToastSwal.fire({
      icon: "warning",
      title: "Delete Chapter Quiz?",
      text: "This removes the quiz and its student attempt history for this module.",
      showCancelButton: true,
      confirmButtonText: "Delete quiz",
      cancelButtonText: "Cancel",
    })
    if (!confirm.isConfirmed) return

    setDeleting(true)
    setValidationError(null)
    try {
      const res = await fetch(`/api/admin/quizzes?moduleId=${encodeURIComponent(moduleId)}`, {
        method: "DELETE",
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setValidationError(json.error || "Failed to delete quiz.")
        return
      }
      onSaved(false)
      onClose()
      ToastSwal.fire({
        icon: "success",
        title: "Quiz deleted",
        toast: true,
        position: "top-end",
        showConfirmButton: false,
        timer: 2000,
      })
    } catch (err: any) {
      setValidationError(err?.message || "Failed to delete quiz.")
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="module-quiz-modal-title"
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="bg-zinc-900 border border-zinc-800 rounded-3xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-6 border-b border-zinc-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 id="module-quiz-modal-title" className="text-lg font-bold text-white flex items-center gap-2">
              <ClipboardCheck className="w-5 h-5 text-[#9ACD32] shrink-0" aria-hidden="true" />
              <span>Chapter Quiz Editor</span>
            </h3>
            <p className="text-xs text-zinc-400 mt-1 truncate">Module: {moduleTitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quiz modal"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#9ACD32]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5 flex-grow">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#9ACD32]" aria-hidden="true" />
              <span>Loading chapter quiz...</span>
            </div>
          ) : loadError ? (
            <div className="p-4 rounded-xl bg-red-950/30 border border-red-900/50 text-xs text-red-300 flex items-center justify-between gap-3">
              <span>{loadError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleRetryLoad}
                className="border-zinc-700 text-zinc-200 cursor-pointer"
              >
                Retry
              </Button>
            </div>
          ) : (
            <>
              {validationError && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-950/30 border border-red-900/50 text-xs text-red-300"
                >
                  {validationError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="quiz-title-input" className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                    Quiz Title
                  </label>
                  <input
                    id="quiz-title-input"
                    type="text"
                    maxLength={150}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Lighting & Materials Check"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#9ACD32]"
                  />
                </div>

                <div>
                  <label htmlFor="quiz-pass-score" className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                    Pass Score (%)
                  </label>
                  <input
                    id="quiz-pass-score"
                    type="number"
                    min={1}
                    max={100}
                    value={passScorePct}
                    onChange={(e) => setPassScorePct(parseInt(e.target.value, 10) || 0)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-[#9ACD32]"
                  />
                </div>

                <div>
                  <label htmlFor="quiz-xp-reward" className="block text-xs font-bold text-zinc-400 uppercase mb-1">
                    XP Reward
                  </label>
                  <input
                    id="quiz-xp-reward"
                    type="number"
                    min={0}
                    max={500}
                    value={xpReward}
                    onChange={(e) => setXpReward(parseInt(e.target.value, 10) || 0)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-[#9ACD32]"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(e) => setIsPublished(e.target.checked)}
                  className="w-4 h-4 accent-[#9ACD32] rounded cursor-pointer"
                />
                <span>Published (gates next chapter when enabled)</span>
              </label>

              <div className="space-y-4 border-t border-zinc-800 pt-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-bold uppercase text-zinc-300">
                    Questions ({questions.length} / 10)
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={addQuestion}
                    disabled={questions.length >= 10}
                    className="border-zinc-700 text-zinc-200 hover:bg-zinc-800 text-xs cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" aria-hidden="true" />
                    Add Question
                  </Button>
                </div>

                {questions.map((question, qIdx) => (
                  <div
                    key={question.id}
                    className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#9ACD32]">Question {qIdx + 1}</span>
                      {questions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeQuestion(qIdx)}
                          aria-label={`Remove question ${qIdx + 1}`}
                          className="text-xs text-red-400 hover:text-red-300 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          Remove
                        </button>
                      )}
                    </div>

                    <div>
                      <label htmlFor={`q-prompt-${question.id}`} className="sr-only">
                        Question {qIdx + 1} prompt
                      </label>
                      <input
                        id={`q-prompt-${question.id}`}
                        type="text"
                        value={question.prompt}
                        onChange={(e) => updateQuestion(qIdx, { prompt: e.target.value })}
                        placeholder="Enter question prompt..."
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-[#9ACD32]"
                      />
                    </div>

                    <div className="space-y-2">
                      <p className="text-[11px] text-zinc-400">Select the correct answer:</p>
                      {question.options.map((opt, optIdx) => (
                        <div key={`${question.id}-opt-${optIdx}`} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-${question.id}`}
                            checked={question.correctIndex === optIdx}
                            onChange={() => updateQuestion(qIdx, { correctIndex: optIdx })}
                            aria-label={`Mark option ${optIdx + 1} as correct for question ${qIdx + 1}`}
                            className="accent-[#9ACD32] w-4 h-4 shrink-0 cursor-pointer"
                          />
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) => updateOption(qIdx, optIdx, e.target.value)}
                            placeholder={`Option ${optIdx + 1}`}
                            className="flex-grow bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-[#9ACD32]"
                          />
                          {question.options.length > 2 && (
                            <button
                              type="button"
                              onClick={() => removeOption(qIdx, optIdx)}
                              aria-label={`Remove option ${optIdx + 1}`}
                              className="p-1.5 text-zinc-500 hover:text-red-400 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}
                      {question.options.length < 4 && (
                        <button
                          type="button"
                          onClick={() => addOption(qIdx)}
                          className="text-[11px] text-[#9ACD32] hover:underline cursor-pointer"
                        >
                          + Add option
                        </button>
                      )}
                    </div>

                    <div>
                      <label htmlFor={`q-exp-${question.id}`} className="block text-[11px] text-zinc-400 mb-1">
                        Explanation (optional, shown after submit)
                      </label>
                      <input
                        id={`q-exp-${question.id}`}
                        type="text"
                        value={question.explanation || ""}
                        onChange={(e) => updateQuestion(qIdx, { explanation: e.target.value })}
                        placeholder="One-line explanation..."
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-[#9ACD32]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="p-5 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            {hasExistingQuiz && !loading && (
              <Button
                type="button"
                variant="outline"
                onClick={handleDelete}
                disabled={deleting || saving}
                className="border-red-900/50 text-red-400 hover:bg-red-950/30 text-xs rounded-xl cursor-pointer disabled:cursor-not-allowed"
              >
                {deleting ? "Deleting..." : "Delete Quiz"}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              className="text-zinc-400 hover:text-white cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={loading || Boolean(loadError) || saving || deleting}
              className="px-6 rounded-xl font-bold text-xs cursor-pointer disabled:cursor-not-allowed"
              style={{ backgroundColor: "#9ACD32", color: "#000" }}
            >
              {saving ? "Saving..." : "Save Quiz"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
