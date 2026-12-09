import crypto from 'crypto'

export type BakongTokenStatus = 'missing' | 'expired' | 'expiring_soon' | 'valid' | 'non_jwt'

export interface BakongTokenHealth {
  status: BakongTokenStatus
  configured: boolean
  issuedAt: string | null
  expiresAt: string | null
  daysRemaining: number | null
}

export type BakongGatewayErrorCode =
  | 'misconfigured'
  | 'token_expired'
  | 'unauthorized'
  | 'region_blocked'
  | 'rate_limited'
  | 'upstream_error'
  | 'network_error'

export type BakongVerifyResult =
  | {
      outcome: 'completed'
      externalTxHash: string
      externalRef?: string
      fromAccountId?: string
      toAccountId?: string
      paidAmount: number
      paidCurrency: string
      raw: Record<string, unknown>
    }
  | {
      outcome: 'unpaid'
      errorCode?: number | null
      message?: string
    }
  | {
      outcome: 'failed'
      errorCode?: number | null
      message?: string
    }
  | {
      outcome: 'mismatch'
      reason: string
      raw: Record<string, unknown>
    }
  | {
      outcome: 'gateway_error'
      code: BakongGatewayErrorCode
      httpStatus?: number
      message: string
      retryable: boolean
    }

export interface VerifyBakongParams {
  md5: string
  expectedAmount: number
  expectedCurrency?: string
  expectedAccountId?: string | null
  apiUrl?: string | null
  proxyUrl?: string | null
  accessToken?: string | null
  nowMs?: number
  fetchImpl?: typeof fetch
}

const EXPIRING_SOON_DAYS = 7
const MS_PER_DAY = 24 * 60 * 60 * 1000

/**
 * Computes the lowercase MD5 hex digest of a KHQR payload string.
 */
export function computeKhqrMd5(payload: string): string {
  return crypto.createHash('md5').update(payload).digest('hex')
}

/**
 * Inspects a Bakong OpenAPI JWT token's claims without logging or exposing the token itself.
 */
export function inspectBakongToken(
  token?: string | null,
  nowMs: number = Date.now()
): BakongTokenHealth {
  const trimmed = token?.trim().replace(/^["']|["']$/g, '') || ''
  if (!trimmed) {
    return {
      status: 'missing',
      configured: false,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: null,
    }
  }

  const parts = trimmed.split('.')
  if (parts.length !== 3) {
    return {
      status: 'non_jwt',
      configured: true,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: null,
    }
  }

  try {
    const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8')
    const claims = JSON.parse(payloadJson) as { iat?: number; exp?: number }

    const issuedAt =
      typeof claims.iat === 'number' && Number.isFinite(claims.iat)
        ? new Date(claims.iat * 1000).toISOString()
        : null

    if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp)) {
      return {
        status: 'non_jwt',
        configured: true,
        issuedAt,
        expiresAt: null,
        daysRemaining: null,
      }
    }

    const expMs = claims.exp * 1000
    const expiresAt = new Date(expMs).toISOString()
    const diffMs = expMs - nowMs
    const daysRemaining = Math.floor(diffMs / MS_PER_DAY)

    if (diffMs <= 0) {
      return {
        status: 'expired',
        configured: true,
        issuedAt,
        expiresAt,
        daysRemaining: 0,
      }
    }

    if (diffMs <= EXPIRING_SOON_DAYS * MS_PER_DAY) {
      return {
        status: 'expiring_soon',
        configured: true,
        issuedAt,
        expiresAt,
        daysRemaining,
      }
    }

    return {
      status: 'valid',
      configured: true,
      issuedAt,
      expiresAt,
      daysRemaining,
    }
  } catch {
    return {
      status: 'non_jwt',
      configured: true,
      issuedAt: null,
      expiresAt: null,
      daysRemaining: null,
    }
  }
}

/**
 * Resolves the Bakong check_transaction_by_md5 endpoint URL, preferring BAKONG_PROXY_URL if configured.
 * Handles base URLs that already end with `/v1` or `/check_transaction_by_md5`.
 */
export function resolveBakongCheckEndpoint(opts: {
  apiUrl?: string | null
  proxyUrl?: string | null
}): string | null {
  const raw =
    opts.proxyUrl?.trim().replace(/\/+$/, '') ||
    opts.apiUrl?.trim().replace(/\/+$/, '') ||
    ''
  if (!raw) {
    return null
  }

  if (raw.endsWith('/check_transaction_by_md5')) {
    return raw
  }
  if (raw.endsWith('/v1')) {
    return `${raw}/check_transaction_by_md5`
  }
  return `${raw}/v1/check_transaction_by_md5`
}

/**
 * Returns the non-secret host (e.g. `api-bakong.nbc.gov.kh`) of the resolved Bakong endpoint.
 */
export function getBakongEndpointHost(opts?: {
  apiUrl?: string | null
  proxyUrl?: string | null
}): string | null {
  const endpoint = resolveBakongCheckEndpoint({
    apiUrl: opts?.apiUrl ?? process.env.BAKONG_API_URL,
    proxyUrl: opts?.proxyUrl ?? process.env.BAKONG_PROXY_URL,
  })
  if (!endpoint) return null
  try {
    return new URL(endpoint).host
  } catch {
    return null
  }
}

function parseOptionalInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.trim())
    if (Number.isFinite(parsed)) return parsed
  }
  return null
}

/**
 * Queries the Bakong OpenAPI to verify whether a KHQR transaction (by MD5) is completed,
 * explicitly distinguishing unpaid, failed, amount/currency/account mismatch, and gateway errors.
 */
export async function verifyBakongTransactionByMd5(
  params: VerifyBakongParams
): Promise<BakongVerifyResult> {
  const endpoint = resolveBakongCheckEndpoint({
    apiUrl: params.apiUrl ?? process.env.BAKONG_API_URL,
    proxyUrl: params.proxyUrl ?? process.env.BAKONG_PROXY_URL,
  })
  const accessToken =
    (params.accessToken ?? process.env.BAKONG_ACCESS_TOKEN)?.trim().replace(/^["']|["']$/g, '') ||
    ''

  if (!endpoint || !accessToken) {
    return {
      outcome: 'gateway_error',
      code: 'misconfigured',
      message: 'Bakong OpenAPI URL or access token is not configured.',
      retryable: false,
    }
  }

  const tokenHealth = inspectBakongToken(accessToken, params.nowMs)
  if (tokenHealth.status === 'expired') {
    return {
      outcome: 'gateway_error',
      code: 'token_expired',
      message: `Bakong OpenAPI access token expired at ${tokenHealth.expiresAt}. Please renew BAKONG_ACCESS_TOKEN.`,
      retryable: false,
    }
  }

  const fetchFn = params.fetchImpl ?? fetch
  const expectedCurrency = (params.expectedCurrency || 'USD').trim().toUpperCase()
  const expectedAccountId = params.expectedAccountId?.trim().toLowerCase() || ''

  let response: Response
  try {
    const signal =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(10_000)
        : undefined

    response = await fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ md5: params.md5 }),
      signal,
    })
  } catch (err) {
    return {
      outcome: 'gateway_error',
      code: 'network_error',
      message: err instanceof Error ? err.message : 'Network error calling Bakong OpenAPI.',
      retryable: true,
    }
  }

  if (!response.ok) {
    if (response.status === 401) {
      return {
        outcome: 'gateway_error',
        code: 'unauthorized',
        httpStatus: 401,
        message: 'Bakong OpenAPI rejected credentials (HTTP 401 Unauthorized).',
        retryable: false,
      }
    }
    if (response.status === 403) {
      return {
        outcome: 'gateway_error',
        code: 'region_blocked',
        httpStatus: 403,
        message: 'Bakong OpenAPI blocked this request (HTTP 403 Forbidden). Check WAF or BAKONG_PROXY_URL.',
        retryable: false,
      }
    }
    if (response.status === 429) {
      return {
        outcome: 'gateway_error',
        code: 'rate_limited',
        httpStatus: 429,
        message: 'Bakong OpenAPI rate limit exceeded (HTTP 429).',
        retryable: true,
      }
    }
    return {
      outcome: 'gateway_error',
      code: 'upstream_error',
      httpStatus: response.status,
      message: `Bakong OpenAPI returned HTTP ${response.status}.`,
      retryable: true,
    }
  }

  let result: Record<string, unknown>
  try {
    result = (await response.json()) as Record<string, unknown>
  } catch {
    return {
      outcome: 'gateway_error',
      code: 'upstream_error',
      httpStatus: response.status,
      message: 'Bakong OpenAPI returned invalid JSON.',
      retryable: true,
    }
  }

  const responseCode = parseOptionalInt(result.responseCode)
  const errorCode = parseOptionalInt(result.errorCode)
  const responseMessage =
    typeof result.responseMessage === 'string' ? result.responseMessage : undefined

  if (errorCode === 6 || errorCode === 10) {
    return {
      outcome: 'gateway_error',
      code: 'unauthorized',
      message:
        responseMessage ||
        `Bakong OpenAPI unauthorized or account not registered (errorCode ${errorCode}).`,
      retryable: false,
    }
  }

  if (responseCode === 0 && result.data && typeof result.data === 'object') {
    const data = result.data as Record<string, unknown>
    const paidAmount = Number(data.amount)
    if (!Number.isFinite(paidAmount) || paidAmount + 0.001 < params.expectedAmount) {
      return {
        outcome: 'mismatch',
        reason: `Paid amount (${data.amount ?? 'missing'}) is less than expected (${params.expectedAmount}).`,
        raw: result,
      }
    }

    const paidCurrency =
      typeof data.currency === 'string' && data.currency.trim()
        ? data.currency.trim().toUpperCase()
        : expectedCurrency

    if (typeof data.currency === 'string' && data.currency.trim() && paidCurrency !== expectedCurrency) {
      return {
        outcome: 'mismatch',
        reason: `Paid currency (${paidCurrency}) does not match expected (${expectedCurrency}).`,
        raw: result,
      }
    }

    const toAccountId =
      typeof data.toAccountId === 'string' ? data.toAccountId.trim().toLowerCase() : ''

    if (expectedAccountId && toAccountId && toAccountId !== expectedAccountId) {
      return {
        outcome: 'mismatch',
        reason: `Recipient account (${toAccountId}) does not match configured merchant (${expectedAccountId}).`,
        raw: result,
      }
    }

    const externalTxHash = String(data.hash || data.transactionHash || data.externalRef || '')

    return {
      outcome: 'completed',
      externalTxHash,
      externalRef: typeof data.externalRef === 'string' ? data.externalRef : undefined,
      fromAccountId: typeof data.fromAccountId === 'string' ? data.fromAccountId : undefined,
      toAccountId: typeof data.toAccountId === 'string' ? data.toAccountId : undefined,
      paidAmount,
      paidCurrency,
      raw: result,
    }
  }

  if (errorCode === 3) {
    return {
      outcome: 'failed',
      errorCode,
      message: responseMessage || 'Bakong transaction failed.',
    }
  }

  if (responseCode === 1) {
    if (errorCode === 1 || errorCode === null) {
      return {
        outcome: 'unpaid',
        errorCode,
        message: responseMessage || 'Transaction not found or unpaid yet.',
      }
    }
    if (errorCode === 9 || errorCode === 13 || errorCode === 15) {
      return {
        outcome: 'gateway_error',
        code: 'upstream_error',
        message:
          responseMessage ||
          `Bakong OpenAPI server temporarily unavailable (errorCode ${errorCode}).`,
        retryable: true,
      }
    }
    if (errorCode === 2 || errorCode === 5 || errorCode === 11 || errorCode === 12) {
      return {
        outcome: 'gateway_error',
        code: 'upstream_error',
        message:
          responseMessage ||
          `Bakong OpenAPI rejected check request (errorCode ${errorCode}).`,
        retryable: false,
      }
    }
    return {
      outcome: 'gateway_error',
      code: 'upstream_error',
      message:
        responseMessage ||
        `Unexpected Bakong OpenAPI error (errorCode ${errorCode}).`,
      retryable: true,
    }
  }

  return {
    outcome: 'gateway_error',
    code: 'upstream_error',
    message: responseMessage || 'Unexpected Bakong OpenAPI response.',
    retryable: true,
  }
}
