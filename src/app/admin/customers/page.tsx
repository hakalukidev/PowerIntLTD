"use client"

import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { BellRing, Check, Edit, Eye, FileSignature, ImageDown, ImagePlus, Handshake, MapPin, Phone, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react'

import { AdminShell } from '@/components/admin/AdminShell'
import { CommitmentApprovalBadge, CommitmentReviewActions } from '@/components/admin/credit-sheet/CommitmentApproval'
import { downloadDocumentJpg, downloadDocumentPdf } from '@/components/admin/credit-sheet/printSheet'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { DateInput, DateRangeInput } from '@/components/ui/date-input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { deleteCloudinaryImage, uploadImageToCloudinary } from '@/lib/cloudinary'
import { openingDueEntryId } from '@/lib/erp/ledger'
import { useERP } from '@/lib/erp/provider'
import { lineItems } from '@/lib/erp/replacementLinks'
import type { CustomerCommitment, CustomerInput, CustomerRecord, DocumentPhoto } from '@/lib/erp/types'
import { useZoneAccess } from '@/lib/erp/useZoneAccess'
import { groupRemindersByDate, localToday, pendingCommitmentReminders } from '@/lib/erp/commitmentReminders'
import { customerZoneId, subZoneKey, subZoneKeyFor, UNASSIGNED_ZONE_ID, UNASSIGNED_ZONE_NAME, zoneSubZones } from '@/lib/erp/zones'
import {
  escapeHtml,
  formatCurrency,
  formatDate,
  formatDealerBalance,
  formatTableAmount,
  getReadableOrderState,
  isCommitmentApproved,
  isOrderCancelled,
  isZoneInCharge,
  partyCode,
  receivableOf,
  toArray,
} from '@/lib/erp/utils'

const CUSTOMER_DOCUMENT_FOLDER = 'customers'

type DocumentKey = 'signature' | 'dealerPhoto' | 'bankDocument' | 'nidCopy' | 'tradeLicenseCopy' | 'passportPhoto'

type CustomerFormState = {
  name: string
  company: string
  phone: string
  email: string
  location: string
  /** The "Opening due" ledger line. */
  openingDue: string
  nid: string
  tradeLicenseNo: string
  nomineeName: string
  nomineeNid: string
  /** The dealer's sub-zone, one of its zone's sub-zones. Older dealers have a thana here. */
  thana: string
  district: string
  zoneId: string
  chequeNumber: string
  bankName: string
  branchName: string
  nidCopyUrl: string
  nidCopyPublicId: string
  tradeLicenseCopyUrl: string
  tradeLicenseCopyPublicId: string
  passportPhotoUrl: string
  passportPhotoPublicId: string
  bankDocumentUrl: string
  bankDocumentPublicId: string
  dealerPhotoUrl: string
  dealerPhotoPublicId: string
  signatureUrl: string
  signaturePublicId: string
}

const DOCUMENT_KEYS: DocumentKey[] = ['signature', 'dealerPhoto', 'bankDocument', 'nidCopy', 'tradeLicenseCopy', 'passportPhoto']

/** A photo already saved (`url` + `publicId`) or picked and waiting to upload (`file`, with a local preview `url`). */
type DocumentPhotoItem = DocumentPhoto & { file: File | null }

type DocumentUploadState = {
  photos: DocumentPhotoItem[]
  /** Saved photos taken off the form, deleted from storage once the dealer is saved. */
  removedIds: string[]
}

function emptyDocumentUploads(): Record<DocumentKey, DocumentUploadState> {
  return Object.fromEntries(DOCUMENT_KEYS.map((key) => [key, { photos: [], removedIds: [] }])) as Record<DocumentKey, DocumentUploadState>
}

/** The photos a saved dealer has for each document: the main one first, then the extras. */
function documentUploadsFromCustomer(customer: CustomerRecord): Record<DocumentKey, DocumentUploadState> {
  return Object.fromEntries(
    DOCUMENT_KEYS.map((key) => {
      const main: DocumentPhoto[] = customer[`${key}Url`] ? [{ url: customer[`${key}Url`], publicId: customer[`${key}PublicId`] }] : []
      const photos = [...main, ...(customer.extraPhotos?.[key] ?? [])].map((photo) => ({ ...photo, file: null }))
      return [key, { photos, removedIds: [] }]
    })
  ) as Record<DocumentKey, DocumentUploadState>
}

const documentFieldLabels: Record<DocumentKey, { title: string; helper: string }> = {
  nidCopy: { title: 'NID copy', helper: 'National ID card copy' },
  tradeLicenseCopy: { title: 'Trade license copy', helper: 'Trade license copy' },
  passportPhoto: { title: 'Passport size photo', helper: '1 copy passport size photo' },
  bankDocument: { title: 'Bank cheque / document', helper: 'Photo of signed cheque or bank document' },
  dealerPhoto: { title: 'Dealer photo', helper: 'Photo of the dealer who filled up the form' },
  signature: { title: 'Upload signature', helper: 'Photo or scan of the dealer signature' },
}

const emptyCustomerForm: CustomerFormState = {
  name: '',
  company: '',
  phone: '',
  email: '',
  location: '',
  openingDue: '0',
  nid: '',
  tradeLicenseNo: '',
  nomineeName: '',
  nomineeNid: '',
  thana: '',
  district: '',
  zoneId: '',
  chequeNumber: '',
  bankName: '',
  branchName: '',
  nidCopyUrl: '',
  nidCopyPublicId: '',
  tradeLicenseCopyUrl: '',
  tradeLicenseCopyPublicId: '',
  passportPhotoUrl: '',
  passportPhotoPublicId: '',
  bankDocumentUrl: '',
  bankDocumentPublicId: '',
  dealerPhotoUrl: '',
  dealerPhotoPublicId: '',
  signatureUrl: '',
  signaturePublicId: '',
}

function formFromCustomer(customer: CustomerRecord, openingDue = 0): CustomerFormState {
  return {
    name: customer.name,
    company: customer.company,
    phone: customer.phone,
    email: customer.email,
    location: customer.location,
    openingDue: String(openingDue),
    nid: customer.nid,
    tradeLicenseNo: customer.tradeLicenseNo,
    nomineeName: customer.nomineeName,
    nomineeNid: customer.nomineeNid,
    thana: customer.thana,
    district: customer.district,
    zoneId: customer.zoneId ?? '',
    chequeNumber: customer.chequeNumber,
    bankName: customer.bankName,
    branchName: customer.branchName,
    nidCopyUrl: customer.nidCopyUrl,
    nidCopyPublicId: customer.nidCopyPublicId,
    tradeLicenseCopyUrl: customer.tradeLicenseCopyUrl,
    tradeLicenseCopyPublicId: customer.tradeLicenseCopyPublicId,
    passportPhotoUrl: customer.passportPhotoUrl,
    passportPhotoPublicId: customer.passportPhotoPublicId,
    bankDocumentUrl: customer.bankDocumentUrl,
    bankDocumentPublicId: customer.bankDocumentPublicId,
    dealerPhotoUrl: customer.dealerPhotoUrl,
    dealerPhotoPublicId: customer.dealerPhotoPublicId,
    signatureUrl: customer.signatureUrl,
    signaturePublicId: customer.signaturePublicId,
  }
}

/** A dealer name made safe for a file name, keeping Bangla letters. */
function dealerFileSlug(name: string) {
  return name.trim().replace(/[^\w\u0980-\u09FF]+/g, '-').replace(/^-+|-+$/g, '') || 'dealer'
}

function customerInitials(name: string) {
  return name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

function sortedCommitments(customer: CustomerRecord): CustomerCommitment[] {
  return Object.values(customer.commitments ?? {}).sort((left, right) => {
    if (left.status !== right.status) return left.status === 'pending' ? -1 : 1
    return right.createdAt.localeCompare(left.createdAt)
  })
}

function latestDate(dates: string[]) {
  return dates.reduce((latest, date) => (date > latest ? date : latest), '')
}

const plural = (count: number, word: string, words = `${word}s`) => `${count} ${count === 1 ? word : words}`

/** A table cell's main figure with a short summary line and the date of the latest transaction under it. */
function CellWithDetails({ value, details, last, align = 'left' }: { value: ReactNode; details: string; last: string; align?: 'left' | 'right' }) {
  return (
    <div className={align === 'right' ? 'text-right' : undefined}>
      <div className="font-medium tabular-nums">{value}</div>
      <p className="mt-0.5 whitespace-nowrap text-[11px] text-muted-foreground">{details}</p>
      <p className="whitespace-nowrap text-[11px] text-muted-foreground">{last ? `Last ${formatDate(last)}` : 'No transaction yet'}</p>
    </div>
  )
}

function withFallbackOption(options: string[], current: string): string[] {
  return current && !options.includes(current) ? [current, ...options] : options
}

export default function CustomersPage() {
  const { data, currentUser, saveCustomer, deleteCustomer, saveCustomerCommitment, deleteCustomerCommitment, changesNeedApproval, hasPermission } =
    useERP()
  const canCreate = hasPermission('customers.create')
  const canEdit = hasPermission('customers.edit')
  // A zone in charge cannot change client data, but may add a commitment; it then goes to the Authorizer and the Chairman.
  const zoneInCharge = useMemo(() => isZoneInCharge(currentUser, toArray(data?.zones)), [currentUser, data?.zones])
  const canAddCommitment = canCreate || zoneInCharge
  const canDelete = hasPermission('customers.delete')
  const openingDueOf = (customerId: string) => data?.creditLedgerEntries[openingDueEntryId(customerId)]?.credit ?? 0
  const currency = data?.settings.currency
  // Zone managers and zone-limited roles only see the dealers of their zones.
  const { zones, zoneOptions, visibleZoneIds, customers } = useZoneAccess()
  const orders = useMemo(() => toArray(data?.orders), [data?.orders])
  const [query, setQuery] = useState('')
  const [reminderOnly, setReminderOnly] = useState(false)
  // The notification bell links here with ?reminders=1 to open the date-wise commitment reminders.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('reminders') === '1') setReminderOnly(true)
  }, [])
  const commitmentReminderGroups = useMemo(() => groupRemindersByDate(pendingCommitmentReminders(customers)), [customers])
  const [filterZone, setFilterZone] = useState('all')
  const [filterSubZone, setFilterSubZone] = useState('all')
  const [priceMin, setPriceMin] = useState('')
  const [priceMax, setPriceMax] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingCustomer, setEditingCustomer] = useState<CustomerRecord | null>(null)
  const [viewingCustomerId, setViewingCustomerId] = useState<string | null>(null)
  const viewingCustomer = viewingCustomerId ? (data?.customers[viewingCustomerId] ?? null) : null
  const [commitmentsOnly, setCommitmentsOnly] = useState(false)
  const [commitmentNote, setCommitmentNote] = useState('')
  const [commitmentDueDate, setCommitmentDueDate] = useState('')
  const [commitmentBusy, setCommitmentBusy] = useState(false)
  const [commitmentError, setCommitmentError] = useState<string | null>(null)
  const [customerForm, setCustomerForm] = useState<CustomerFormState>(emptyCustomerForm)
  const [documentUploads, setDocumentUploads] = useState<Record<DocumentKey, DocumentUploadState>>(emptyDocumentUploads)
  const [isSaving, setIsSaving] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [pdfError, setPdfError] = useState<string | null>(null)
  const [isExportingImage, setIsExportingImage] = useState(false)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const [detailsExportError, setDetailsExportError] = useState<string | null>(null)

  // Sub-zones of the zone picked on the form, keeping an older dealer's thana selectable.
  const subZoneOptions = useMemo(
    () => withFallbackOption(zoneSubZones(zones.find((zone) => zone.id === customerForm.zoneId)), customerForm.thana),
    [zones, customerForm.zoneId, customerForm.thana]
  )

  // Sub-zones to filter by: the chosen zone's, or every visible zone's (named with their zone).
  const filterSubZoneOptions = useMemo(() => {
    const shownZones = filterZone === 'all' ? zoneOptions : zoneOptions.filter((zone) => zone.id === filterZone)
    return shownZones.flatMap((zone) =>
      zoneSubZones(zone).map((name) => ({
        key: subZoneKeyFor(zone.id, name),
        label: filterZone === 'all' ? `${name} (${zone.name})` : name,
      }))
    )
  }, [filterZone, zoneOptions])

  const creditEntries = useMemo(() => Object.values(data?.creditLedgerEntries ?? {}), [data?.creditLedgerEntries])

  // Approved replacements per dealer: pieces given to them, and faulty pieces they returned (Replacement Return),
  // with how many records and the latest one's date.
  const replacementTotals = useMemo(() => {
    type Tally = { pieces: number; records: number; last: string }
    const add = (map: Map<string, Tally>, customerId: string, pieces: number, date: string) => {
      const tally = map.get(customerId) ?? { pieces: 0, records: 0, last: '' }
      map.set(customerId, { pieces: tally.pieces + pieces, records: tally.records + 1, last: date > tally.last ? date : tally.last })
    }
    // Every product line counts, so a return of several products adds all their pieces.
    const piecesOf = (record: Parameters<typeof lineItems>[0]) => lineItems(record).reduce((sum, line) => sum + line.quantity, 0)
    const given = new Map<string, Tally>()
    const received = new Map<string, Tally>()
    toArray(data?.replacements).forEach((record) => {
      if (record.status === 'approved') add(given, record.customerId, piecesOf(record), record.createdAt)
    })
    toArray(data?.replacementReturns).forEach((record) => {
      if (record.status === 'approved') add(received, record.customerId, piecesOf(record), record.date || record.createdAt)
    })
    return { given, received }
  }, [data?.replacements, data?.replacementReturns])

  const customerRows = useMemo(() => {
    return customers
      .map((customer) => {
        const allOrders = orders.filter((order) => order.customerId === customer.id)
        // Cancelled orders are no purchase; the dealer still has orders on record.
        const customerOrders = allOrders.filter((order) => !isOrderCancelled(data?.settings, order))
        const purchaseTotal = customerOrders.reduce((sum, order) => sum + order.total, 0)
        const lastOrder = [...customerOrders].sort((left, right) => right.createdAt.localeCompare(left.createdAt))[0]
        // Money the dealer has paid: payments on orders (a cancelled order's payment stays as an
        // advance) plus hand-written payment lines on their ledger.
        const paymentEntries = (creditEntries ?? []).filter((entry) => entry.customerId === customer.id && !entry.kind && entry.debit > 0)
        const paidOrders = allOrders.filter((order) => order.paid > 0)
        const paidTotal =
          paidOrders.reduce((sum, order) => sum + order.paid, 0) + paymentEntries.reduce((sum, entry) => sum + entry.debit, 0)
        const paymentDates = [...paidOrders.map((order) => order.createdAt), ...paymentEntries.map((entry) => entry.date || entry.createdAt)]
        const lastPaymentAt = latestDate(paymentDates)
        // Anything that moved the dealer's balance: orders, payments and other ledger lines.
        const lastTransactionAt = latestDate([
          ...allOrders.map((order) => order.createdAt),
          ...(creditEntries ?? []).filter((entry) => entry.customerId === customer.id).map((entry) => entry.date || entry.createdAt),
        ])
        const given = replacementTotals.given.get(customer.id)
        const received = replacementTotals.received.get(customer.id)

        return {
          customer,
          orderCount: customerOrders.length,
          purchaseTotal,
          paidTotal,
          dueTotal: customerOrders.reduce((sum, order) => sum + order.due, 0),
          lastPurchaseDate: lastOrder?.createdAt ?? customer.updatedAt,
          lastOrderAt: lastOrder?.createdAt ?? '',
          paymentCount: paymentDates.length,
          lastPaymentAt,
          unpaidBillCount: customerOrders.filter((order) => order.due > 0).length,
          lastTransactionAt,
          hasOrders: allOrders.length > 0,
          replacementGiven: given?.pieces ?? 0,
          replacementGivenRecords: given?.records ?? 0,
          replacementGivenAt: given?.last ?? '',
          replacementReceived: received?.pieces ?? 0,
          replacementReceivedRecords: received?.records ?? 0,
          replacementReceivedAt: received?.last ?? '',
        }
      })
      .sort((left, right) => right.purchaseTotal - left.purchaseTotal)
  }, [customers, orders, creditEntries, data?.settings, replacementTotals])

  const filteredRows = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    const minPrice = priceMin.trim() ? Number(priceMin) : null
    const maxPrice = priceMax.trim() ? Number(priceMax) : null
    const from = dateFrom ? new Date(dateFrom) : null
    const to = dateTo ? new Date(dateTo) : null
    if (to) to.setHours(23, 59, 59, 999)

    return customerRows.filter(({ customer, hasOrders, purchaseTotal }) => {
      const matchesSearch =
        !normalizedQuery ||
        [partyCode(customer), customer.name, customer.company, customer.phone, customer.location]
          .join(' ')
          .toLowerCase()
          .includes(normalizedQuery)
      const matchesReminder =
        !reminderOnly ||
        (customer.reminderCustomer && !hasOrders) ||
        Object.values(customer.commitments ?? {}).some((item) => item.status === 'pending' && isCommitmentApproved(item))
      const matchesZone = filterZone === 'all' || customerZoneId(customer, zones) === filterZone
      const matchesSubZone = filterSubZone === 'all' || subZoneKey(customer, zones) === filterSubZone
      const matchesMinPrice = minPrice === null || Number.isNaN(minPrice) || purchaseTotal >= minPrice
      const matchesMaxPrice = maxPrice === null || Number.isNaN(maxPrice) || purchaseTotal <= maxPrice
      const joinedDate = new Date(customer.createdAt)
      const matchesFrom = !from || joinedDate >= from
      const matchesTo = !to || joinedDate <= to

      return (
        matchesSearch &&
        matchesReminder &&
        matchesZone &&
        matchesSubZone &&
        matchesMinPrice &&
        matchesMaxPrice &&
        matchesFrom &&
        matchesTo
      )
    })
  }, [
    customerRows,
    query,
    reminderOnly,
    filterZone,
    zones,
    filterSubZone,
    priceMin,
    priceMax,
    dateFrom,
    dateTo,
  ])

  const metrics = useMemo(() => {
    return {
      totalCustomers: customers.length,
      purchaseTotal: customerRows.reduce((sum, row) => sum + row.purchaseTotal, 0),
      dueTotal: customers.reduce((sum, customer) => sum + receivableOf(customer.due), 0),
    }
  }, [customerRows, customers])

  function openCreateDialog() {
    setEditingCustomer(null)
    // A zone-limited user's new dealer goes into their zone, or it would vanish from their list.
    setCustomerForm(visibleZoneIds ? { ...emptyCustomerForm, zoneId: zoneOptions[0]?.id ?? '' } : emptyCustomerForm)
    setDocumentUploads(emptyDocumentUploads())
    setFeedback(null)
    setPdfError(null)
    setDialogOpen(true)
  }

  function openEditDialog(customer: CustomerRecord) {
    setEditingCustomer(customer)
    const form = formFromCustomer(customer, openingDueOf(customer.id))
    // Show the zone the dealer is actually in, even when it came from their sub-zone rather than being picked.
    const resolvedZoneId = customerZoneId(customer, zones)
    setCustomerForm(!form.zoneId && resolvedZoneId !== UNASSIGNED_ZONE_ID ? { ...form, zoneId: resolvedZoneId } : form)
    setDocumentUploads(documentUploadsFromCustomer(customer))
    setFeedback(null)
    setPdfError(null)
    setDialogOpen(true)
  }

  function handleDocumentFileChange(key: DocumentKey, event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? [])
    // Lets the same file be picked again after it was removed.
    event.target.value = ''
    if (!files.length) return

    const added = files.map((file) => ({ url: URL.createObjectURL(file), publicId: '', file }))
    setDocumentUploads((current) => {
      const upload = current[key]
      // The signature holds one image, so a new one replaces it.
      if (key === 'signature') {
        const replacedIds = upload.photos.map((photo) => photo.publicId).filter(Boolean)
        return { ...current, [key]: { photos: added.slice(0, 1), removedIds: [...upload.removedIds, ...replacedIds] } }
      }
      return { ...current, [key]: { ...upload, photos: [...upload.photos, ...added] } }
    })
  }

  function handleRemoveDocument(key: DocumentKey, index: number) {
    setDocumentUploads((current) => {
      const upload = current[key]
      const removed = upload.photos[index]
      if (!removed) return current
      return {
        ...current,
        [key]: {
          photos: upload.photos.filter((_, photoIndex) => photoIndex !== index),
          removedIds: removed.publicId ? [...upload.removedIds, removed.publicId] : upload.removedIds,
        },
      }
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback(null)
    if (visibleZoneIds && !customerForm.zoneId) {
      setFeedback('Choose one of your zones for this dealer.')
      return
    }
    setIsSaving(true)

    try {
      const uploadedFields: Partial<CustomerFormState> = {}
      const extraPhotos: Record<string, DocumentPhoto[]> = {}
      const deletions: string[] = []

      for (const key of DOCUMENT_KEYS) {
        const upload = documentUploads[key]
        const photos: DocumentPhoto[] = []
        for (const photo of upload.photos) {
          if (photo.file) {
            const result = await uploadImageToCloudinary(photo.file, CUSTOMER_DOCUMENT_FOLDER)
            photos.push({ url: result.imageUrl, publicId: result.imagePublicId })
          } else {
            photos.push({ url: photo.url, publicId: photo.publicId })
          }
        }
        // The first photo stays in the document's own field; the rest are extras.
        uploadedFields[`${key}Url`] = photos[0]?.url ?? ''
        uploadedFields[`${key}PublicId`] = photos[0]?.publicId ?? ''
        if (photos.length > 1) extraPhotos[key] = photos.slice(1)
        deletions.push(...upload.removedIds)
      }

      const finalForm = { ...customerForm, ...uploadedFields }

      const input: CustomerInput = {
        name: finalForm.name,
        company: finalForm.company,
        phone: finalForm.phone,
        email: finalForm.email,
        location: finalForm.location,
        openingDue: Number(finalForm.openingDue) || 0,
        nid: finalForm.nid,
        tradeLicenseNo: finalForm.tradeLicenseNo,
        nomineeName: finalForm.nomineeName,
        nomineeNid: finalForm.nomineeNid,
        thana: finalForm.thana,
        district: finalForm.district,
        zoneId: finalForm.zoneId,
        chequeNumber: finalForm.chequeNumber,
        bankName: finalForm.bankName,
        branchName: finalForm.branchName,
        nidCopyUrl: finalForm.nidCopyUrl,
        nidCopyPublicId: finalForm.nidCopyPublicId,
        tradeLicenseCopyUrl: finalForm.tradeLicenseCopyUrl,
        tradeLicenseCopyPublicId: finalForm.tradeLicenseCopyPublicId,
        passportPhotoUrl: finalForm.passportPhotoUrl,
        passportPhotoPublicId: finalForm.passportPhotoPublicId,
        bankDocumentUrl: finalForm.bankDocumentUrl,
        bankDocumentPublicId: finalForm.bankDocumentPublicId,
        dealerPhotoUrl: finalForm.dealerPhotoUrl,
        dealerPhotoPublicId: finalForm.dealerPhotoPublicId,
        signatureUrl: finalForm.signatureUrl,
        signaturePublicId: finalForm.signaturePublicId,
        extraPhotos,
      }

      await saveCustomer(input, editingCustomer?.id)

      // A change waiting for approval still needs the files the dealer has now.
      if (!changesNeedApproval) {
        await Promise.all(deletions.map((publicId) => deleteCloudinaryImage(publicId).catch(() => undefined)))
      }

      setDialogOpen(false)
      setCustomerForm(emptyCustomerForm)
      setDocumentUploads(emptyDocumentUploads())
      setEditingCustomer(null)
      setFeedback(
        changesNeedApproval
          ? `${editingCustomer ? 'Dealer changes' : 'New dealer'} sent for approval (Authorizer, then Chairman).`
          : editingCustomer
            ? 'Dealer details updated.'
            : 'New dealer added.'
      )
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to save dealer.')
    } finally {
      setIsSaving(false)
    }
  }

  async function handleDelete(customer: CustomerRecord) {
    setFeedback(null)

    try {
      await deleteCustomer(customer.id)
      setFeedback(
        changesNeedApproval ? `Deleting ${customer.name} was sent for approval (Authorizer, then Chairman).` : `${customer.name} removed from dealer list.`
      )
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to delete dealer.')
    }
  }

  function renderDocumentUpload(key: DocumentKey) {
    const { title, helper } = documentFieldLabels[key]
    const { photos } = documentUploads[key]
    const isSignature = key === 'signature'

    return (
      <div key={key} className="space-y-2">
        <p className="text-sm font-medium text-foreground">
          {title}
          {!isSignature ? <span className="font-normal text-muted-foreground"> (multiple photos)</span> : null}
        </p>
        <p className="text-xs text-muted-foreground">{helper}</p>
        <div className="flex flex-wrap gap-2">
          {photos.map((photo, index) => (
            <div key={photo.url} className="relative">
              <img
                src={photo.url}
                alt={`${title} ${index + 1}`}
                className={`h-20 rounded-xl border border-border/70 ${isSignature ? 'w-48 bg-white object-contain' : 'w-20 object-cover'}`}
              />
              <button
                type="button"
                aria-label={`Remove ${title} ${index + 1}`}
                className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-background text-muted-foreground shadow-sm hover:text-destructive"
                onClick={() => handleRemoveDocument(key, index)}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          <label
            className={`flex h-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-muted/30 px-2 text-center text-xs text-muted-foreground transition hover:border-primary hover:text-primary focus-within:border-primary ${isSignature && photos.length ? 'w-24' : 'w-20'}`}
          >
            <ImagePlus className="h-5 w-5" />
            <span>{isSignature ? (photos.length ? 'Replace' : 'Add') : photos.length ? 'Add more' : 'Add photos'}</span>
            <input
              type="file"
              accept="image/*"
              multiple={!isSignature}
              className="sr-only"
              onChange={(event) => handleDocumentFileChange(key, event)}
            />
          </label>
        </div>
        {!isSignature && photos.length ? (
          <p className="text-xs text-muted-foreground">
            {photos.length} photo{photos.length > 1 ? 's' : ''} added
          </p>
        ) : null}
      </div>
    )
  }

  function openDetailsDialog(customerId: string, onlyCommitments = false) {
    setViewingCustomerId(customerId)
    setCommitmentsOnly(onlyCommitments)
    setDetailsExportError(null)
    setCommitmentNote('')
    setCommitmentDueDate('')
    setCommitmentError(null)
  }

  async function runCommitmentAction(action: () => Promise<void>) {
    setCommitmentError(null)
    setCommitmentBusy(true)
    try {
      await action()
    } catch (reason) {
      setCommitmentError(reason instanceof Error ? reason.message : 'Unable to update commitment.')
    } finally {
      setCommitmentBusy(false)
    }
  }

  function handleAddCommitment(customerId: string) {
    void runCommitmentAction(async () => {
      await saveCustomerCommitment(customerId, { note: commitmentNote, dueDate: commitmentDueDate })
      setCommitmentNote('')
      setCommitmentDueDate('')
    })
  }

  /** The pending commitments of every visible dealer, date-wise, so none is missed on its day. */
  function renderCommitmentReminders() {
    const today = localToday()
    const whenLabel = { overdue: 'Overdue', today: 'Today', upcoming: 'Upcoming', no_date: 'No due date' } as const
    const whenClass = {
      overdue: 'bg-red-500/15 text-red-700 hover:bg-red-500/15 dark:text-red-300',
      today: 'bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300',
      upcoming: 'bg-sky-500/15 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300',
      no_date: 'bg-muted text-muted-foreground hover:bg-muted',
    } as const

    return (
      <div className="mb-4 space-y-3 rounded-2xl border border-border/70 p-3 sm:p-4">
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold">
            <BellRing className="h-4 w-4" />
            Commitment reminders
          </p>
          <p className="mt-1 text-xs text-muted-foreground">Pending commitments by due date, today {formatDate(today)}.</p>
        </div>
        {commitmentError ? <p className="text-sm text-destructive">{commitmentError}</p> : null}
        {commitmentReminderGroups.length ? (
          commitmentReminderGroups.map((group) => (
            <div key={group.date || 'no-date'} className="space-y-2">
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {group.date ? formatDate(group.date) : 'No due date'}
                </p>
                <Badge className={whenClass[group.when]}>{whenLabel[group.when]}</Badge>
              </div>
              {group.items.map(({ customer, commitment }) => (
                <div key={commitment.id} className="flex items-start gap-3 rounded-xl border border-border/70 p-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-medium">
                      {customer.name}{' '}
                      <span className="font-mono text-xs font-normal text-muted-foreground">{partyCode(customer)}</span>
                    </p>
                    <p className="whitespace-pre-wrap break-words text-sm">{commitment.note}</p>
                    <p className="text-xs text-muted-foreground">
                      {customer.phone ? `${customer.phone} · ` : ''}Added {formatDate(commitment.createdAt)}
                      {commitment.createdBy ? ` by ${commitment.createdBy}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    {canEdit ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        disabled={commitmentBusy}
                        onClick={() =>
                          void runCommitmentAction(() =>
                            saveCustomerCommitment(customer.id, { note: commitment.note, status: 'fulfilled' }, commitment.id)
                          )
                        }
                        aria-label="Mark as fulfilled"
                        title="Mark as fulfilled"
                      >
                        <Check className="h-4 w-4" />
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => openDetailsDialog(customer.id, true)}
                      aria-label={`View ${customer.name}'s commitments`}
                      title="View commitments"
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ))
        ) : (
          <p className="text-sm text-muted-foreground">No pending commitments.</p>
        )}
      </div>
    )
  }

  function renderCommitments(customer: CustomerRecord) {
    const commitments = sortedCommitments(customer)
    const today = new Date().toISOString().slice(0, 10)

    return (
      <div className="space-y-3 rounded-2xl border border-border/70 p-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Extra commitments</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Record any extra promise made to this client (gift, discount, free delivery, service, etc.).
          </p>
        </div>

        {commitments.length ? (
          <div className="space-y-2">
            {commitments.map((commitment) => {
              const approved = isCommitmentApproved(commitment)
              const fulfilled = commitment.status === 'fulfilled'
              const overdue = approved && !fulfilled && Boolean(commitment.dueDate) && commitment.dueDate < today
              return (
                <div
                  key={commitment.id}
                  className={`flex items-start gap-3 rounded-xl border p-3 ${fulfilled ? 'border-border/50 bg-muted/30' : 'border-border/70'}`}
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className={`whitespace-pre-wrap break-words text-sm ${fulfilled ? 'text-muted-foreground line-through' : ''}`}>
                      {commitment.note}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      {!approved ? (
                        <CommitmentApprovalBadge commitment={commitment} />
                      ) : fulfilled ? (
                        <Badge className="bg-emerald-500/15 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300">Fulfilled</Badge>
                      ) : overdue ? (
                        <Badge className="bg-red-500/15 text-red-700 hover:bg-red-500/15 dark:text-red-300">Overdue</Badge>
                      ) : (
                        <Badge className="bg-amber-500/15 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300">Pending</Badge>
                      )}
                      {commitment.dueDate ? <span>Due {formatDate(commitment.dueDate)}</span> : null}
                      <span>
                        · Added {formatDate(commitment.createdAt)}
                        {commitment.createdBy ? ` by ${commitment.createdBy}` : ''}
                      </span>
                    </div>
                  </div>
                  <CommitmentReviewActions customerId={customer.id} commitment={commitment} onError={setCommitmentError} />
                  {canEdit && approved ? (
                  <div className="flex shrink-0 gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8"
                      disabled={commitmentBusy}
                      onClick={() =>
                        void runCommitmentAction(() =>
                          saveCustomerCommitment(
                            customer.id,
                            { note: commitment.note, status: fulfilled ? 'pending' : 'fulfilled' },
                            commitment.id
                          )
                        )
                      }
                      aria-label={fulfilled ? 'Mark as pending' : 'Mark as fulfilled'}
                      title={fulfilled ? 'Mark as pending' : 'Mark as fulfilled'}
                    >
                      {fulfilled ? <RotateCcw className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 text-destructive hover:text-destructive"
                      disabled={commitmentBusy}
                      onClick={() => void runCommitmentAction(() => deleteCustomerCommitment(customer.id, commitment.id))}
                      aria-label="Delete commitment"
                      title="Delete commitment"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                  ) : canEdit ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 shrink-0 text-destructive hover:text-destructive"
                      disabled={commitmentBusy}
                      onClick={() => void runCommitmentAction(() => deleteCustomerCommitment(customer.id, commitment.id))}
                      aria-label="Delete commitment"
                      title="Delete commitment"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              )
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No commitments recorded.</p>
        )}

        {canAddCommitment ? (
        <div className="space-y-2 rounded-xl bg-muted/30 p-3">
          {!canEdit ? (
            <p className="text-xs text-muted-foreground">Your commitment goes to the Authorizer, then to the Chairman for approval.</p>
          ) : null}
          <Textarea
            value={commitmentNote}
            onChange={(event) => setCommitmentNote(event.target.value)}
            placeholder="e.g. 2% extra discount on next order, free delivery until December"
            rows={2}
          />
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Due date (optional)</p>
              <DateInput
                value={commitmentDueDate}
                onChange={(value) => setCommitmentDueDate(value)}
                className="h-9 w-44"
              />
            </div>
            <Button
              type="button"
              size="sm"
              className="rounded-lg"
              disabled={commitmentBusy || !commitmentNote.trim()}
              onClick={() => handleAddCommitment(customer.id)}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Add commitment
            </Button>
          </div>
        </div>
        ) : null}
        {commitmentError ? <p className="text-xs text-destructive">{commitmentError}</p> : null}
      </div>
    )
  }

  function renderCustomerDetails(customer: CustomerRecord) {
    const customerOrders = orders
      .filter((order) => order.customerId === customer.id)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
    const countedCustomerOrders = customerOrders.filter((order) => !isOrderCancelled(data?.settings, order))
    const purchaseTotal = countedCustomerOrders.reduce((sum, order) => sum + order.total, 0)
    const paidTotal = countedCustomerOrders.reduce((sum, order) => sum + order.paid, 0)
    const photo = customer.dealerPhotoUrl || customer.passportPhotoUrl
    const address = [customer.location, customer.thana, customer.district]
      .filter(Boolean)
      .join(', ')

    const fields: [string, string][] = [
      ['Owner', customer.company],
      ['Mobile No', customer.phone],
      ['Email', customer.email],
      ['NID No', customer.nid],
      ['Trade License No', customer.tradeLicenseNo],
      ['Nominee name', customer.nomineeName],
      ['Nominee NID', customer.nomineeNid],
      ['Joined', formatDate(customer.createdAt)],
    ]
    const bankFields: [string, string][] = [
      ['Cheque number', customer.chequeNumber],
      ['Bank name', customer.bankName],
      ['Branch', customer.branchName],
    ]
    const savedPhotos = documentUploadsFromCustomer(customer)
    const documents: [string, string[]][] = (
      [
        ['Dealer photo', 'dealerPhoto'],
        ['Bank cheque / document', 'bankDocument'],
        ['NID copy', 'nidCopy'],
        ['Trade license copy', 'tradeLicenseCopy'],
        ['Passport size photo', 'passportPhoto'],
        ['Signature', 'signature'],
      ] as const
    ).map(([label, key]) => [label, savedPhotos[key].photos.map((photo) => photo.url)])

    const field = ([label, value]: [string, string]) => (
      <div key={label}>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="mt-0.5 break-words font-medium">{value || 'N/A'}</p>
      </div>
    )

    return (
      <div className="space-y-5">
        <DialogHeader>
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16 shrink-0 rounded-xl">
              {photo ? <AvatarImage src={photo} alt={customer.name} className="object-cover" /> : null}
              <AvatarFallback className="rounded-xl bg-muted text-lg text-muted-foreground">
                {customerInitials(customer.name)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 text-left">
              <DialogTitle className="truncate">{customer.name}</DialogTitle>
              <DialogDescription>{customer.company || 'Retail'}</DialogDescription>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Badge variant="outline" className="text-xs font-normal">
                  {customer.leadSource === 'facebook' ? 'From Facebook' : 'From Local Marketing'}
                </Badge>
                {customer.reminderCustomer && customerOrders.length === 0 ? (
                  <Badge className="bg-sky-500/15 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300">Reminder</Badge>
                ) : null}
              </div>
            </div>
          </div>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-4">
          {[
            ['Orders', customerOrders.length.toLocaleString('en-BD')],
            ['Purchase', formatCurrency(purchaseTotal, currency)],
            ['Debit', formatCurrency(paidTotal, currency)],
            ['Credit', formatDealerBalance(customer.due, currency)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-border/70 p-3">
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="mt-1 font-semibold">{value}</p>
            </div>
          ))}
        </div>

        {renderCommitments(customer)}

        <div className="space-y-3 rounded-2xl border border-border/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Dealer details</p>
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            {fields.map(field)}
            <div className="sm:col-span-2">{field(['Address', address])}</div>
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-border/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bank cheque</p>
          <div className="grid gap-3 text-sm sm:grid-cols-3">{bankFields.map(field)}</div>
        </div>

        <div className="space-y-3 rounded-2xl border border-border/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Documents</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {documents.map(([label, urls]) => (
              <div key={label} className="space-y-1.5">
                <p className="text-xs font-medium">
                  {label}
                  {urls.length > 1 ? <span className="text-muted-foreground"> ({urls.length})</span> : null}
                </p>
                {urls.length ? (
                  <div className={urls.length > 1 ? 'grid grid-cols-2 gap-1.5' : ''}>
                    {urls.map((url, index) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer" className="block">
                        <img
                          src={url}
                          alt={`${label} ${index + 1}`}
                          className={`${urls.length > 1 ? 'h-20' : 'h-28'} w-full rounded-xl border border-border/70 bg-muted/30 object-contain transition hover:opacity-80`}
                        />
                      </a>
                    ))}
                  </div>
                ) : (
                  <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-border/70 text-xs text-muted-foreground">
                    Not attached
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3 rounded-2xl border border-border/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recent orders</p>
          {customerOrders.length ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Bill</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Credit</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customerOrders.slice(0, 10).map((order) => (
                    <TableRow key={order.id}>
                      <TableCell className="font-medium">{order.billNumber}</TableCell>
                      <TableCell>{formatDate(order.createdAt)}</TableCell>
                      <TableCell>{getReadableOrderState(order, data?.settings)}</TableCell>
                      <TableCell className="text-right">{formatTableAmount(order.total, currency)}</TableCell>
                      <TableCell className="text-right">{formatTableAmount(order.due, currency)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No orders yet.</p>
          )}
        </div>

        {detailsExportError ? <p className="text-right text-xs text-destructive">{detailsExportError}</p> : null}
        <div className="flex flex-wrap justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            className="rounded-xl"
            onClick={() => void handleExportSavedCustomer(customer, 'pdf')}
            disabled={isExportingPdf}
          >
            <FileSignature className="mr-1.5 h-4 w-4" />
            {isExportingPdf ? 'Preparing PDF...' : 'PDF'}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="rounded-xl"
            onClick={() => void handleExportSavedCustomer(customer, 'jpg')}
            disabled={isExportingImage}
          >
            <ImageDown className="mr-1.5 h-4 w-4" />
            {isExportingImage ? 'Preparing JPG...' : 'JPG'}
          </Button>
          <Button type="button" variant="outline" className="rounded-xl" onClick={() => setViewingCustomerId(null)}>
            Close
          </Button>
          {canEdit ? (
            <Button
              type="button"
              className="rounded-xl"
              onClick={() => {
                setViewingCustomerId(null)
                openEditDialog(customer)
              }}
            >
              <Edit className="mr-1.5 h-4 w-4" />
              Edit
            </Button>
          ) : null}
        </div>
      </div>
    )
  }

  function buildCustomerAgreementHtml(
    form: CustomerFormState,
    uploads: Record<DocumentKey, DocumentUploadState>,
    autoPrint = true
  ) {
    const origin = window.location.origin
    const companyName = data?.settings.companyName ?? 'Power International BD'
    const signatureSrc = uploads.signature.photos[0]?.url ?? ''
    // A dotted blank like the paper form's, filled in with whatever the dealer form already has.
    const blank = (value: string, size: 'sm' | 'md' | 'lg' | 'inline' = 'md') =>
      `<span class="fill ${size}">${escapeHtml(value.trim())}</span>`
    const documentRow = (label: string, key: DocumentKey) => {
      const sources = uploads[key].photos.map((photo) => photo.url)
      return `
        <div class="document">
          <h3>${escapeHtml(label)}</h3>
          ${
            sources.length
              ? `<div class="document-photos${sources.length > 1 ? ' multi' : ''}">${sources
                  .map((src, index) => `<img src="${src}" alt="${escapeHtml(`${label} ${index + 1}`)}" />`)
                  .join('')}</div>`
              : '<p class="missing">Not attached</p>'
          }
        </div>
      `
    }
    const attachmentKeys: DocumentKey[] = ['dealerPhoto', 'passportPhoto', 'bankDocument', 'nidCopy', 'tradeLicenseCopy']
    const hasAttachments = attachmentKeys.some((key) => uploads[key].photos.length > 0)

    // The header and footer carry the company's contact details exactly as on its printed dealer agreement.
    const header = `
      <header class="letterhead">
        <div class="brand">
          <img src="${origin}/power-logo.png" alt="${escapeHtml(companyName)}" />
          <p class="brand-bn">পাওয়ার ইন্টারন্যাশনাল বিডি</p>
        </div>
        <div class="office">
          <p class="office-title">CHUADANGA HEAD OFFICE:</p>
          <p class="office-line"><span class="dot"></span>Sadar, Chuadanga</p>
          <p class="office-title">HOTLINE:</p>
          <p class="hotline">01986-276705</p>
          <p class="office-line small">powerinternationalbd10@gmail.com</p>
        </div>
      </header>
      <div class="orange-rule"></div>
    `
    const footer = `
      <footer class="footer">
        <div class="depots">
          <p><strong>KHULNA DIVISION DEPOT :</strong><span>Monihar, Jashore</span></p>
          <p><strong>RAJSHAHI DIVISION DEPOT :</strong><span>Ishwardi, Pabna</span></p>
        </div>
        <div class="contacts">
          <p><span>01711-320939</span><span>Owner</span></p>
          <p><span>01309-831316</span><span>Managing Director</span></p>
          <p><span>01341-613073</span><span>Manager</span></p>
        </div>
      </footer>
    `

    return `
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>ডিলার নিয়োগ চুক্তিনামা - ${escapeHtml(form.name || 'Dealer')}</title>
          <style>
            * { box-sizing: border-box; }
            @page { size: A4; margin: 0; }
            html, body { margin: 0; padding: 0; }
            body { color: #111827; font-family: 'Noto Sans Bengali', Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .a4-page { background: #fff; display: flex; flex-direction: column; height: 1123px; overflow: hidden; page-break-after: always; position: relative; width: 794px; }
            .a4-page:last-child { page-break-after: auto; }
            .watermark { height: 440px; left: 50%; object-fit: contain; opacity: .07; pointer-events: none; position: absolute; top: 50%; transform: translate(-50%, -45%); width: 440px; }
            .letterhead { align-items: center; display: flex; justify-content: space-between; padding: 26px 40px 12px; position: relative; }
            .brand img { display: block; height: 88px; margin: -6px 0 -12px; object-fit: contain; }
            .brand-bn { color: #1d4f91; font-size: 18px; font-weight: 700; margin: 0 0 0 96px; }
            .office { border-left: 1.5px solid #9ca3af; padding-left: 14px; }
            .office p { margin: 0; }
            .office-title { font-family: Georgia, 'Times New Roman', serif; font-size: 12px; font-weight: 700; margin-top: 4px !important; }
            .office-line { align-items: center; display: flex; font-family: Georgia, serif; font-size: 12px; gap: 6px; }
            .office-line.small { font-size: 9.5px; }
            .dot { background: #f26b1d; border-radius: 50% 50% 50% 0; display: inline-block; height: 10px; transform: rotate(-45deg); width: 10px; }
            .hotline { font-family: Georgia, serif; font-size: 17px; font-weight: 700; }
            .orange-rule { background: #f26b1d; height: 7px; margin: 0 26px; }
            .content { flex: 1; font-size: 12.5px; line-height: 1.8; padding: 10px 46px 0; position: relative; }
            .title { color: #dc2626; font-size: 21px; font-weight: 700; margin: 4px 0 10px; text-align: center; }
            .intro { margin: 0 0 10px; text-align: center; }
            .subtitle { font-size: 14px; font-weight: 700; margin: 0 0 6px; text-align: center; text-decoration: underline; text-underline-offset: 4px; }
            .row { align-items: flex-end; display: flex; flex-wrap: wrap; gap: 0 6px; margin: 4px 0; }
            .row label { white-space: nowrap; }
            .fill { border-bottom: 1px dotted #111827; display: inline-block; flex: 1; font-weight: 600; min-height: 18px; min-width: 90px; padding: 0 4px; }
            .fill.sm { flex: .6; }
            .fill.lg { flex: 2; }
            .clause h2 { font-size: 13.5px; font-weight: 700; margin: 12px 0 2px; }
            .clause p { margin: 0; text-align: justify; }
            .clause .fill, .fill.inline { flex: none; min-width: 150px; }
            .clause.documents-clause p { text-align: left; }
            .signatures { display: grid; grid-template-columns: 1.7fr 1fr; margin-top: 26px; }
            .signatures h3 { font-size: 12.5px; font-weight: 700; margin: 0; text-align: center; text-decoration: underline; text-underline-offset: 4px; }
            .company-sign { border-right: 1.5px solid #9ca3af; display: flex; flex-direction: column; padding-right: 16px; }
            .sign-lines { display: flex; gap: 18px; justify-content: space-between; margin-top: auto; padding-top: 90px; }
            .sign-lines span { border-top: 2.5px solid #111827; flex: 1; font-family: Georgia, serif; font-size: 10.5px; font-weight: 700; padding-top: 3px; text-align: center; }
            .dealer-sign { padding-left: 18px; }
            .dealer-sign ul { list-style: disc; margin: 10px 0 0; padding-left: 18px; }
            .dealer-sign li { margin: 4px 0; }
            .dealer-sign li .row { margin: 0; }
            .dealer-sign img { display: block; height: 40px; object-fit: contain; }
            .footer { align-items: center; background: #1c1c1e; border-top: 4px solid #e8a33a; color: #fff; display: flex; font-family: Georgia, serif; gap: 22px; margin: 0 26px 18px; padding: 10px 18px; }
            .footer p { margin: 0; }
            .depots { border-right: 1.5px solid #e5e7eb; display: grid; gap: 6px; padding-right: 22px; }
            .depots strong { display: block; font-size: 11.5px; }
            .depots span { display: block; font-size: 10.5px; padding-left: 16px; }
            .contacts { display: grid; gap: 3px; }
            .contacts p { display: grid; font-size: 12px; gap: 18px; grid-template-columns: 110px auto; }
            .section-title { border-bottom: 1px solid #d1d5db; color: #1d4f91; font-size: 13px; letter-spacing: .04em; margin: 8px 0 0; padding-bottom: 5px; }
            .documents { display: grid; gap: 12px; grid-template-columns: repeat(3, 1fr); margin-top: 12px; }
            .document { border: 1px solid #e5e7eb; border-radius: 8px; padding: 8px; }
            .document h3 { color: #374151; font-size: 11px; margin: 0 0 6px; }
            .document img { background: #f9fafb; border-radius: 4px; display: block; height: 170px; object-fit: contain; width: 100%; }
            .document-photos.multi { display: grid; gap: 4px; grid-template-columns: 1fr 1fr; }
            .document-photos.multi img { height: 83px; }
            .document .missing { align-items: center; background: #f9fafb; border-radius: 4px; color: #9ca3af; display: flex; font-size: 11px; height: 170px; justify-content: center; margin: 0; }
            @media screen { body { background: #e5e7eb; } .a4-page { box-shadow: 0 2px 12px rgba(0,0,0,.15); margin: 24px auto; } }
            @media print { .a4-page { height: 297mm; width: 210mm; } }
          </style>
        </head>
        <body>
          <section class="a4-page">
            <img class="watermark" src="${origin}/power-icon.png" alt="" />
            ${header}
            <main class="content">
              <h1 class="title">ডিলার নিয়োগ চুক্তিনামা</h1>
              <p class="intro">এই চুক্তিনামাটি আজ ${blank('', 'inline')} ইং তারিখে উভয় পক্ষের মধ্যে স্বেচ্ছায় ও সজ্ঞানে সম্পাদিত হইল।</p>

              <p class="subtitle">ডিলারের বিবরণ:</p>
              <div class="row"><label>ডিলারের নাম:</label>${blank(form.name, 'lg')}<label>মালিক:</label>${blank(form.company)}</div>
              <div class="row"><label>এনআইডি নম্বর (NID No):</label>${blank(form.nid)}<label>ট্রেড লাইসেন্স নম্বর (Trade License No):</label>${blank(form.tradeLicenseNo)}</div>
              <div class="row"><label>মোবাইল নম্বর (Mobile No):</label>${blank(form.phone)}<label>নমিনীর নাম (Nominee Name):</label>${blank(form.nomineeName)}</div>
              <div class="row"><label>নমিনীর এনআইডি (Nominee NID):</label>${blank(form.nomineeNid)}<label>থানা:</label>${blank(form.thana, 'sm')}<label>জেলা:</label>${blank(form.district, 'sm')}</div>
              <div class="row"><label>ডিলার এরিয়া:</label>${blank(form.location, 'lg')}</div>

              <div class="clause">
                <h2>১. বাকিতে ব্যবসায়িক পদ্ধতি:</h2>
                <p>কোম্পানি ডিলারকে বাকিতে পণ্য সরবরাহ করিবে, তবে পূর্বের বকেয়া সম্পূর্ণ পরিশোধ না করা পর্যন্ত নতুন অর্ডার দেওয়া যাইবে না (বিশেষ অনুমতি ব্যতীত)। পণ্য নেওয়ার পর নির্ধারিত দিনের মধ্যে সমস্ত পাওনা অনুযায়ী কোম্পানির ব্যাংক অ্যাকাউন্টের মাধ্যমে পরিশোধ করিতে হইবে।</p>
              </div>
              <div class="clause documents-clause">
                <h2>২. Documents:</h2>
                <p>ব্যাংক হিসাবের একটি স্বাক্ষরকৃত ব্যাংক চেক (চেক নম্বর ${blank(form.chequeNumber)} ব্যাংক ${blank(form.bankName)} শাখা ${blank(form.branchName)}), জাতীয় পরিচয়পত্র ও ট্রেড লাইসেন্সের কপি এবং ১ কপি পাসপোর্ট সাইজের ছবি কোম্পানির নিকট জমা প্রদান করিতে হইবে।</p>
              </div>
              <div class="clause">
                <h2>৩. পণ্যের দাম ও বিক্রয়মূল্য:</h2>
                <p>ডিলারকে অবশ্যই নির্ধারিত সর্বোচ্চ খুচরা মূল্যে (MRP) পণ্য বিক্রয় করিতে হইবে এবং পণ্যের সঠিক সংরক্ষণ নিশ্চিত করিতে হইবে, তবে কোনো উৎপাদনজনিত ত্রুটি থাকিলে কোম্পানি ওয়ারেন্টি নীতি অনুযায়ী তাহা পরিবর্তন বা মেরামত করিয়া দিতে বাধ্য থাকিবে।</p>
              </div>
              <div class="clause">
                <h2>৪. বিরোধ নিষ্পত্তি:</h2>
                <p>চুক্তির কোনো শর্ত বা লেনদেন নিয়ে বিরোধ দেখা দিলে উভয় পক্ষ প্রথমে আলোচনার মাধ্যমে তাহা সমাধানের চেষ্টা করিবেন।</p>
              </div>
              <div class="clause">
                <h2>৫. চুক্তির মেয়াদ ও বাতিলকরণ:</h2>
                <p>এই চুক্তির মেয়াদ ১ (এক) বছর বলবৎ থাকিবে এবং উভয় পক্ষের সম্মতিতে তাহা নবায়নযোগ্য। চুক্তি বাতিল করিতে চাইলে কমপক্ষে ৩০ দিন পূর্বে জানাতে হইবে এবং বকেয়া পরিশোধ না করিলে কোম্পানি আইনি ব্যবস্থা গ্রহণ করিতে পারিবে।</p>
              </div>

              <div class="signatures">
                <div class="company-sign">
                  <h3>কোম্পানির পক্ষে স্বাক্ষর ও সীল</h3>
                  <div class="sign-lines">
                    <span>Signature of S.R</span>
                    <span>Signature of MD</span>
                    <span>Signature of Chairman</span>
                  </div>
                </div>
                <div class="dealer-sign">
                  <h3>স্বাক্ষর ও সীল</h3>
                  <ul>
                    <li><div class="row"><label>স্বাক্ষর:</label>${signatureSrc ? `<img src="${signatureSrc}" alt="Dealer signature" />` : blank('')}</div></li>
                    <li><div class="row"><label>নাম:</label>${blank(form.name)}</div></li>
                    <li>পদবি: অনুমোদিত ডিলার</li>
                    <li><div class="row"><label>তারিখ:</label>${blank('')}</div></li>
                  </ul>
                </div>
              </div>
            </main>
            ${footer}
          </section>
          ${
            hasAttachments
              ? `<section class="a4-page">
            ${header}
            <main class="content">
              <h2 class="section-title">সংযুক্ত কাগজপত্র (Attached documents) — ${escapeHtml(form.name || 'Dealer')}</h2>
              <div class="documents">
                ${documentRow('Dealer photo', 'dealerPhoto')}
                ${documentRow('Passport size photo', 'passportPhoto')}
                ${documentRow('Bank cheque / document', 'bankDocument')}
                ${documentRow('NID copy', 'nidCopy')}
                ${documentRow('Trade license copy', 'tradeLicenseCopy')}
              </div>
            </main>
            ${footer}
          </section>`
              : ''
          }
          ${
            autoPrint
              ? `<script>
            window.addEventListener('load', () => {
              window.focus();
              window.print();
            });
          </script>`
              : ''
          }
        </body>
      </html>
    `
  }

  // The agreement is signed by hand after printing, so the export only leaves a blank signature line.
  function canExportAgreement(): boolean {
    setPdfError(null)

    if (!customerForm.name.trim() || !customerForm.phone.trim()) {
      setPdfError('Fill in the dealer name and mobile number before generating the PDF or JPG.')
      return false
    }
    return true
  }

  // Saves the agreement as a PDF file directly, so no browser print header or footer ends up on it.
  async function downloadAgreementPdf(html: string, dealerName: string): Promise<string | null> {
    setIsExportingPdf(true)
    try {
      await downloadDocumentPdf(html, `dealer-form-${dealerFileSlug(dealerName)}.pdf`)
      return null
    } catch (reason) {
      return reason instanceof Error ? reason.message : 'Unable to create the PDF.'
    } finally {
      setIsExportingPdf(false)
    }
  }

  async function downloadAgreementJpg(html: string, dealerName: string) {
    await downloadDocumentJpg(html, `dealer-form-${dealerFileSlug(dealerName)}.jpg`)
  }

  async function handleDownloadJpg() {
    if (!canExportAgreement()) return

    setIsExportingImage(true)
    try {
      await downloadAgreementJpg(
        buildCustomerAgreementHtml(customerForm, documentUploads, false),
        customerForm.name
      )
    } catch (reason) {
      setPdfError(reason instanceof Error ? reason.message : 'Unable to create the JPG image.')
    } finally {
      setIsExportingImage(false)
    }
  }

  async function handleGeneratePdf() {
    if (!canExportAgreement()) return

    setPdfError(await downloadAgreementPdf(buildCustomerAgreementHtml(customerForm, documentUploads, false), customerForm.name))
  }

  async function handleExportSavedCustomer(customer: CustomerRecord, format: 'pdf' | 'jpg') {
    setDetailsExportError(null)
    const form = formFromCustomer(customer, openingDueOf(customer.id))
    const uploads = documentUploadsFromCustomer(customer)

    if (format === 'pdf') {
      setDetailsExportError(await downloadAgreementPdf(buildCustomerAgreementHtml(form, uploads, false), customer.name))
      return
    }

    setIsExportingImage(true)
    try {
      await downloadAgreementJpg(buildCustomerAgreementHtml(form, uploads, false), customer.name)
    } catch (reason) {
      setDetailsExportError(reason instanceof Error ? reason.message : 'Unable to create the JPG image.')
    } finally {
      setIsExportingImage(false)
    }
  }

  return (
    <AdminShell active="Dealers (CRM)">
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 [&>*:last-child]:col-span-2 sm:[&>*:last-child]:col-span-1">
          {[
            ['Dealers', metrics.totalCustomers.toLocaleString('en-BD'), 'Active CRM records'],
            ['Total purchase', formatCurrency(metrics.purchaseTotal, currency), 'From sales history'],
            ['Credit balance', metrics.dueTotal.toLocaleString('en-BD', { maximumFractionDigits: 0 }), 'Dealer ledger credit'],
          ].map(([label, value, note]) => (
            <Card key={label} className="border-border/70 shadow-sm">
              <CardContent className="p-4 sm:p-5">
                <p className="text-sm text-muted-foreground">{label}</p>
                <p className="mt-1.5 break-words text-lg font-semibold tracking-tight sm:mt-2 sm:text-2xl">{value}</p>
                <p className="mt-1 text-xs text-muted-foreground">{note}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        {feedback ? (
          <Card className="border-border/70 bg-primary/5 shadow-sm">
            <CardContent className="p-4 text-sm text-primary">{feedback}</CardContent>
          </Card>
        ) : null}

        <Card className="border-border/70 shadow-sm">
          <CardHeader className="gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <CardTitle>Dealer data table</CardTitle>
              <CardDescription>Search by name, phone, company, or location.</CardDescription>
            </div>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-[minmax(220px,1fr)_auto_auto]">
              <div className="relative col-span-2 xl:col-span-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="pl-9"
                  placeholder="Search by name or phone"
                />
              </div>
              <Button
                variant={reminderOnly ? 'default' : 'outline'}
                className="h-10 rounded-xl"
                onClick={() => setReminderOnly((current) => !current)}
              >
                <BellRing className="mr-2 h-4 w-4" />
                Reminder dealers
              </Button>
              {canCreate ? (
                <Button onClick={openCreateDialog} className="h-10 rounded-xl">
                  <Plus className="mr-2 h-4 w-4" />
                  Add dealer
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            <div className="mb-4 grid grid-cols-2 gap-3 rounded-2xl border border-border/70 p-3 sm:p-4 lg:grid-cols-4 xl:grid-cols-6">
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Zone</p>
                <Select
                  value={filterZone}
                  onValueChange={(value) => {
                    setFilterZone(value)
                    setFilterSubZone('all')
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="All zones" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All zones</SelectItem>
                    {zoneOptions.map((zone) => (
                      <SelectItem key={zone.id} value={zone.id}>
                        {zone.name}
                      </SelectItem>
                    ))}
                    {visibleZoneIds ? null : <SelectItem value={UNASSIGNED_ZONE_ID}>{UNASSIGNED_ZONE_NAME}</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Sub-zone</p>
                <Select value={filterSubZone} disabled={!filterSubZoneOptions.length} onValueChange={setFilterSubZone}>
                  <SelectTrigger>
                    <SelectValue placeholder="All sub-zones" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All sub-zones</SelectItem>
                    {filterSubZoneOptions.map((option) => (
                      <SelectItem key={option.key} value={option.key}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Min purchase</p>
                <Input
                  type="number"
                  min="0"
                  value={priceMin}
                  onChange={(event) => setPriceMin(event.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Max purchase</p>
                <Input
                  type="number"
                  min="0"
                  value={priceMax}
                  onChange={(event) => setPriceMax(event.target.value)}
                  placeholder="No limit"
                />
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Date range</p>
                <DateRangeInput
                  from={dateFrom}
                  to={dateTo}
                  onChange={(start, end) => {
                    setDateFrom(start)
                    setDateTo(end)
                  }}
                />
              </div>
            </div>
            {reminderOnly ? renderCommitmentReminders() : null}
            <div className="overflow-x-auto rounded-2xl border border-border/70">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead sticky>Dealer</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Purchase</TableHead>
                    <TableHead>Total Debit</TableHead>
                    <TableHead>Credit</TableHead>
                    <TableHead className="text-right">Replacement Given</TableHead>
                    <TableHead className="text-right" title="Total faulty products the dealer returned (approved Replacement Returns)">Replacement Return</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRows.map((row) => {
                    const { customer, purchaseTotal, paidTotal, hasOrders, replacementGiven, replacementReceived } = row
                    return (
                    <TableRow key={customer.id}>
                      <TableCell sticky className="md:min-w-56">
                        <div className="flex items-center gap-3">
                          {/* Hidden on phones to leave room for more columns. */}
                          <Avatar className="hidden h-10 w-10 shrink-0 md:flex">
                            {customer.dealerPhotoUrl || customer.passportPhotoUrl ? (
                              <AvatarImage
                                src={customer.dealerPhotoUrl || customer.passportPhotoUrl}
                                alt={customer.name}
                                className="object-cover"
                              />
                            ) : null}
                            <AvatarFallback className="bg-muted text-muted-foreground">
                              {customerInitials(customer.name)}
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <p className="font-semibold">{customer.name}</p>
                            <p className="text-[11px] text-muted-foreground md:text-sm">
                              <span className="font-mono text-[10px] max-md:whitespace-nowrap md:text-xs">{partyCode(customer)}</span> · {customer.company || 'Retail'}
                            </p>
                            <div className="mt-1 flex flex-wrap gap-1.5">
                              <Badge variant="outline" className="hidden text-xs font-normal md:inline-flex">
                                {customer.leadSource === 'facebook' ? 'From Facebook' : 'From Local Marketing'}
                              </Badge>
                              {customer.reminderCustomer && !hasOrders ? (
                                <Badge className="bg-sky-500/15 text-sky-700 hover:bg-sky-500/15 dark:text-sky-300">
                                  Reminder
                                </Badge>
                              ) : null}
                              {(() => {
                                const pending = sortedCommitments(customer).filter((item) => item.status === 'pending' && item.approvalStage !== 'rejected').length
                                return pending ? (
                                  <button
                                    type="button"
                                    onClick={() => openDetailsDialog(customer.id, true)}
                                    title={`${pending} commitment${pending > 1 ? 's' : ''}`}
                                  >
                                    <Badge className="gap-1 bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300">
                                      <Handshake className="h-3 w-3" />
                                      <span>
                                        {pending}
                                        <span className="hidden md:inline"> commitment{pending > 1 ? 's' : ''}</span>
                                      </span>
                                    </Badge>
                                  </button>
                                ) : null
                              })()}
                            </div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="md:min-w-44">
                        <div className="flex items-center gap-2">
                          <Phone className="hidden h-4 w-4 text-muted-foreground md:block" />
                          <span className="max-md:whitespace-nowrap">{customer.phone}</span>
                        </div>
                      </TableCell>
                      {/* Compact: small text, at most two lines; the full address shows on hover. */}
                      <TableCell className="min-w-32 max-w-48 py-2 md:min-w-36">
                        <div className="flex items-start gap-1.5" title={customer.location || undefined}>
                          <MapPin className="mt-0.5 hidden h-3 w-3 shrink-0 text-muted-foreground md:block" />
                          <span className="line-clamp-2 break-words text-xs leading-snug text-muted-foreground">{customer.location || 'N/A'}</span>
                        </div>
                      </TableCell>
                      <TableCell className="md:min-w-44">
                        <CellWithDetails
                          value={formatTableAmount(purchaseTotal, currency)}
                          details={plural(row.orderCount, 'order')}
                          last={row.lastOrderAt}
                        />
                      </TableCell>
                      <TableCell className="md:min-w-36">
                        <CellWithDetails
                          value={formatTableAmount(paidTotal, currency)}
                          details={plural(row.paymentCount, 'payment')}
                          last={row.lastPaymentAt}
                        />
                      </TableCell>
                      <TableCell className="md:min-w-36">
                        <CellWithDetails
                          value={formatDealerBalance(customer.due, currency, formatTableAmount)}
                          details={customer.due < 0 ? 'Paid in advance' : plural(row.unpaidBillCount, 'unpaid bill')}
                          last={row.lastTransactionAt}
                        />
                      </TableCell>
                      <TableCell>
                        <CellWithDetails
                          align="right"
                          value={replacementGiven}
                          details={plural(row.replacementGivenRecords, 'entry', 'entries')}
                          last={row.replacementGivenAt}
                        />
                      </TableCell>
                      <TableCell>
                        <CellWithDetails
                          align="right"
                          value={replacementReceived}
                          details={plural(row.replacementReceivedRecords, 'entry', 'entries')}
                          last={row.replacementReceivedAt}
                        />
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9"
                            onClick={() => openDetailsDialog(customer.id)}
                            aria-label={`View ${customer.name}`}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-9 w-9 text-amber-600 hover:text-amber-700 dark:text-amber-400"
                            onClick={() => openDetailsDialog(customer.id, true)}
                            aria-label={`Commitments for ${customer.name}`}
                            title="Extra commitments"
                          >
                            <Handshake className="h-4 w-4" />
                          </Button>
                          {canEdit ? (
                            <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => openEditDialog(customer)} aria-label={`Edit ${customer.name}`}>
                              <Edit className="h-4 w-4" />
                            </Button>
                          ) : null}
                          {canDelete ? (
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-9 w-9 text-destructive hover:text-destructive"
                              onClick={() => void handleDelete(customer)}
                              disabled={hasOrders}
                              aria-label={`Delete ${customer.name}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                    )
                  })}
                  {filteredRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="h-28 text-center text-muted-foreground">
                        No dealers found.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={viewingCustomer !== null} onOpenChange={(open) => (open ? null : setViewingCustomerId(null))}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-3xl overflow-y-auto sm:max-h-[calc(100dvh-3rem)]">
          {viewingCustomer ? (
            commitmentsOnly ? (
              <div className="space-y-4">
                <DialogHeader>
                  <DialogTitle>Extra commitments</DialogTitle>
                  <DialogDescription>
                    {viewingCustomer.name} · {viewingCustomer.company || 'Retail'}
                  </DialogDescription>
                </DialogHeader>
                {renderCommitments(viewingCustomer)}
                <div className="flex justify-end gap-3">
                  <Button type="button" variant="outline" className="rounded-xl" onClick={() => setCommitmentsOnly(false)}>
                    <Eye className="mr-1.5 h-4 w-4" />
                    Full details
                  </Button>
                  <Button type="button" className="rounded-xl" onClick={() => setViewingCustomerId(null)}>
                    Done
                  </Button>
                </div>
              </div>
            ) : (
              renderCustomerDetails(viewingCustomer)
            )
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto sm:max-h-[calc(100dvh-3rem)]">
          <DialogHeader>
            <DialogTitle>{editingCustomer ? 'Edit dealer' : 'Add new dealer'}</DialogTitle>
            <DialogDescription>
              {editingCustomer
                ? 'Update contact details and credit balance.'
                : 'Just the essentials — you can add credit balance later from the dealer list.'}
            </DialogDescription>
          </DialogHeader>
          <form className="space-y-5" onSubmit={handleSubmit}>
            <div className="space-y-4 rounded-2xl border border-border/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Dealer details</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Dealer name<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <Input
                    value={customerForm.name}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, name: event.target.value }))}
                    placeholder="e.g. Karim Traders"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Owner <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    value={customerForm.company}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, company: event.target.value }))}
                    placeholder="e.g. Md. Karim Uddin"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    NID No <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    value={customerForm.nid}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, nid: event.target.value }))}
                    placeholder="e.g. 1234567890"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Trade License No <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    value={customerForm.tradeLicenseNo}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, tradeLicenseNo: event.target.value }))}
                    placeholder="e.g. TRAD/12345/2025"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Mobile No<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <Input
                    value={customerForm.phone}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, phone: event.target.value }))}
                    placeholder="e.g. 01711-000000"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Email <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    type="email"
                    value={customerForm.email}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, email: event.target.value }))}
                    placeholder="e.g. dealer@example.com"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Nominee name <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    value={customerForm.nomineeName}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, nomineeName: event.target.value }))}
                    placeholder="e.g. Md. Karim Uddin"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Nominee NID <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    value={customerForm.nomineeNid}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, nomineeNid: event.target.value }))}
                    placeholder="e.g. 1234567890"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Zone{' '}
                    {visibleZoneIds ? (
                      <span className="ml-0.5 text-rose-500">*</span>
                    ) : (
                      <span className="font-normal text-muted-foreground">(optional)</span>
                    )}
                  </p>
                  <Select
                    value={customerForm.zoneId || 'none'}
                    onValueChange={(value) =>
                      setCustomerForm((current) => ({ ...current, zoneId: value === 'none' ? '' : value, thana: '' }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select zone" />
                    </SelectTrigger>
                    <SelectContent>
                      {visibleZoneIds ? null : <SelectItem value="none">No zone</SelectItem>}
                      {zoneOptions.map((zone) => (
                        <SelectItem key={zone.id} value={zone.id}>
                          {zone.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Sub-zone <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Select
                    value={customerForm.thana || 'none'}
                    disabled={!customerForm.zoneId}
                    onValueChange={(value) => setCustomerForm((current) => ({ ...current, thana: value === 'none' ? '' : value }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={customerForm.zoneId ? 'Select sub-zone' : 'Select zone first'} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">No sub-zone</SelectItem>
                      {subZoneOptions.map((name) => (
                        <SelectItem key={name} value={name}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {customerForm.zoneId && !subZoneOptions.length ? (
                    <p className="text-xs text-muted-foreground">This zone has no sub-zones yet. An admin can add them under Zones.</p>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Dealer area <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    value={customerForm.location}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, location: event.target.value }))}
                    placeholder="e.g. Mirpur, Dhaka"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-border/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bank cheque &amp; documents</p>
              <p className="text-xs text-muted-foreground">
                A signed bank cheque (with photo), NID copy, trade license copy, 1 passport size photo, and a photo of the dealer
                must be collected.
              </p>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Cheque number <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    value={customerForm.chequeNumber}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, chequeNumber: event.target.value }))}
                    placeholder="e.g. 0123456"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Bank name <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    value={customerForm.bankName}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, bankName: event.target.value }))}
                    placeholder="e.g. Dutch-Bangla Bank"
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Branch <span className="font-normal text-muted-foreground">(optional)</span>
                  </p>
                  <Input
                    value={customerForm.branchName}
                    onChange={(event) => setCustomerForm((current) => ({ ...current, branchName: event.target.value }))}
                    placeholder="e.g. Mirpur Branch"
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {renderDocumentUpload('dealerPhoto')}
                {renderDocumentUpload('bankDocument')}
                {renderDocumentUpload('nidCopy')}
                {renderDocumentUpload('tradeLicenseCopy')}
                {renderDocumentUpload('passportPhoto')}
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-border/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Opening credit</p>
              <label className="block space-y-2">
                <span className="text-sm font-medium text-foreground">Opening credit ({currency ?? 'BDT'})</span>
                <Input
                  type="number"
                  min="0"
                  value={customerForm.openingDue}
                  onChange={(event) => setCustomerForm((current) => ({ ...current, openingDue: event.target.value }))}
                  placeholder="0"
                />
                <span className="block text-xs text-muted-foreground">
                  What the dealer owed before their orders were recorded here. It is the first line of their ledger; the credit balance is worked out from the ledger.
                </span>
              </label>
            </div>

            <div className="space-y-3 rounded-2xl border border-border/70 p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">PDF</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Generate a PDF or download a JPG with all the information entered above. Print it and have the dealer sign on the
                  signature line.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-lg"
                    onClick={() => void handleGeneratePdf()}
                    disabled={isExportingPdf}
                  >
                    <FileSignature className="mr-1.5 h-4 w-4" />
                    {isExportingPdf ? 'Preparing PDF...' : 'Download PDF'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-lg"
                    onClick={() => void handleDownloadJpg()}
                    disabled={isExportingImage}
                  >
                    <ImageDown className="mr-1.5 h-4 w-4" />
                    {isExportingImage ? 'Preparing JPG...' : 'Download JPG'}
                  </Button>
                </div>
              </div>
              {pdfError ? <p className="text-xs text-destructive">{pdfError}</p> : null}
            </div>

            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" className="rounded-xl" onClick={() => setDialogOpen(false)} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="submit" className="rounded-xl" disabled={isSaving}>
                {isSaving ? 'Saving...' : editingCustomer ? 'Update dealer' : 'Save dealer'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </AdminShell>
  )
}
