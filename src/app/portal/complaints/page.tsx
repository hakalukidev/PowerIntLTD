"use client"

import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { MessageSquareWarning } from 'lucide-react'

import { usePortal } from '@/components/portal/PortalShell'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Combobox, type ComboboxOption } from '@/components/ui/combobox'
import { DateInput } from '@/components/ui/date-input'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { PortalComplaint, PortalProduct } from '@/lib/erp/portal'
import { useERP } from '@/lib/erp/provider'
import type { DepositStatus } from '@/lib/erp/types'
import { formatDate } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'

const STATUS: Record<DepositStatus, { label: string; style: string }> = {
  pending: { label: 'Under review', style: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' },
  approved: { label: 'Approved', style: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' },
  rejected: { label: 'Rejected', style: 'bg-rose-500/15 text-rose-700 dark:text-rose-300' },
}

const emptyForm = {
  productId: '',
  guaranteeDate: '',
  serialNumber: '',
  problem: '',
  endCustomerName: '',
  endCustomerPhone: '',
  endCustomerAddress: '',
}

function Label({ text, optional }: { text: string; optional?: boolean }) {
  return (
    <p className="text-sm font-medium">
      {text}
      {optional ? <span className="ml-1 font-normal text-muted-foreground">(optional)</span> : <span className="ml-0.5 text-rose-500">*</span>}
    </p>
  )
}

/** The dealer files a product complaint straight into the office's complaint list. */
export default function PortalComplaintsPage() {
  const { authorizedFetch } = useERP()
  const { overview } = usePortal()
  const isDealer = overview?.account.partyKind !== 'supplier'

  const [products, setProducts] = useState<PortalProduct[]>([])
  const [complaints, setComplaints] = useState<PortalComplaint[] | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    if (!overview || !isDealer) return
    let cancelled = false
    authorizedFetch<{ products: PortalProduct[] }>('/api/portal/products')
      .then((result) => !cancelled && setProducts(result.products))
      .catch(() => undefined)
    authorizedFetch<{ complaints: PortalComplaint[] }>('/api/portal/complaints')
      .then((result) => !cancelled && setComplaints(result.complaints))
      .catch((reason) => {
        if (cancelled) return
        setComplaints([])
        setFeedback({ tone: 'error', text: reason instanceof Error ? reason.message : 'Unable to load your complaints.' })
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overview?.account.partyKind])

  const productOptions = useMemo<ComboboxOption[]>(
    () =>
      [...products]
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((product) => ({ value: product.id, label: product.name, sublabel: [product.brand, product.category].filter(Boolean).join(' · ') })),
    [products]
  )

  const set = <K extends keyof typeof emptyForm>(key: K, value: (typeof emptyForm)[K]) => setForm((current) => ({ ...current, [key]: value }))

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback(null)
    if (!form.productId) return setFeedback({ tone: 'error', text: 'Select a product.' })
    if (!form.problem.trim()) return setFeedback({ tone: 'error', text: 'Describe the problem.' })
    if (!form.endCustomerName.trim() || !form.endCustomerPhone.trim()) {
      return setFeedback({ tone: 'error', text: 'Enter the customer name and phone number.' })
    }

    setSaving(true)
    try {
      const { complaint } = await authorizedFetch<{ complaint: PortalComplaint }>('/api/portal/complaints', { method: 'POST', body: form })
      setComplaints((current) => [complaint, ...(current ?? [])])
      setForm(emptyForm)
      setFeedback({ tone: 'success', text: 'Your complaint was sent to the office. You can follow its status below.' })
    } catch (reason) {
      setFeedback({ tone: 'error', text: reason instanceof Error ? reason.message : 'Could not submit the complaint.' })
    } finally {
      setSaving(false)
    }
  }

  if (overview && !isDealer) {
    return <p className="py-10 text-center text-sm text-muted-foreground">The complaint form is only for dealers.</p>
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Complaint</h1>
        <p className="text-sm text-muted-foreground">Report a problem with a product. The office reviews it and starts service.</p>
      </div>

      <Card className="border-border/70 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageSquareWarning className="h-4 w-4" />
            New complaint
          </CardTitle>
          <CardDescription>Filed for {overview?.party.name ?? 'your account'}.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label text="Product name" />
              <Combobox
                options={productOptions}
                value={form.productId}
                onChange={(value) => set('productId', value)}
                placeholder="Select product"
                searchPlaceholder="Search product..."
              />
            </div>
            <div className="space-y-2">
              <Label text="Guarantee date" optional />
              <DateInput value={form.guaranteeDate} onChange={(value) => set('guaranteeDate', value)} />
            </div>
            <div className="space-y-2">
              <Label text="Product SL No." optional />
              <Input value={form.serialNumber} onChange={(event) => set('serialNumber', event.target.value)} placeholder="e.g. SN-123456" />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label text="Problem" />
              <Textarea value={form.problem} onChange={(event) => set('problem', event.target.value)} placeholder="What is wrong with the product?" rows={3} required />
            </div>
            <div className="space-y-2">
              <Label text="Customer name" />
              <Input value={form.endCustomerName} onChange={(event) => set('endCustomerName', event.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label text="Customer phone no." />
              <Input type="tel" value={form.endCustomerPhone} onChange={(event) => set('endCustomerPhone', event.target.value)} placeholder="01XXXXXXXXX" required />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label text="Customer address" optional />
              <Textarea value={form.endCustomerAddress} onChange={(event) => set('endCustomerAddress', event.target.value)} rows={2} />
            </div>
            {feedback ? (
              <p
                className={cn(
                  'rounded-lg border px-4 py-3 text-sm sm:col-span-2',
                  feedback.tone === 'success'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                )}
              >
                {feedback.text}
              </p>
            ) : null}
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" disabled={saving} className="w-full sm:w-auto">
                {saving ? 'Submitting...' : 'Submit complaint'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="border-border/70 shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">My complaints</CardTitle>
          <CardDescription>Newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {complaints === null ? <p className="py-6 text-center text-sm text-muted-foreground">Loading...</p> : null}
          {complaints?.length === 0 ? <p className="py-6 text-center text-sm text-muted-foreground">No complaints yet.</p> : null}
          <ul className="space-y-3">
            {complaints?.map((complaint) => (
              <li key={complaint.id} className="rounded-xl border border-border/70 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{complaint.productName}</span>
                  <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium', STATUS[complaint.status].style)}>{STATUS[complaint.status].label}</span>
                </div>
                <p className="mt-1 whitespace-pre-line">{complaint.problem}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {[
                    formatDate(complaint.createdAt),
                    `${complaint.endCustomerName} · ${complaint.endCustomerPhone}`,
                    complaint.serialNumber && `SL ${complaint.serialNumber}`,
                    complaint.guaranteeDate && `Guarantee ${formatDate(complaint.guaranteeDate)}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
