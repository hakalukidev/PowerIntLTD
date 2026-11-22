"use client"

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { CheckCircle2, MessageCircle, RefreshCw, Send, TriangleAlert } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { PORTAL_DELIVERY_LABELS } from '@/lib/erp/portal'
import { useERP } from '@/lib/erp/provider'
import type { PortalDeliveryStatus } from '@/lib/erp/types'
import type { WhatsAppStatus } from '@/lib/server/whatsapp'
import { cn } from '@/lib/utils'

/**
 * The company WhatsApp number that dealer notifications and payment reminders go out from:
 * whether it is connected, and a test message to check it.
 */
export function WhatsAppStatusCard() {
  const { authorizedFetch } = useERP()
  const [status, setStatus] = useState<WhatsAppStatus | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [testPhone, setTestPhone] = useState('')
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ status: PortalDeliveryStatus; error?: string } | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const result = await authorizedFetch<{ status: WhatsAppStatus }>('/api/admin/portal/whatsapp')
      setStatus(result.status)
    } catch (reason) {
      setLoadError(reason instanceof Error ? reason.message : 'Unable to check WhatsApp.')
    } finally {
      setLoading(false)
    }
  }, [authorizedFetch])

  useEffect(() => {
    void load()
  }, [load])

  async function sendTest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setTesting(true)
    setTestResult(null)
    try {
      const response = await authorizedFetch<{ result: { status: PortalDeliveryStatus; error?: string } }>('/api/admin/portal/whatsapp', {
        method: 'POST',
        body: { phone: testPhone },
      })
      setTestResult(response.result)
    } catch (reason) {
      setTestResult({ status: 'failed', error: reason instanceof Error ? reason.message : 'Unable to send.' })
    } finally {
      setTesting(false)
    }
  }

  const connected = Boolean(status?.configured && !status.error)

  return (
    <Card className={cn('border shadow-sm', connected ? 'border-emerald-500/40' : 'border-amber-500/40')}>
      <CardContent className="space-y-3 p-4 text-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                connected ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              )}
            >
              <MessageCircle className="h-5 w-5" />
            </div>
            <div className="space-y-0.5">
              <p className="font-medium">Company WhatsApp</p>
              {loading && !status ? (
                <p className="text-muted-foreground">Checking connection...</p>
              ) : loadError ? (
                <p className="text-rose-600 dark:text-rose-400">{loadError}</p>
              ) : connected ? (
                <p className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Connected. Every notification and payment reminder goes to dealers from{' '}
                  <span className="font-medium text-foreground">
                    {status?.phoneNumber ?? 'the company number'}
                    {status?.verifiedName ? ` (${status.verifiedName})` : ''}
                  </span>
                  .
                </p>
              ) : status?.configured ? (
                <p className="flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
                  <TriangleAlert className="h-4 w-4" />
                  Set up, but WhatsApp refused the connection: {status.error}
                </p>
              ) : (
                <p className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                  <TriangleAlert className="h-4 w-4" />
                  Not connected. Messages reach the portal inbox only; use the WhatsApp button to send them by hand.
                </p>
              )}
            </div>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            Check
          </Button>
        </div>

        {status && !status.configured ? (
          <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
            <p className="mb-1 font-medium text-foreground">To connect the company number</p>
            <ol className="list-decimal space-y-0.5 pl-4">
              <li>Add the company number to a WhatsApp Business account in Meta Business Manager (WhatsApp Cloud API).</li>
              <li>Create a permanent access token and copy the number&apos;s Phone number ID.</li>
              <li>
                Set <code className="rounded bg-muted px-1">{status.missing.join(', ')}</code> on the server, and{' '}
                <code className="rounded bg-muted px-1">WHATSAPP_TEMPLATE_NAME</code> to an approved template with one body variable.
              </li>
              <li>Redeploy, then press Check.</li>
            </ol>
          </div>
        ) : null}

        {connected && status?.mode === 'text' ? (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2 text-xs text-amber-800 dark:text-amber-200">
            No message template is set, so WhatsApp only delivers to dealers who messaged the company number in the last 24 hours. Set
            WHATSAPP_TEMPLATE_NAME to an approved template to reach every dealer.
          </p>
        ) : null}

        {connected ? (
          <form onSubmit={sendTest} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              type="tel"
              value={testPhone}
              onChange={(event) => setTestPhone(event.target.value)}
              placeholder="Your WhatsApp number, e.g. 01712-345678"
              className="sm:max-w-xs"
              required
            />
            <Button type="submit" variant="outline" size="sm" disabled={testing}>
              <Send className="h-4 w-4" />
              {testing ? 'Sending...' : 'Send test message'}
            </Button>
            {testResult ? (
              <span
                className={cn(
                  'text-xs',
                  testResult.status === 'sent' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                )}
              >
                {PORTAL_DELIVERY_LABELS[testResult.status]}
                {testResult.error ? `: ${testResult.error}` : ''}
              </span>
            ) : null}
          </form>
        ) : null}
      </CardContent>
    </Card>
  )
}
