import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

let mockPathname = "/"

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}))

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
    onClick,
  }: {
    href: string
    children: React.ReactNode
    className?: string
    onClick?: () => void
  }) => React.createElement("a", { href, className, onClick }, children),
}))

vi.mock("@/components/chatbot/ChatBot", () => ({
  ChatBot: ({ part = "full", size, className }: { part?: string; size: number; className?: string }) =>
    React.createElement("span", { "data-chatbot-part": part, "data-size": size, className }),
}))

import { ChatHeader, formatCourseContextLabel } from "@/components/chatbot/ChatHeader"
import { ChatInput } from "@/components/chatbot/ChatInput"
import { ChatLoading } from "@/components/chatbot/ChatLoading"
import { ChatMessage, isSafeChatSourceUrl, isSafeCourseSourceUrl } from "@/components/chatbot/ChatMessage"
import { ChatSuggestions, COURSE_PAGE_SUGGESTIONS, GENERAL_SUGGESTIONS } from "@/components/chatbot/ChatSuggestions"
import { ChatWidget } from "@/components/chatbot/ChatWidget"
import { detectFollowUpLanguage, getContextualFollowUps, MAX_FOLLOW_UPS } from "@/components/chatbot/follow-ups"

beforeEach(() => {
  mockPathname = "/"
})

describe("ChatHeader", () => {
  it("renders branding, subtitle, course context, and conditional clear button", () => {
    expect(formatCourseContextLabel("d5-masterclass")).toBe("D5 Masterclass")
    expect(formatCourseContextLabel("adobe-indesign-pro")).toBe("Adobe Indesign Pro")

    const idleHtml = renderToStaticMarkup(
      React.createElement(ChatHeader, {
        canReset: false,
        onReset: () => {},
        onClose: () => {},
      })
    )
    expect(idleHtml).toContain('id="chat-title"')
    expect(idleHtml).toContain("ArchTipsBox Course Assistant")
    expect(idleHtml).toContain('id="chat-subtitle"')
    expect(idleHtml).toContain("EN / ខ្មែរ")
    expect(idleHtml).toContain('aria-label="Close chat"')
    expect(idleHtml).not.toContain('aria-label="Clear conversation"')

    const courseHtml = renderToStaticMarkup(
      React.createElement(ChatHeader, {
        canReset: true,
        courseSlug: "d5-masterclass",
        onReset: () => {},
        onClose: () => {},
      })
    )
    expect(courseHtml).toContain("Viewing: D5 Masterclass")
    expect(courseHtml).toContain('aria-label="Clear conversation"')
  })
})

describe("ChatMessage", () => {
  it("escapes HTML payloads and allows only safe internal /courses/ links", () => {
    expect(isSafeCourseSourceUrl("/courses/d5-masterclass")).toBe(true)
    expect(isSafeCourseSourceUrl("/courses/../admin")).toBe(false)
    expect(isSafeCourseSourceUrl("javascript:alert(1)")).toBe(false)
    expect(isSafeCourseSourceUrl("https://evil.example/courses/d5")).toBe(false)
    expect(isSafeChatSourceUrl("/about")).toBe(true)
    expect(isSafeChatSourceUrl("/pricing")).toBe(true)
    expect(isSafeChatSourceUrl("/projects/modern-villa")).toBe(true)
    expect(isSafeChatSourceUrl("/#contact")).toBe(true)
    expect(isSafeChatSourceUrl("/admin")).toBe(false)
    expect(isSafeChatSourceUrl("/api/chat")).toBe(false)
    expect(isSafeChatSourceUrl("/courses/../admin")).toBe(false)
    expect(isSafeChatSourceUrl("javascript:alert(1)")).toBe(false)
    expect(isSafeChatSourceUrl("https://evil.example/about")).toBe(false)

    const userHtml = renderToStaticMarkup(
      React.createElement(ChatMessage, {
        role: "user",
        content: "How much is D5?",
      })
    )
    expect(userHtml).toContain("You: ")
    expect(userHtml).toContain("How much is D5?")

    const assistantHtml = renderToStaticMarkup(
      React.createElement(ChatMessage, {
        role: "assistant",
        content: '<img src=x onerror=alert(1)> D5 is $49.99 USD.',
        sources: [
          { id: "1", title: "D5 Masterclass", url: "/courses/d5-masterclass" },
          { id: "5", title: "About ArchTipsBox", url: "/about" },
          { id: "6", title: "Admin", url: "/admin" },
          { id: "2", title: "Bad Scheme", url: "javascript:alert(1)" },
          { id: "3", title: "Traversal", url: "/courses/../admin" },
          { id: "4", title: "External", url: "https://evil.example/course" },
        ],
      })
    )
    expect(assistantHtml).toContain("Assistant: ")
    expect(assistantHtml).toContain("&lt;img src=x onerror=alert(1)&gt;")
    expect(assistantHtml).not.toContain("<img ")
    expect(assistantHtml).toContain('href="/courses/d5-masterclass"')
    expect(assistantHtml).toContain('href="/about"')
    expect(assistantHtml).not.toContain('href="/admin"')
    expect(assistantHtml).not.toContain("javascript:alert(1)")
    expect(assistantHtml).not.toContain("/courses/../admin")
    expect(assistantHtml).not.toContain("https://evil.example")
  })
})

describe("ChatInput", () => {
  it("renders maxLength, character counter states, and proper submit disabled state", () => {
    const emptyRef = { current: null }
    const emptyHtml = renderToStaticMarkup(
      React.createElement(ChatInput, {
        value: "",
        busy: false,
        inputRef: emptyRef,
        onChange: () => {},
        onSend: () => {},
      })
    )
    expect(emptyHtml).toContain('maxLength="1000"')
    expect(emptyHtml).toContain('aria-describedby="chat-char-count"')
    expect(emptyHtml).toContain("0 / 1,000")
    expect(emptyHtml).toContain("disabled")

    const nearLimitHtml = renderToStaticMarkup(
      React.createElement(ChatInput, {
        value: "a".repeat(950),
        busy: false,
        inputRef: emptyRef,
        onChange: () => {},
        onSend: () => {},
      })
    )
    expect(nearLimitHtml).toContain("950 / 1,000")
    expect(nearLimitHtml).toContain("text-amber-400")
    expect(nearLimitHtml).not.toContain('disabled=""')

    const busyHtml = renderToStaticMarkup(
      React.createElement(ChatInput, {
        value: "How much is D5?",
        busy: true,
        inputRef: emptyRef,
        onChange: () => {},
        onSend: () => {},
      })
    )
    expect(busyHtml).toContain('disabled=""')
  })
})

describe("ChatSuggestions", () => {
  it("renders ArchTipsBox bilingual prompts for general and course pages and supports disabled", () => {
    const generalHtml = renderToStaticMarkup(
      React.createElement(ChatSuggestions, {
        onCoursePage: false,
        onPick: () => {},
      })
    )
    for (const prompt of GENERAL_SUGGESTIONS) {
      expect(generalHtml).toContain(prompt.replaceAll("&", "&amp;"))
    }

    const courseHtml = renderToStaticMarkup(
      React.createElement(ChatSuggestions, {
        onCoursePage: true,
        disabled: true,
        onPick: () => {},
      })
    )
    for (const prompt of COURSE_PAGE_SUGGESTIONS) {
      expect(courseHtml).toContain(prompt)
    }
    expect(courseHtml).toContain('disabled=""')
  })
})

describe("ChatLoading", () => {
  it("announces loading state politely to screen readers", () => {
    const html = renderToStaticMarkup(React.createElement(ChatLoading))
    expect(html).toContain('role="status"')
    expect(html).toContain('aria-live="polite"')
    expect(html).toContain('aria-atomic="true"')
    expect(html).toContain("The assistant is writing an answer")
  })
})

describe("ChatWidget", () => {
  it("hides on admin, checkout, and classroom routes and renders accessible launcher/dialog on public pages", () => {
    for (const hiddenPath of ["/admin", "/checkout", "/courses/d5-masterclass/modules"]) {
      mockPathname = hiddenPath
      expect(renderToStaticMarkup(React.createElement(ChatWidget))).toBe("")
    }

    mockPathname = "/"
    const launcherHtml = renderToStaticMarkup(React.createElement(ChatWidget))
    expect(launcherHtml).toContain('aria-expanded="false"')
    expect(launcherHtml).toContain('aria-controls="course-chatbot-dialog"')
    expect(launcherHtml).toContain("bottom-4 right-4")

    mockPathname = "/courses/d5-masterclass"
    const openHtml = renderToStaticMarkup(React.createElement(ChatWidget, { defaultOpen: true }))
    expect(openHtml).toContain('id="course-chatbot-dialog"')
    expect(openHtml).toContain('role="dialog"')
    expect(openHtml).toContain('aria-labelledby="chat-title"')
    expect(openHtml).toContain('aria-describedby="chat-subtitle"')
    expect(openHtml).toContain("ArchTipsBox Course Assistant")
    expect(openHtml).toContain("English or Khmer")
    expect(openHtml).toContain("Viewing: D5 Masterclass")
    expect(openHtml).toContain("0 / 1,000")
  })
})

describe("static UI safety and scroll-to-top coordination audit", () => {
  it("keeps client chatbot components free of unsafe HTML, server imports, keys, and any types", () => {
    const root = process.cwd()
    const dir = path.join(root, "components/chatbot")
    const files = readdirSync(dir)
      .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
      .map((f) => path.join(dir, f))

    const forbidden = [
      /dangerouslySetInnerHTML/,
      /lib\/ai\//,
      /lib\/chatbot\/course-service/,
      /DEEPSEEK_API_KEY/,
      /:\s*any\b|\bas\s+any\b|<any>/,
    ]

    for (const filePath of files) {
      const source = readFileSync(filePath, "utf8")
      const rel = path.relative(root, filePath)
      for (const pattern of forbidden) {
        expect(source, `${rel} matched forbidden pattern ${pattern}`).not.toMatch(pattern)
      }
    }

    const scrollBtn = readFileSync(path.join(root, "components/scroll-to-top-button.tsx"), "utf8")
    expect(scrollBtn).toContain("isChatHidden(pathname)")
    expect(scrollBtn).toContain("bottom-28")
    expect(scrollBtn).toContain("bottom-6")
  })
})

describe("contextual follow-up chips", () => {
  it("generates bounded bilingual follow-ups, skips lastUserMessage, and renders pills safely", () => {
    expect(detectFollowUpLanguage("How much is D5?")).toBe("en")
    expect(detectFollowUpLanguage("តើ D5 តម្លៃប៉ុន្មាន?")).toBe("km")

    const enChips = getContextualFollowUps({
      intent: "COURSE_PRICE",
      answer: "D5 Masterclass costs $49.99 USD.",
      sources: [{ id: "1", title: "D5 Masterclass", url: "/courses/d5-masterclass" }],
      lastUserMessage: "How long is D5 Masterclass?",
    })
    expect(enChips.length).toBeGreaterThan(0)
    expect(enChips.length).toBeLessThanOrEqual(MAX_FOLLOW_UPS)
    expect(enChips.every((c) => !/[\u1780-\u17FF]/.test(c))).toBe(true)
    expect(enChips).toContain("What will I build in D5 Masterclass?")
    expect(enChips).toContain("What payment methods do you accept?")
    expect(enChips).not.toContain("How long is D5 Masterclass?")

    const kmChips = getContextualFollowUps({
      intent: "WEBSITE_INFO",
      answer: "Archtipsbox ជាស្ទូឌីយោរចនាស្ថាបត្យកម្ម។",
      sources: [{ id: "site-about", title: "About ArchTipsBox", url: "/about" }],
      lastUserMessage: "តើ Archtipsbox ជាអ្វី?",
    })
    expect(kmChips.length).toBeGreaterThan(0)
    expect(kmChips.every((c) => /[\u1780-\u17FF]/.test(c))).toBe(true)

    const msgHtml = renderToStaticMarkup(
      React.createElement(ChatMessage, {
        role: "assistant",
        content: "D5 Masterclass costs $49.99 USD.",
        followUps: enChips,
        onPickFollowUp: () => {},
      })
    )
    expect(msgHtml).toContain('aria-label="Suggested follow-up questions"')
    expect(msgHtml).toContain(enChips[0] ?? "")
  })

  it("uses catalog-level discovery chips on multi-source not-found replies and supports pageCourse fallback", () => {
    const catalogSources = [
      { id: "1", title: "Architectural Graphic Masterclass : Photoshop + Illustrator", url: "/courses/autocadt" },
      { id: "2", title: "D5 Masterclass", url: "/courses/d5-masterclass" },
      { id: "3", title: "InDesign Masterclass", url: "/courses/indesign-masterclass" },
    ]

    const enNotFoundChips = getContextualFollowUps({
      intent: "COURSE_DETAILS",
      answer: 'I could not find "React" as a published course on Archtipsbox.',
      sources: catalogSources,
      lastUserMessage: "Tell me about React",
    })
    expect(enNotFoundChips).toEqual([
      "Which course is best for beginners?",
      "What learning path order should I follow?",
      "What subscription plans do you offer?",
    ])
    expect(enNotFoundChips.join(" ")).not.toContain("Architectural Graphic Masterclass")

    const enPriceNotFoundChips = getContextualFollowUps({
      intent: "COURSE_PRICE",
      answer: 'I could not find "Revit bootcamp" as a published course on Archtipsbox.',
      sources: catalogSources,
      lastUserMessage: "How much is Revit bootcamp?",
    })
    expect(enPriceNotFoundChips.join(" ")).not.toContain("Architectural Graphic Masterclass")
    expect(enPriceNotFoundChips).toContain("What learning path order should I follow?")

    const kmNotFoundChips = getContextualFollowUps({
      intent: "COURSE_DETAILS",
      answer: 'ខ្ញុំរកមិនឃើញវគ្គសិក្សា "Blender" ដែលបានផ្សាយផ្ទាល់នៅលើ Archtipsbox ទេ។',
      sources: catalogSources,
      lastUserMessage: "តើមានវគ្គ Blender ទេ?",
    })
    expect(kmNotFoundChips.every((c) => /[\u1780-\u17FF]/.test(c))).toBe(true)
    expect(kmNotFoundChips.join(" ")).not.toContain("Architectural Graphic Masterclass")

    const enPageCourseChips = getContextualFollowUps({
      intent: "COURSE_PRICE",
      answer: "Checking price.",
      sources: [],
      lastUserMessage: "How much is this?",
      pageCourse: "d5-masterclass",
    })
    expect(enPageCourseChips).toContain("What will I build in this course?")

    const kmPageCourseChips = getContextualFollowUps({
      intent: "COURSE_PRICE",
      answer: "តម្លៃ។",
      sources: [],
      lastUserMessage: "តើវគ្គនេះតម្លៃប៉ុន្មាន?",
      pageCourse: "d5-masterclass",
    })
    expect(kmPageCourseChips).toContain("តើវគ្គ វគ្គនេះ រៀនអ្វីខ្លះ?")
  })
})
