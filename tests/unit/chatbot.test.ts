import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { getPageCourse, isChatHidden } from "@/components/chatbot/chat-visibility"
import { matchCourses, selectCourses } from "@/lib/chatbot/course-service"
import { cleanAnswer, usesOnlyKnownValues } from "@/lib/chatbot/response-service"
import type { PublicCourse } from "@/lib/chatbot/types"
import { chatRequestSchema, questionAnalysisSchema } from "@/lib/validations/chat-schema"

const row = (id: string, title: string, software: string, extra = {}) => ({
  course_id: id, title, slug: title.toLowerCase().replace(/ /g, "-"), description: `About ${title}`, price: "49.99",
  difficulty: "beginner", duration: "6 weeks", category: "Rendering", software_used: software, instructor: "Bun Sambath",
  lessons: 10, features: ["Lighting"], prerequisite_course_id: null, is_published: true, ...extra,
})
const defaultRows = () => [
  row("1", "D5 Masterclass", "D5 Render"),
  row("2", "InDesign Masterclass", "Adobe InDesign"),
  row("3", "Photoshop Masterclass", "Adobe Photoshop", { prerequisite_course_id: "hidden" }),
]
let rows: any[] = defaultRows()
let dbError: any = null
let rowFilter: [string, unknown] | null = null

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => {
      const query: any = {
        select: () => query,
        eq: (column: string, value: unknown) => ((rowFilter = [column, value]), query),
        order: () => query,
        limit: async () => ({
          data: dbError ? null : rows.filter((r) => !rowFilter || r[rowFilter[0]] === rowFilter[1]),
          error: dbError,
        }),
      }
      return query
    },
    rpc: async () => ({
      data: [{ module_title: "Basics", module_description: "", lessons: [{ title: "First light", video_url: "SECRET-VIDEO" }] }],
      error: null,
    }),
  }),
}))

const aiReply = (content: string, finish_reason = "stop") =>
  new Response(JSON.stringify({ choices: [{ finish_reason, message: { content } }] }))
const analysis = (intent: string, courseNames: string[] = [], requiresMultipleCourses = false) =>
  aiReply(JSON.stringify({ intent, courseNames, requiresMultipleCourses }))

const ai = vi.fn()
let ip = 0
async function chat(body: unknown, address = `10.0.0.${++ip}`) {
  const { POST } = await import("@/app/api/chat/route")
  const res = await POST(
    new Request("http://localhost/api/chat", {
      method: "POST",
      headers: { "x-forwarded-for": address },
      body: typeof body === "string" ? body : JSON.stringify(body),
    })
  )
  return { status: res.status, json: await res.json() }
}
const sent = (call: number) => JSON.parse(ai.mock.calls[call][1].body)

beforeEach(() => {
  rows = defaultRows()
  dbError = null
  rowFilter = null
  ai.mockReset()
  vi.stubGlobal("fetch", ai)
  vi.stubEnv("DEEPSEEK_API_KEY", "test-key")
  vi.spyOn(console, "error").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe("chat request checks", () => {
  it("accepts a question and rejects empty, long or forged input", () => {
    expect(chatRequestSchema.safeParse({ message: " Hi " }).data?.message).toBe("Hi")
    const bad = [
      {}, { message: "   " }, { message: "a".repeat(1001) },
      { message: "a", history: [{ role: "system", content: "x" }] },
      { message: "a", history: Array(7).fill({ role: "user", content: "x" }) },
      { message: "a", pageCourse: "../admin" },
    ]
    for (const body of bad) expect(chatRequestSchema.safeParse(body).success).toBe(false)
  })

  it("turns an intent it does not know into UNKNOWN", () => {
    expect(questionAnalysisSchema.parse({ intent: "DROP TABLE" }).intent).toBe("UNKNOWN")
  })

  it("answers 400 to bad JSON and 429 after ten questions in a minute", async () => {
    expect((await chat("{")).status).toBe(400)
    for (let i = 0; i < 10; i++) expect((await chat({ message: "" }, "9.9.9.9")).status).toBe(400)
    const blocked = await chat({ message: "Hi" }, "9.9.9.9")
    expect(blocked.status).toBe(429)
    expect(blocked.json.error.code).toBe("RATE_LIMITED")
    expect(ai).not.toHaveBeenCalled()
  })
})

describe("course matching", () => {
  const course = (id: string, title: string, software: string): PublicCourse => ({
    id, title, software, slug: title.toLowerCase().replace(/ /g, "-"), description: null, price: 1, level: null,
    duration: null, category: null, instructor: null, lessonCount: null, features: [], prerequisiteId: null,
  })
  const list = [
    course("1", "D5 Masterclass", "D5 Render"),
    course("2", "D5 Animation", "D5 Render"),
    course("3", "InDesign Masterclass", "Adobe InDesign"),
  ]

  it("finds a course by title, slug, short name or spacing", () => {
    for (const name of ["InDesign Masterclass", "indesign-masterclass", "indesign course", "Adobe InDesign", "In Design"]) {
      expect(matchCourses(name, list).map((c) => c.id), name).toEqual(["3"])
    }
  })

  it("separates found, unclear and unknown names", () => {
    const result = selectCourses(["D5", "InDesign", "React", "D5 Masterclass"], list)
    expect(result.found.map((c) => c.id)).toEqual(["3", "1"])
    expect(result.ambiguous[0].options).toHaveLength(2)
    expect(result.notFound).toEqual(["React"])
  })
})

describe("answer checks", () => {
  const context = '{"price":"$49.99","duration":"6 weeks"}'
  it("accepts database values and rejects others", () => {
    const ok = (answer: string, question = "") => usesOnlyKnownValues(answer, context, question)
    expect(ok("It costs $49.99 and takes 6 weeks.")).toBe(true)
    expect(ok("តម្លៃ ៤៩.៩៩ ដុល្លារ រយៈពេល ៦ សប្តាហ៍")).toBe(true)
    expect(ok("6 weeks fits in your 2 months.", "I have 2 months")).toBe(true)
    for (const wrong of ["It costs $39.99.", "It costs 40 dollars.", "It costs 200,000 riel.", "It takes 8 weeks.", "តម្លៃ ៣០ ដុល្លារ"]) {
      expect(ok(wrong), wrong).toBe(false)
    }
  })

  it("removes Markdown", () => {
    expect(cleanAnswer("## Hi\n* **D5** [link](http://x.y)")).toBe("Hi\n- D5 link")
  })
})

describe("POST /api/chat", () => {
  it("answers from the database, links the course and keeps private fields out", async () => {
    ai.mockResolvedValueOnce(analysis("COURSE_CONTENT", ["D5"])).mockResolvedValueOnce(aiReply("You learn lighting."))
    const { status, json } = await chat({ message: "What will I learn in D5?" })
    expect(status).toBe(200)
    expect(json.data).toEqual({
      answer: "You learn lighting.",
      intent: "COURSE_CONTENT",
      sources: [{ id: "1", title: "D5 Masterclass", url: "/courses/d5-masterclass" }],
    })
    expect(rowFilter).toEqual(["is_published", true])
    const prompt = sent(1).messages[0].content
    expect(prompt).toContain("First light")
    expect(JSON.stringify(ai.mock.calls)).not.toContain("SECRET-VIDEO")
  })

  it("uses the new price after an admin edit and never an old one from the history", async () => {
    rows[0].price = 60
    ai.mockResolvedValueOnce(analysis("COURSE_PRICE", ["D5 Masterclass"])).mockResolvedValueOnce(aiReply("It costs $49.99."))
    const { json } = await chat({
      message: "How much is it now?",
      history: [{ role: "user", content: "D5 price?" }, { role: "assistant", content: "It costs $49.99." }],
    })
    expect(json.data.answer).toContain("$60")
    expect(json.data.answer).not.toContain("49.99")
  })

  it("does not find a course after it is unpublished", async () => {
    rows[0].is_published = false
    ai.mockResolvedValueOnce(analysis("COURSE_PRICE", ["D5"]))
    const { json } = await chat({ message: "How much is D5?" })
    expect(json.data.answer).toContain('could not find "D5"')
    expect(json.data.answer).not.toContain("D5 Masterclass")
    expect(ai).toHaveBeenCalledTimes(1)
  })

  it("asks which course when it is not clear, and refuses other topics", async () => {
    ai.mockResolvedValueOnce(analysis("COURSE_PRICE"))
    expect((await chat({ message: "How much is it?" })).json.data.answer).toContain("Which course do you mean?")
    ai.mockResolvedValueOnce(analysis("UNKNOWN"))
    const weather = await chat({ message: "What is the weather today?" })
    expect(weather.status).toBe(200)
    expect(weather.json.data.answer).toContain("only help with questions about Archtipsbox")
    ai.mockResolvedValueOnce(analysis("UNKNOWN"))
    expect((await chat({ message: "អាកាសធាតុថ្ងៃនេះ?" })).json.data.answer).toMatch(/[\u1780-\u17FF]/)
  })

  it("compares courses, and does not name an unpublished prerequisite", async () => {
    ai.mockResolvedValueOnce(analysis("COURSE_COMPARE", ["D5", "Photoshop"], true)).mockResolvedValueOnce(aiReply("Both cost $49.99."))
    const { json } = await chat({ message: "Compare D5 and Photoshop" })
    expect(json.data.sources).toHaveLength(2)
    expect(sent(1).messages[0].content).toContain("it is not published now")
  })

  it("tells the classifier which course page the student is on", async () => {
    ai.mockResolvedValueOnce(analysis("COURSE_PRICE", ["D5 Masterclass"])).mockResolvedValueOnce(aiReply("$49.99"))
    await chat({ message: "How much is this course?", pageCourse: "d5-masterclass" })
    expect(sent(0).messages[0].content).toContain('on the page of "D5 Masterclass"')
    expect(sent(0).response_format).toEqual({ type: "json_object" })
  })

  it("answers 502 when the AI fails or has no key, and 500 when the database fails", async () => {
    ai.mockImplementation(async () => new Response("secret detail", { status: 401 }))
    const failed = await chat({ message: "Hi" })
    expect(failed.status).toBe(502)
    expect(JSON.stringify(failed.json)).not.toMatch(/secret|401|key/i)
    expect(ai).toHaveBeenCalledTimes(1)

    vi.stubEnv("DEEPSEEK_API_KEY", "")
    expect((await chat({ message: "Hi" })).status).toBe(502)

    dbError = { message: "internal db detail" }
    const down = await chat({ message: "Hi" })
    expect(down.status).toBe(500)
    expect(JSON.stringify(down.json)).not.toContain("internal db detail")
  })

  it("retries once after a server error", async () => {
    ai.mockResolvedValueOnce(new Response("", { status: 503 })).mockResolvedValueOnce(analysis("UNKNOWN"))
    expect((await chat({ message: "Hi" })).status).toBe(200)
  })
})

describe("chat button", () => {
  it("hides on admin, checkout and classroom pages and knows the course page", () => {
    for (const path of ["/admin", "/admin/courses/new", "/checkout", "/dashboard", "/courses/d5/modules"]) expect(isChatHidden(path)).toBe(true)
    for (const path of ["/", "/courses", "/courses/d5", "/pricing"]) expect(isChatHidden(path)).toBe(false)
    expect(getPageCourse("/courses/d5-masterclass")).toBe("d5-masterclass")
    expect(getPageCourse("/courses")).toBeUndefined()
  })
})
