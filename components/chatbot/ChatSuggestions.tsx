export const GENERAL_SUGGESTIONS = [
  "What courses are available?",
  "How much is D5 Masterclass?",
  "Which course is best for beginners?",
  "Compare D5 and Enscape Masterclass",
  "តើមានវគ្គសិក្សាអ្វីខ្លះ?",
] as const

export const COURSE_PAGE_SUGGESTIONS = [
  "What will I learn in this course?",
  "How much does this course cost?",
  "How long does this course take?",
  "What are the prerequisites for this course?",
  "តើវគ្គនេះមានតម្លៃប៉ុន្មាន និងរៀនអ្វីខ្លះ?",
] as const

interface ChatSuggestionsProps {
  onCoursePage: boolean
  disabled?: boolean
  onPick: (question: string) => void
}

export function ChatSuggestions({ onCoursePage, disabled = false, onPick }: ChatSuggestionsProps) {
  const items = onCoursePage ? COURSE_PAGE_SUGGESTIONS : GENERAL_SUGGESTIONS
  return (
    <div className="flex flex-col items-start gap-2" aria-label="Suggested questions" role="group">
      {items.map((question) => (
        <button
          key={question}
          type="button"
          disabled={disabled}
          onClick={() => onPick(question)}
          className="min-h-11 max-w-full cursor-pointer break-words rounded-2xl border border-zinc-700 px-3.5 py-2 text-left text-sm text-zinc-200 transition-colors hover:border-[#9ACD32] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9ACD32] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {question}
        </button>
      ))}
    </div>
  )
}
