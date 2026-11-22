"use client"

import { useEffect, useState } from 'react'
import { Download, FileImage } from 'lucide-react'

import { buildLedgerDocument, ledgerFileSlug } from '@/components/admin/credit-sheet/ledgerDocument'
import { renderDocumentJpg } from '@/components/admin/credit-sheet/printSheet'

import { usePortal } from '@/components/portal/PortalShell'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PORTAL_MESSAGE_KIND_LABELS } from '@/lib/erp/portal'
import { formatDateTime } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'

export default function PortalMessagesPage() {
  const { overview, markRead } = usePortal()
  const messages = overview?.messages ?? []
  // Opening the inbox reads everything in it; what was new stays highlighted until the next visit.
  const [unreadIds] = useState(() => new Set(messages.filter((message) => !message.read).map((message) => message.id)))

  useEffect(() => {
    if (unreadIds.size) void markRead(Array.from(unreadIds))
  }, [markRead, unreadIds])

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Messages</h1>
        <p className="text-sm text-muted-foreground">Account alerts, payment reminders, and statements from the office.</p>
      </div>

      {messages.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">No messages yet.</p> : null}

      <ul className="space-y-3">
        {messages.map((message) => (
          <li
            key={message.id}
            className={cn('rounded-xl border border-border/70 bg-card p-4 shadow-sm', unreadIds.has(message.id) && 'border-primary/40 bg-primary/5')}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge variant="secondary">{PORTAL_MESSAGE_KIND_LABELS[message.kind]}</Badge>
                <span className="text-sm font-semibold">{message.title}</span>
              </div>
              <span className="text-xs text-muted-foreground">{formatDateTime(message.createdAt)}</span>
            </div>
            <p className="mt-2 whitespace-pre-line text-sm leading-6">{message.body}</p>
            {message.imageUrl ? (
              <a href={message.imageUrl} target="_blank" rel="noreferrer" className="mt-3 block w-fit">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={message.imageUrl} alt="Statement" loading="lazy" className="max-h-72 rounded-lg border border-border object-contain" />
                <span className="mt-1 block text-xs text-primary hover:underline">Open full statement</span>
              </a>
            ) : null}
            {message.kind === 'statement' ? <StatementJpgButton /> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Draws the dealer's statement as a JPG on their own device, from the same sheet they see under
 * My sheet, so a statement message always opens even when no image was stored with it.
 */
function StatementJpgButton() {
  const { overview } = usePortal()
  const [busy, setBusy] = useState(false)
  const [image, setImage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (!overview) return null

  const fileName = `statement-${ledgerFileSlug(overview.party.name)}.jpg`

  async function open() {
    if (!overview) return
    setError(null)
    setBusy(true)
    try {
      const html = buildLedgerDocument({
        party: overview.party,
        rows: overview.ledger.rows,
        totals: overview.ledger.totals,
        currency: overview.company.currency,
        replacementHistory: overview.replacements,
        autoPrint: false,
      })
      setImage(await renderDocumentJpg(html))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to prepare the statement.')
    } finally {
      setBusy(false)
    }
  }

  function download() {
    if (!image) return
    const link = document.createElement('a')
    link.href = image
    link.download = fileName
    link.click()
  }

  return (
    <div className="mt-3 space-y-1">
      <Button type="button" size="sm" variant="outline" onClick={() => void open()} disabled={busy}>
        <FileImage className="h-4 w-4" />
        {busy ? 'Preparing...' : 'View statement (JPG)'}
      </Button>
      {error ? <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p> : null}
      <Dialog open={image !== null} onOpenChange={(next) => !next && setImage(null)}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-hidden">
          <DialogHeader>
            <DialogTitle>Account statement</DialogTitle>
            <DialogDescription>Your sheet as of now, with the running balance.</DialogDescription>
          </DialogHeader>
          {image ? (
            <div className="max-h-[65vh] overflow-auto rounded-lg border border-border bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="Account statement" className="w-full" />
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setImage(null)}>
              Close
            </Button>
            <Button type="button" onClick={download}>
              <Download className="h-4 w-4" />
              Download JPG
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
