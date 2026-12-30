import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockSendEmail = vi.fn().mockResolvedValue(true)
const mockPaymentReceiptEmail = vi.fn().mockReturnValue('<html>receipt</html>')
const mockSendTelegramInvoice = vi.fn().mockResolvedValue(undefined)

vi.mock('@/lib/email', () => ({
  sendEmail: (...args: unknown[]) => mockSendEmail(...args),
  paymentReceiptEmail: (...args: unknown[]) => mockPaymentReceiptEmail(...args),
}))

vi.mock('@/lib/telegram', () => ({
  sendTelegramInvoiceNotification: (...args: unknown[]) => mockSendTelegramInvoice(...args),
}))

import {
  computeKhqrMd5,
  getBakongEndpointHost,
  inspectBakongToken,
  resolveBakongCheckEndpoint,
  verifyBakongTransactionByMd5,
} from '@/lib/payments/bakong'
import {
  fulfillPaymentTransaction,
  promoteKhqrSessionToCompletedTransaction,
  type KhqrSessionRecord,
} from '@/lib/payments/fulfillment'

function makeJwt(claims: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url')
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url')
  return `${header}.${payload}.signature`
}

function createMockSupabase(config: {
  sessionClaimResult?: KhqrSessionRecord | null
  txClaimResult?: { transaction_id: string } | null
  insertTxResult?: Record<string, unknown>
  insertTxError?: { code?: string; message: string } | null
  billingInterval?: 'monthly' | 'yearly'
  profileRole?: 'user' | 'student' | 'admin' | 'instructor'
  promoRedemptions?: number
  userEmail?: string | null
}) {
  const calls = {
    enrollmentsUpsert: [] as unknown[],
    subscriptionsUpsert: [] as unknown[],
    profileUpdates: [] as unknown[],
    promoUpdates: [] as unknown[],
    pendingEnrollmentUpdates: [] as unknown[],
    txInserts: [] as unknown[],
  }

  const supabase = {
    auth: {
      admin: {
        getUserById: vi.fn().mockResolvedValue({
          data: {
            user:
              config.userEmail === null
                ? null
                : { email: config.userEmail || 'student@example.com' },
          },
        }),
      },
    },
    from: vi.fn((table: string) => {
      if (table === 'khqr_checkout_sessions') {
        return {
          update: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: config.sessionClaimResult ?? null,
                    error: null,
                  }),
                })),
              })),
            })),
          })),
        }
      }

      if (table === 'payment_transactions') {
        return {
          insert: vi.fn((row: unknown) => {
            calls.txInserts.push(row)
            return {
              select: vi.fn(() => ({
                single: vi.fn().mockResolvedValue({
                  data: config.insertTxResult ?? null,
                  error: config.insertTxError ?? null,
                }),
              })),
            }
          }),
          update: vi.fn(() => ({
            eq: vi.fn(() => ({
              eq: vi.fn(() => ({
                select: vi.fn(() => ({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: config.txClaimResult ?? null,
                    error: null,
                  }),
                })),
              })),
            })),
          })),
        }
      }

      if (table === 'course_enrollments') {
        return {
          upsert: vi.fn((row: unknown) => {
            calls.enrollmentsUpsert.push(row)
            return Promise.resolve({ error: null })
          }),
        }
      }

      if (table === 'subscription_plans') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { billing_interval: config.billingInterval || 'monthly' },
                error: null,
              }),
              single: vi.fn().mockResolvedValue({
                data: { name: 'Student Pro' },
                error: null,
              }),
            })),
          })),
        }
      }

      if (table === 'user_subscriptions') {
        return {
          upsert: vi.fn((row: unknown) => {
            calls.subscriptionsUpsert.push(row)
            return Promise.resolve({ error: null })
          }),
        }
      }

      if (table === 'profiles') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn().mockResolvedValue({
                data: { role: config.profileRole || 'user' },
                error: null,
              }),
              single: vi.fn().mockResolvedValue({
                data: { full_name: 'Test Student' },
                error: null,
              }),
            })),
          })),
          update: vi.fn((payload: unknown) => {
            calls.profileUpdates.push(payload)
            return {
              eq: vi.fn().mockResolvedValue({ error: null }),
            }
          }),
        }
      }

      if (table === 'promo_codes') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn().mockResolvedValue({
                data: { redemptions_count: config.promoRedemptions ?? 2 },
                error: null,
              }),
            })),
          })),
          update: vi.fn((payload: unknown) => {
            calls.promoUpdates.push(payload)
            return {
              eq: vi.fn().mockResolvedValue({ error: null }),
            }
          }),
        }
      }

      if (table === 'courses') {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn().mockResolvedValue({
                data: { title: 'D5 Masterclass', slug: 'd5-masterclass' },
                error: null,
              }),
            })),
          })),
        }
      }

      if (table === 'pending_enrollments') {
        return {
          update: vi.fn((payload: unknown) => {
            calls.pendingEnrollmentUpdates.push(payload)
            const chain = {
              eq: vi.fn(() => chain),
            }
            return chain
          }),
        }
      }

      throw new Error(`Unexpected table: ${table}`)
    }),
  }

  return { supabase: supabase as any, calls }
}

describe('Bakong KHQR Verification & Option A Fulfillment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('inspectBakongToken', () => {
    const now = Date.UTC(2026, 11, 8, 12, 0, 0)

    it('detects missing and non-JWT tokens', () => {
      expect(inspectBakongToken(undefined, now).status).toBe('missing')
      expect(inspectBakongToken('', now).status).toBe('missing')
      expect(inspectBakongToken('opaque-token-123', now).status).toBe('non_jwt')
    })

    it('detects valid, expiring_soon, and expired JWT tokens', () => {
      const nowSec = Math.floor(now / 1000)
      const valid = inspectBakongToken(makeJwt({ iat: nowSec - 1000, exp: nowSec + 30 * 86400 }), now)
      expect(valid.status).toBe('valid')
      expect(valid.daysRemaining).toBe(30)

      const soon = inspectBakongToken(makeJwt({ iat: nowSec - 1000, exp: nowSec + 3 * 86400 }), now)
      expect(soon.status).toBe('expiring_soon')
      expect(soon.daysRemaining).toBe(3)

      const expired = inspectBakongToken(makeJwt({ iat: nowSec - 90 * 86400, exp: nowSec - 3600 }), now)
      expect(expired.status).toBe('expired')
      expect(expired.daysRemaining).toBe(0)
    })
  })

  describe('resolveBakongCheckEndpoint', () => {
    it('resolves normal API URL and prefers BAKONG_PROXY_URL when provided', () => {
      expect(
        resolveBakongCheckEndpoint({ apiUrl: 'https://api-bakong.nbc.gov.kh/' })
      ).toBe('https://api-bakong.nbc.gov.kh/v1/check_transaction_by_md5')

      expect(
        resolveBakongCheckEndpoint({
          apiUrl: 'https://api-bakong.nbc.gov.kh',
          proxyUrl: 'https://proxy.example.com/',
        })
      ).toBe('https://proxy.example.com/v1/check_transaction_by_md5')

      expect(
        resolveBakongCheckEndpoint({
          proxyUrl: 'https://proxy.example.com/v1/check_transaction_by_md5',
        })
      ).toBe('https://proxy.example.com/v1/check_transaction_by_md5')

      expect(
        resolveBakongCheckEndpoint({
          apiUrl: 'https://api-bakong.nbc.gov.kh/v1/',
        })
      ).toBe('https://api-bakong.nbc.gov.kh/v1/check_transaction_by_md5')

      expect(
        getBakongEndpointHost({
          apiUrl: 'https://sit-api-bakong.nbc.gov.kh/v1',
        })
      ).toBe('sit-api-bakong.nbc.gov.kh')
    })
  })

  describe('verifyBakongTransactionByMd5', () => {
    const now = Date.UTC(2026, 11, 8, 12, 0, 0)
    const validToken = makeJwt({
      iat: Math.floor(now / 1000) - 3600,
      exp: Math.floor(now / 1000) + 30 * 86400,
    })

    it('short-circuits with token_expired before calling fetch when JWT is expired', async () => {
      const fetchMock = vi.fn()
      const expiredToken = makeJwt({ exp: Math.floor(now / 1000) - 60 })

      const res = await verifyBakongTransactionByMd5({
        md5: 'abc123',
        expectedAmount: 49.99,
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: expiredToken,
        nowMs: now,
        fetchImpl: fetchMock as unknown as typeof fetch,
      })

      expect(fetchMock).not.toHaveBeenCalled()
      expect(res.outcome).toBe('gateway_error')
      if (res.outcome === 'gateway_error') {
        expect(res.code).toBe('token_expired')
        expect(res.retryable).toBe(false)
      }
    })

    it('returns completed when responseCode=0 and amount, currency, and recipient account match', async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            responseCode: 0,
            errorCode: null,
            data: {
              hash: 'txhash-999',
              toAccountId: 'bun_sengtri@bkrt',
              currency: 'USD',
              amount: 49.99,
            },
          }),
          { status: 200 }
        )
      )

      const res = await verifyBakongTransactionByMd5({
        md5: computeKhqrMd5('sample-qr'),
        expectedAmount: 49.99,
        expectedCurrency: 'USD',
        expectedAccountId: 'bun_sengtri@bkrt',
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: fetchMock as unknown as typeof fetch,
      })

      expect(res.outcome).toBe('completed')
      if (res.outcome === 'completed') {
        expect(res.externalTxHash).toBe('txhash-999')
        expect(res.paidAmount).toBe(49.99)
      }
    })

    it('returns mismatch on underpayment, currency mismatch, or wrong recipient account', async () => {
      const underpaidFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            responseCode: 0,
            data: { hash: 'h1', currency: 'USD', amount: 10 },
          }),
          { status: 200 }
        )
      )
      const underpaid = await verifyBakongTransactionByMd5({
        md5: 'm1',
        expectedAmount: 49.99,
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: underpaidFetch as unknown as typeof fetch,
      })
      expect(underpaid.outcome).toBe('mismatch')

      const wrongCurrencyFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            responseCode: 0,
            data: { hash: 'h2', currency: 'KHR', amount: 50 },
          }),
          { status: 200 }
        )
      )
      const wrongCurrency = await verifyBakongTransactionByMd5({
        md5: 'm2',
        expectedAmount: 49.99,
        expectedCurrency: 'USD',
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: wrongCurrencyFetch as unknown as typeof fetch,
      })
      expect(wrongCurrency.outcome).toBe('mismatch')

      const wrongAcctFetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            responseCode: 0,
            data: { hash: 'h3', currency: 'USD', amount: 49.99, toAccountId: 'other@aba' },
          }),
          { status: 200 }
        )
      )
      const wrongAcct = await verifyBakongTransactionByMd5({
        md5: 'm3',
        expectedAmount: 49.99,
        expectedAccountId: 'bun_sengtri@bkrt',
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: wrongAcctFetch as unknown as typeof fetch,
      })
      expect(wrongAcct.outcome).toBe('mismatch')
    })

    it('distinguishes unpaid (errorCode 1), failed (errorCode 3), and unauthorized (errorCode 6)', async () => {
      const unpaid = await verifyBakongTransactionByMd5({
        md5: 'm1',
        expectedAmount: 49.99,
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ responseCode: 1, errorCode: 1, data: null }), { status: 200 })
        ) as unknown as typeof fetch,
      })
      expect(unpaid.outcome).toBe('unpaid')

      const failed = await verifyBakongTransactionByMd5({
        md5: 'm2',
        expectedAmount: 49.99,
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ responseCode: 1, errorCode: 3, data: null }), { status: 200 })
        ) as unknown as typeof fetch,
      })
      expect(failed.outcome).toBe('failed')

      const unauth = await verifyBakongTransactionByMd5({
        md5: 'm3',
        expectedAmount: 49.99,
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: vi.fn().mockResolvedValue(
          new Response(JSON.stringify({ responseCode: 1, errorCode: 6, data: null }), { status: 200 })
        ) as unknown as typeof fetch,
      })
      expect(unauth.outcome).toBe('gateway_error')
      if (unauth.outcome === 'gateway_error') {
        expect(unauth.code).toBe('unauthorized')
      }
    })

    it('classifies HTTP 401, 403, 429, and network errors cleanly', async () => {
      const http401 = await verifyBakongTransactionByMd5({
        md5: 'm1',
        expectedAmount: 10,
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: vi.fn().mockResolvedValue(new Response('', { status: 401 })) as unknown as typeof fetch,
      })
      expect(http401).toMatchObject({ outcome: 'gateway_error', code: 'unauthorized', retryable: false })

      const http403 = await verifyBakongTransactionByMd5({
        md5: 'm2',
        expectedAmount: 10,
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: vi.fn().mockResolvedValue(new Response('', { status: 403 })) as unknown as typeof fetch,
      })
      expect(http403).toMatchObject({ outcome: 'gateway_error', code: 'region_blocked', retryable: false })

      const http429 = await verifyBakongTransactionByMd5({
        md5: 'm3',
        expectedAmount: 10,
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: vi.fn().mockResolvedValue(new Response('', { status: 429 })) as unknown as typeof fetch,
      })
      expect(http429).toMatchObject({ outcome: 'gateway_error', code: 'rate_limited', retryable: true })

      const netErr = await verifyBakongTransactionByMd5({
        md5: 'm4',
        expectedAmount: 10,
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: vi.fn().mockRejectedValue(new Error('ETIMEDOUT')) as unknown as typeof fetch,
      })
      expect(netErr).toMatchObject({ outcome: 'gateway_error', code: 'network_error', retryable: true })
    })

    it('handles numeric string responseCode and classifies non-1 errorCodes as gateway_error instead of unpaid', async () => {
      const stringPaid = await verifyBakongTransactionByMd5({
        md5: 'm-str-0',
        expectedAmount: 0.01,
        apiUrl: 'https://api-bakong.nbc.gov.kh',
        accessToken: validToken,
        nowMs: now,
        fetchImpl: vi.fn().mockResolvedValue(
          new Response(
            JSON.stringify({
              responseCode: '0',
              errorCode: null,
              data: { hash: 'h-str', currency: 'USD', amount: '0.01' },
            }),
            { status: 200 }
          )
        ) as unknown as typeof fetch,
      })
      expect(stringPaid.outcome).toBe('completed')

      for (const [code, expectedRetryable] of [
        [2, false],
        [5, false],
        [9, true],
        [10, false],
        [15, true],
      ] as const) {
        const res = await verifyBakongTransactionByMd5({
          md5: `m-err-${code}`,
          expectedAmount: 0.01,
          apiUrl: 'https://api-bakong.nbc.gov.kh',
          accessToken: validToken,
          nowMs: now,
          fetchImpl: vi.fn().mockResolvedValue(
            new Response(
              JSON.stringify({
                responseCode: '1',
                errorCode: String(code),
                responseMessage: `Error ${code}`,
                data: null,
              }),
              { status: 200 }
            )
          ) as unknown as typeof fetch,
        })
        expect(res).toMatchObject({
          outcome: 'gateway_error',
          retryable: expectedRetryable,
        })
      }
    })
  })

  describe('Atomic Option A Fulfillment & Legacy Idempotency', () => {
    const baseSession: KhqrSessionRecord = {
      session_id: 'sess-1',
      user_id: 'user-1',
      course_id: 'course-1',
      plan_id: null,
      bill_number: 'BILL-100',
      amount: 49.99,
      currency: 'USD',
      promo_code: 'SAVE10',
      khqr_payload: '000201...',
      khqr_md5: 'md5-100',
      status: 'awaiting_payment',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
    }

    it('promotes an awaiting session into a completed payment_transactions row once and syncs pending_enrollments', async () => {
      const { supabase, calls } = createMockSupabase({
        sessionClaimResult: { ...baseSession, status: 'completed' },
        insertTxResult: {
          transaction_id: 'tx-100',
          user_id: 'user-1',
          course_id: 'course-1',
          plan_id: null,
          bill_number: 'BILL-100',
          amount: 49.99,
          payment_method: 'bakong_khqr',
          payment_status: 'completed',
          promo_code: 'SAVE10',
        },
        profileRole: 'user',
        promoRedemptions: 4,
      })

      const res = await promoteKhqrSessionToCompletedTransaction(supabase, {
        session: baseSession,
        externalTxHash: 'bakong-hash-1',
        origin: 'https://www.archtipsbox.com',
      })

      expect(res.success).toBe(true)
      expect(res.alreadyCompleted).toBe(false)
      expect(res.courseSlug).toBe('d5-masterclass')
      expect(res.redirectUrl).toBe('https://www.archtipsbox.com/courses/d5-masterclass/modules')
      expect(calls.txInserts[0]).toMatchObject({
        payment_status: 'completed',
        payment_method: 'bakong_khqr',
        bill_number: 'BILL-100',
        external_tx_hash: 'bakong-hash-1',
      })
      expect(calls.enrollmentsUpsert).toHaveLength(1)
      expect(calls.profileUpdates).toEqual([{ role: 'student' }])
      expect(calls.promoUpdates).toEqual([{ redemptions_count: 5 }])
      expect(calls.pendingEnrollmentUpdates).toHaveLength(1)
      expect(mockSendEmail).toHaveBeenCalledTimes(1)
      expect(mockSendTelegramInvoice).toHaveBeenCalledTimes(1)
    })

    it('returns alreadyCompleted=true without duplicate notifications when concurrent claim loses race', async () => {
      const { supabase, calls } = createMockSupabase({
        sessionClaimResult: null,
      })

      const res = await promoteKhqrSessionToCompletedTransaction(supabase, {
        session: baseSession,
        externalTxHash: 'bakong-hash-1',
      })

      expect(res.success).toBe(true)
      expect(res.alreadyCompleted).toBe(true)
      expect(calls.txInserts).toHaveLength(0)
      expect(calls.enrollmentsUpsert).toHaveLength(0)
      expect(mockSendEmail).not.toHaveBeenCalled()
      expect(mockSendTelegramInvoice).not.toHaveBeenCalled()
    })

    it('preserves admin role and grants 1-year period for yearly subscription plans', async () => {
      const { supabase, calls } = createMockSupabase({
        txClaimResult: { transaction_id: 'tx-year' },
        billingInterval: 'yearly',
        profileRole: 'admin',
      })

      const res = await fulfillPaymentTransaction(supabase, {
        transaction: {
          transaction_id: 'tx-year',
          user_id: 'admin-1',
          plan_id: 2,
          course_id: null,
          bill_number: 'BILL-YEAR-1',
          amount: 150,
          payment_method: 'bakong_khqr',
        },
        billNumber: 'BILL-YEAR-1',
        externalTxHash: 'hash-y',
      })

      expect(res.success).toBe(true)
      expect(res.alreadyCompleted).toBe(false)
      expect(calls.profileUpdates).toHaveLength(0)
      expect(calls.subscriptionsUpsert).toHaveLength(1)
      const sub = calls.subscriptionsUpsert[0] as {
        current_period_start: string
        current_period_end: string
      }
      const start = new Date(sub.current_period_start).getTime()
      const end = new Date(sub.current_period_end).getTime()
      const days = Math.round((end - start) / (24 * 60 * 60 * 1000))
      expect(days).toBeGreaterThanOrEqual(365)
    })
  })
})
