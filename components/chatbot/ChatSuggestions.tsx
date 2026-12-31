const GENERAL = [
  "What courses are available?",
  "How much are the courses?",
  "Which courses are suitable for beginners?",
  "Can you compare the courses?",
]
const ON_COURSE_PAGE = [
  "What will I learn in this course?",
  "How much does this course cost?",
  "How long does this course take?",
  "What do I need before this course?",
]

interface ChatSuggestionsProps {
  onCoursePage: boolean
  onPick: (question: string) => void
}

export function ChatSuggestions({ onCoursePage, onPick }: ChatSuggestionsProps) {
  return (
    <div className="flex flex-col items-start gap-2" aria-label="Suggested questions" role="group">
      {(onCoursePage ? ON_COURSE_PAGE : GENERAL).map((question) => (
        <button
          key={question}
          type="button"
          onClick={() => onPick(question)}
          className="min-h-11 cursor-pointer rounded-2xl border border-zinc-700 px-3.5 py-2 text-left text-sm text-zinc-200 transition-colors hover:border-[#9ACD32] hover:text-white focus-visible:outline-2 focus-visible:outline-[#9ACD32]"
        >
          {question}
        </button>
      ))}
    </div>
  )
}
