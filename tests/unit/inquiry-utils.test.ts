import { describe, it, expect } from "vitest"
import {
  formatInquiryEmailSubject,
  formatInquiryEmailBody,
  buildInquiryMailto,
  buildGmailWebUrl
} from "@/lib/inquiry-utils"

describe("Inquiry Email Utilities", () => {
  it("formats inquiry email subject with client name and company", () => {
    const subject = formatInquiryEmailSubject({
      name: "Alice Smith",
      company: "ArchStudio Design"
    })
    expect(subject).toBe("Re: Inquiry from Alice Smith (ArchStudio Design) - Archtipsbox")
  })

  it("formats inquiry email subject without company", () => {
    const subject = formatInquiryEmailSubject({
      name: "Bob Builder"
    })
    expect(subject).toBe("Re: Inquiry from Bob Builder - Archtipsbox")
  })

  it("formats inquiry email subject with fallback when name is missing", () => {
    const subject = formatInquiryEmailSubject({
      name: ""
    })
    expect(subject).toBe("Re: Inquiry from Client - Archtipsbox")
  })

  it("formats inquiry body with greeting, quoted message, and team signature", () => {
    const body = formatInquiryEmailBody({
      name: "Alice",
      message: "Can we book a consultation for 3D renderings?"
    })

    expect(body).toContain("Hi Alice,")
    expect(body).toContain('Regarding your inquiry:\n"Can we book a consultation for 3D renderings?"')
    expect(body).toContain("Archtipsbox Team")
    expect(body).toContain("archtipsbox@gmail.com")
  })

  it("builds a valid mailto link with encoded parameters", () => {
    const url = buildInquiryMailto({
      name: "Alice Smith",
      email: "alice@example.com",
      company: "Studio X",
      message: "Hello & welcome! What is the price?"
    })

    expect(url.startsWith("mailto:alice%40example.com?")).toBe(true)
    expect(url).toContain("subject=")
    expect(url).toContain("body=")

    // Decode and verify contents
    const rawUrl = decodeURIComponent(url)
    expect(rawUrl).toContain("mailto:alice@example.com")
    expect(rawUrl).toContain("Re: Inquiry from Alice Smith (Studio X) - Archtipsbox")
    expect(rawUrl).toContain("Hello & welcome! What is the price?")
  })

  it("builds a valid Gmail Web URL with view=cm and encoded parameters", () => {
    const url = buildGmailWebUrl({
      name: "Bob",
      email: "bob@architects.io",
      message: "Looking for customized Unreal Engine courses."
    })

    expect(url.startsWith("https://mail.google.com/mail/?view=cm&fs=1")).toBe(true)
    expect(url).toContain("to=bob%40architects.io")
    expect(url).toContain("su=")
    expect(url).toContain("body=")

    const rawUrl = decodeURIComponent(url)
    expect(rawUrl).toContain("to=bob@architects.io")
    expect(rawUrl).toContain("Re: Inquiry from Bob - Archtipsbox")
    expect(rawUrl).toContain("Looking for customized Unreal Engine courses.")
  })
})
