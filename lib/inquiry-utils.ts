export interface InquiryMessageInput {
  name: string
  email: string
  message: string
  company?: string | null
}

export function formatInquiryEmailSubject(msg: { name: string; company?: string | null }): string {
  const companySuffix = msg.company?.trim() ? ` (${msg.company.trim()})` : ""
  const clientName = msg.name?.trim() || "Client"
  return `Re: Inquiry from ${clientName}${companySuffix} - Archtipsbox`
}

export function formatInquiryEmailBody(msg: { name: string; message: string }): string {
  const clientName = msg.name?.trim() || "there"
  const quotedMessage = msg.message?.trim() || ""

  return `Hi ${clientName},

Thank you for reaching out to Archtipsbox.

Regarding your inquiry:
"${quotedMessage}"

---
Best regards,
Archtipsbox Team
archtipsbox@gmail.com`
}

export function buildInquiryMailto(msg: InquiryMessageInput): string {
  const email = msg.email?.trim() || ""
  const subject = formatInquiryEmailSubject(msg)
  const body = formatInquiryEmailBody(msg)
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

export function buildGmailWebUrl(msg: InquiryMessageInput): string {
  const email = msg.email?.trim() || ""
  const subject = formatInquiryEmailSubject(msg)
  const body = formatInquiryEmailBody(msg)
  return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
