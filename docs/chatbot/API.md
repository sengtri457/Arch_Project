# Chat API Contract (`POST /api/chat`)

## Endpoint

- **Method & Path:** `POST /api/chat`
- **Runtime Settings:** `dynamic = "force-dynamic"`, `maxDuration = 60`
- **Auth:** Public endpoint (never reads session cookies or incoming `Authorization` headers; always queries Supabase with a stateless `anon` client and `.eq("is_published", true)`).

## Response Headers (Every Status Code)

| Header | Value |
|---|---|
| `Cache-Control` | `no-store` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `no-referrer` |
| `Retry-After` *(429 only)* | Seconds to wait before retrying |
| `X-RateLimit-Limit` *(429 only)* | Configured max requests per window |

## Request Schema (`ChatRequest`)

- Allowed `Content-Type`: `application/json` (and Fetch's default `text/plain` when omitted). Form, HTML, and multipart requests return `400 UNSUPPORTED_MEDIA_TYPE`.
- Raw payload ceiling: `48,000` UTF-8 bytes (`MAX_REQUEST_BYTES` — accommodates maximum bilingual Khmer + English 6-turn history).

| Field | Type | Required | Constraints |
|---|---|---|---|
| `message` | `string` | Yes | Trimmed, `1..1,000` chars |
| `history` | `ChatMessage[]` | No | Max `6` items; `role` strictly `"user" \| "assistant"`; `content` trimmed `1..2,000` chars |
| `pageCourse` | `string` | No | Optional course slug matching `/^[a-z0-9-]{1,120}$/i` |

```json
{
  "message": "How much is D5 Masterclass?",
  "history": [
    { "role": "user", "content": "What courses do you offer?" },
    { "role": "assistant", "content": "We offer D5 Masterclass, Enscape Masterclass, InDesign Masterclass, and Photoshop Masterclass." }
  ],
  "pageCourse": "d5-masterclass"
}
```

## Response Schema (`ChatResponse`)

### Success (`200 OK`)

```json
{
  "success": true,
  "data": {
    "answer": "D5 Masterclass costs $49.99 USD.",
    "intent": "COURSE_PRICE",
    "sources": [
      {
        "id": "11111111-1111-4111-8111-111111111111",
        "title": "D5 Masterclass",
        "url": "/courses/d5-masterclass"
      }
    ]
  }
}
```

### Error (`400` / `429` / `500` / `502`)

```json
{
  "success": false,
  "error": {
    "code": "RATE_LIMITED",
    "message": "Too many questions. Please wait 42 seconds and try again."
  }
}
```

Errors return localized safe messages in **English** or **Khmer** (matching the student's question language) and never include SQL, stack traces, API keys, or internal table names.

## Approved `ChatIntent` Values

`COURSE_LIST`, `COURSE_DETAILS`, `COURSE_PRICE`, `COURSE_DURATION`, `COURSE_LEVEL`, `COURSE_CONTENT`, `COURSE_PREREQUISITES`, `COURSE_COMPARE`, `INSTRUCTOR_INFO`, `GENERAL_COURSE_QUESTION`, `WEBSITE_INFO`, `UNKNOWN`.

## Error Codes (`ChatErrorCode`)

| Code | HTTP Status | Trigger |
|---|---:|---|
| `INVALID_REQUEST` | `400` | Malformed JSON, empty/over-limit message, >6 history turns, forged role (`system`/`tool`/`function`), invalid `pageCourse` |
| `PAYLOAD_TOO_LARGE` | `400` | Declared `Content-Length` or raw UTF-8 byte size exceeds `48,000` bytes |
| `UNSUPPORTED_MEDIA_TYPE` | `400` | Disallowed `Content-Type` header (e.g. `text/html`, form-encoded, multipart) |
| `UNAUTHORIZED` | `401` | Reserved contract code (not thrown by public catalog route) |
| `COURSE_NOT_FOUND` | `404` | Reserved contract code (missing courses return safe `200` `notFound` reply with published alternatives) |
| `RATE_LIMITED` | `429` | Exceeded `CHATBOT_RATE_LIMIT_MAX` requests within `CHATBOT_RATE_LIMIT_WINDOW_MS` |
| `DATABASE_ERROR` | `500` | Supabase query failure |
| `INTERNAL_ERROR` | `500` | Unexpected server error |
| `AI_NOT_CONFIGURED` | `502` | `DEEPSEEK_API_KEY` missing/blank or invalid `DEEPSEEK_BASE_URL` |
| `AI_UNAVAILABLE` | `502` | DeepSeek timeout, network error, or upstream HTTP error |

## ArchTipsBox Examples

### Khmer `COURSE_LIST`
Request:
```json
{ "message": "តើមានវគ្គសិក្សាអ្វីខ្លះ?" }
```
Response (`200 OK`):
```json
{
  "success": true,
  "data": {
    "answer": "យើងមានវគ្គសិក្សារចនាស្ថាបត្យកម្មដូចជា D5 Masterclass, Enscape Masterclass, InDesign Masterclass និង Photoshop Masterclass។",
    "intent": "COURSE_LIST",
    "sources": [
      { "id": "...", "title": "D5 Masterclass", "url": "/courses/d5-masterclass" },
      { "id": "...", "title": "Enscape Masterclass", "url": "/courses/enscape-masterclass" }
    ]
  }
}
```
*(When a Khmer `COURSE_LIST` reply omits literal English titles, `chat-service.ts` preserves up to 8 verified published course sources so clickable links remain available.)*

### `COURSE_COMPARE`
Request:
```json
{ "message": "Compare D5 Masterclass and Enscape Masterclass" }
```
Capped at `MAX_COMPARE_COURSES = 4` matched courses per request; missing course names (e.g., `"React"`) are passed explicitly via `notFound` so the assistant reports them clearly without inventing matches.

### Missing `COURSE_PREREQUISITES` (Zero-AI Reply)
Response (`200 OK`):
```json
{
  "success": true,
  "data": {
    "answer": "I couldn't find confirmed prerequisite information for \"D5 Masterclass\". Please contact the Archtipsbox course team for clarification.",
    "intent": "COURSE_PREREQUISITES",
    "sources": [
      { "id": "...", "title": "D5 Masterclass", "url": "/courses/d5-masterclass" }
    ]
  }
}
```

### Out-of-Scope `UNKNOWN` (Zero-AI Reply)
Response (`200 OK`):
```json
{
  "success": true,
  "data": {
    "answer": "I can only help with questions about Archtipsbox courses and website info, such as prices, lessons, contact details, and plans. What would you like to know?",
    "intent": "UNKNOWN",
    "sources": []
  }
}
```
