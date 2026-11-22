"use client"

import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { Check, Clock, Edit, Map as MapIcon, MapPin, MessageCircle, Phone, Plus, Search, Store, Trash2, X } from 'lucide-react'

import { AdminShell } from '@/components/admin/AdminShell'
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { deleteCloudinaryImage, uploadImageToCloudinary } from '@/lib/cloudinary'
import { useERP } from '@/lib/erp/provider'
import { useZoneAccess } from '@/lib/erp/useZoneAccess'
import { zoneSubZones } from '@/lib/erp/zones'
import type { LeadApprovalStatus, LeadBusinessType, LeadInput, LeadPotential, LeadRecord } from '@/lib/erp/types'
import { exportPdf, exportXlsx, formatDate, toArray } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'

const LEAD_PHOTO_FOLDER = 'leads'

type PhotoKey = 'bannerPhoto' | 'visitingCard'

type PhotoUpload = {
  file: File | null
  preview: string | null
  /** The previously saved image to remove from Cloudinary once the lead is saved. */
  pendingDeleteId: string | null
}

type LeadFormState = {
  shopName: string
  ownerName: string
  businessType: LeadBusinessType
  address: string
  /** First entry is the primary number. */
  phones: string[]
  whatsapps: string[]
  bannerPhotoUrl: string
  bannerPhotoPublicId: string
  visitingCardUrl: string
  visitingCardPublicId: string
  reputation: string
  potential: LeadPotential
  notes: string
  zoneId: string
  area: string
}

function emptyLeadForm(): LeadFormState {
  return {
    shopName: '',
    ownerName: '',
    businessType: 'retailer',
    address: '',
    phones: [''],
    whatsapps: [''],
    bannerPhotoUrl: '',
    bannerPhotoPublicId: '',
    visitingCardUrl: '',
    visitingCardPublicId: '',
    reputation: '',
    potential: 'medium',
    notes: '',
    zoneId: '',
    area: '',
  }
}

function formFromLead(lead: LeadRecord): LeadFormState {
  return {
    shopName: lead.shopName,
    ownerName: lead.ownerName,
    businessType: lead.businessType,
    address: lead.address,
    phones: leadPhones(lead).length ? leadPhones(lead) : [''],
    whatsapps: leadWhatsapps(lead).length ? leadWhatsapps(lead) : [''],
    bannerPhotoUrl: lead.bannerPhotoUrl,
    bannerPhotoPublicId: lead.bannerPhotoPublicId,
    visitingCardUrl: lead.visitingCardUrl,
    visitingCardPublicId: lead.visitingCardPublicId,
    reputation: lead.reputation,
    potential: lead.potential,
    notes: lead.notes,
    zoneId: lead.zoneId ?? '',
    area: lead.area ?? '',
  }
}

/** All of a lead's phone numbers, primary first. */
function leadPhones(lead: Pick<LeadRecord, 'phone' | 'extraPhones'>) {
  return [lead.phone, ...(lead.extraPhones ?? [])].filter(Boolean)
}

/** All of a lead's WhatsApp numbers, primary first. */
function leadWhatsapps(lead: Pick<LeadRecord, 'whatsapp' | 'extraWhatsapps'>) {
  return [lead.whatsapp, ...(lead.extraWhatsapps ?? [])].filter(Boolean)
}

const normalize = (value: string | undefined) => (value ?? '').trim().toLowerCase()

/** All words of the query must appear somewhere in the text, in any order. */
function matchesAllWords(text: string, words: string[]) {
  return words.every((word) => text.includes(word))
}

type Suggestion =
  | { kind: 'zone'; zoneId: string; label: string; count: number }
  | { kind: 'area'; zoneId: string; area: string; label: string; detail: string; count: number }
  | { kind: 'address'; address: string; label: string; detail: string; count: number }
  | { kind: 'lead'; lead: LeadRecord; label: string; detail: string }

const MAX_SUGGESTIONS_PER_GROUP = 4

/** Leads saved before approvals existed have no status and count as approved. */
const leadStatus = (lead: LeadRecord): LeadApprovalStatus => lead.status ?? 'approved'

const statusTabs: Array<{ id: LeadApprovalStatus; label: string }> = [
  { id: 'approved', label: 'Active leads' },
  { id: 'pending', label: 'Awaiting approval' },
  { id: 'rejected', label: 'Rejected' },
]

/** Topics officers are prompted to cover in a lead's notes. */
const NOTE_TOPICS: Array<{ label: string; hint: string; example: string }> = [
  { label: 'Monthly Sales', hint: "The shop's monthly sales, or what it could sell", example: 'about 40 batteries a month, could reach 60' },
  { label: 'Complaints', hint: 'Any complaint or problem they raised', example: 'late delivery from their current supplier' },
  { label: 'His Demands', hint: 'What they need and expect', example: 'credit for 30 days, delivery twice a week' },
  { label: 'Our Plus Points', hint: 'What we can offer them that others do not', example: 'longer warranty, faster replacement' },
]

const NOTES_PLACEHOLDER = NOTE_TOPICS.map((topic) => `${topic.label}: e.g. ${topic.example}`).join('\n')

function cleanNumbers(values: string[]) {
  return values.map((value) => value.trim()).filter(Boolean)
}

function emptyPhotoUploads(): Record<PhotoKey, PhotoUpload> {
  return {
    bannerPhoto: { file: null, preview: null, pendingDeleteId: null },
    visitingCard: { file: null, preview: null, pendingDeleteId: null },
  }
}

const businessTypeLabels: Record<LeadBusinessType, string> = {
  retailer: 'Retailer',
  wholesaler: 'Wholesaler',
  distributor: 'Distributor',
  other: 'Other',
}

const potentialLabels: Record<LeadPotential, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

const photoLabels: Record<PhotoKey, string> = {
  bannerPhoto: 'Shop banner photo',
  visitingCard: 'Visiting card photo',
}

function potentialToneClass(potential: LeadPotential) {
  if (potential === 'high') {
    return 'border-emerald-200 bg-emerald-500/10 text-emerald-700 dark:border-emerald-900 dark:text-emerald-300'
  }
  if (potential === 'medium') {
    return 'border-amber-200 bg-amber-500/10 text-amber-700 dark:border-amber-900 dark:text-amber-300'
  }
  return 'border-slate-200 bg-slate-500/10 text-slate-700 dark:border-slate-800 dark:text-slate-300'
}

export default function LeadsPage() {
  const { data, currentUser, saveLead, deleteLead, reviewLead, hasPermission } = useERP()
  const canApprove = hasPermission('leads.approve')
  /** Approved leads are for everyone; pending and rejected ones only for approvers and whoever submitted them. */
  const visibleLeads = useMemo(
    () =>
      toArray(data?.leads).filter(
        (lead) => leadStatus(lead) === 'approved' || canApprove || (currentUser && lead.createdById === currentUser.id)
      ),
    [data?.leads, canApprove, currentUser]
  )
  const [statusTab, setStatusTab] = useState<LeadApprovalStatus>('approved')
  const statusCounts = useMemo(() => {
    const counts: Record<LeadApprovalStatus, number> = { approved: 0, pending: 0, rejected: 0 }
    visibleLeads.forEach((lead) => (counts[leadStatus(lead)] += 1))
    return counts
  }, [visibleLeads])
  const leads = useMemo(() => visibleLeads.filter((lead) => leadStatus(lead) === statusTab), [visibleLeads, statusTab])
  const activeLeads = useMemo(() => visibleLeads.filter((lead) => leadStatus(lead) === 'approved'), [visibleLeads])
  const [rejectingLead, setRejectingLead] = useState<LeadRecord | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [isReviewing, setIsReviewing] = useState(false)
  const { zones, zoneOptions } = useZoneAccess()
  const canCreate = hasPermission('leads.create')
  const canEdit = hasPermission('leads.edit')
  const canDelete = hasPermission('leads.delete')

  const [query, setQuery] = useState('')
  const [filterType, setFilterType] = useState<'all' | LeadBusinessType>('all')
  const [filterPotential, setFilterPotential] = useState<'all' | LeadPotential>('all')
  const [filterZone, setFilterZone] = useState<string>('all')
  const [filterArea, setFilterArea] = useState<string>('all')
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingLead, setEditingLead] = useState<LeadRecord | null>(null)
  const [viewingLead, setViewingLead] = useState<LeadRecord | null>(null)
  const [form, setForm] = useState<LeadFormState>(emptyLeadForm())
  const [photoUploads, setPhotoUploads] = useState<Record<PhotoKey, PhotoUpload>>(emptyPhotoUploads())
  const [isSaving, setIsSaving] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  const zoneName = (zoneId?: string) => zones.find((zone) => zone.id === zoneId)?.name ?? '-'

  const zoneNamesById = useMemo(() => new Map(zones.map((zone) => [zone.id, zone.name])), [zones])

  /** Lowercased text a lead is searched by: shop, owner, numbers, address, area and zone. */
  const searchTextById = useMemo(
    () =>
      new Map(
        leads.map((lead) => [
          lead.id,
          [
            lead.shopName,
            lead.ownerName,
            lead.address,
            lead.area,
            zoneNamesById.get(lead.zoneId ?? ''),
            ...leadPhones(lead),
            ...leadWhatsapps(lead),
            lead.createdByName,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase(),
        ])
      ),
    [leads, zoneNamesById]
  )

  const queryWords = useMemo(() => normalize(query).split(/[\s,]+/).filter(Boolean), [query])

  /** Areas to filter by: the selected zone's sub-zones plus any area already used on its leads. */
  const areaFilterOptions = useMemo(() => {
    const seen = new Map<string, string>()
    const add = (name: string | undefined) => {
      const key = normalize(name)
      if (key && !seen.has(key)) seen.set(key, name!.trim())
    }
    const zonesInScope = filterZone === 'all' ? zoneOptions : zoneOptions.filter((zone) => zone.id === filterZone)
    zonesInScope.forEach((zone) => zoneSubZones(zone).forEach(add))
    leads.filter((lead) => filterZone === 'all' || lead.zoneId === filterZone).forEach((lead) => add(lead.area))
    return [...seen.entries()].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label))
  }, [filterZone, zoneOptions, leads])

  const filteredLeads = useMemo(() => {
    return [...leads]
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .filter((lead) => {
        const matchesQuery = !queryWords.length || matchesAllWords(searchTextById.get(lead.id) ?? '', queryWords)
        const matchesType = filterType === 'all' || lead.businessType === filterType
        const matchesPotential = filterPotential === 'all' || lead.potential === filterPotential
        const matchesZone = filterZone === 'all' || lead.zoneId === filterZone
        const matchesArea = filterArea === 'all' || normalize(lead.area) === filterArea

        return matchesQuery && matchesType && matchesPotential && matchesZone && matchesArea
      })
  }, [leads, queryWords, searchTextById, filterType, filterPotential, filterZone, filterArea])

  /** Zones, areas, addresses and leads that match what is typed, to pick from below the search box. */
  const suggestions = useMemo(() => {
    if (!queryWords.length) return [] as Suggestion[]
    const matches = (text: string | undefined) => matchesAllWords(normalize(text), queryWords)

    const zoneSuggestions: Suggestion[] = zoneOptions
      .filter((zone) => matches(zone.name))
      .map((zone) => ({
        kind: 'zone' as const,
        zoneId: zone.id,
        label: zone.name,
        count: leads.filter((lead) => lead.zoneId === zone.id).length,
      }))

    const areaMap = new Map<string, Extract<Suggestion, { kind: 'area' }>>()
    const addArea = (zoneId: string, area: string | undefined, counted: boolean) => {
      const name = area?.trim()
      if (!name) return
      const key = `${zoneId}|${normalize(name)}`
      const existing = areaMap.get(key)
      if (existing) {
        if (counted) existing.count += 1
        return
      }
      if (!matches(`${name} ${zoneNamesById.get(zoneId) ?? ''}`)) return
      areaMap.set(key, {
        kind: 'area',
        zoneId,
        area: name,
        label: name,
        detail: zoneNamesById.get(zoneId) ?? 'No zone',
        count: counted ? 1 : 0,
      })
    }
    zoneOptions.forEach((zone) => zoneSubZones(zone).forEach((area) => addArea(zone.id, area, false)))
    leads.forEach((lead) => addArea(lead.zoneId ?? '', lead.area, true))

    const addressMap = new Map<string, Extract<Suggestion, { kind: 'address' }>>()
    leads.forEach((lead) => {
      const address = lead.address?.trim()
      if (!address || !matches(address)) return
      const key = normalize(address)
      const existing = addressMap.get(key)
      if (existing) {
        existing.count += 1
        return
      }
      const where = [lead.area, zoneNamesById.get(lead.zoneId ?? '')].filter(Boolean).join(', ')
      addressMap.set(key, { kind: 'address', address, label: address, detail: where, count: 1 })
    })

    const leadSuggestions: Suggestion[] = filteredLeads.map((lead) => ({
      kind: 'lead' as const,
      lead,
      label: lead.shopName,
      detail: [lead.address, lead.area, zoneNamesById.get(lead.zoneId ?? '')].filter(Boolean).join(' · ') || lead.phone,
    }))

    const byCount = <T extends { count: number }>(items: T[]) => items.sort((a, b) => b.count - a.count)
    return [
      ...byCount(zoneSuggestions as Extract<Suggestion, { kind: 'zone' }>[]).slice(0, MAX_SUGGESTIONS_PER_GROUP),
      ...byCount([...areaMap.values()]).slice(0, MAX_SUGGESTIONS_PER_GROUP),
      ...byCount([...addressMap.values()]).slice(0, MAX_SUGGESTIONS_PER_GROUP),
      ...leadSuggestions.slice(0, MAX_SUGGESTIONS_PER_GROUP + 1),
    ]
  }, [queryWords, zoneOptions, leads, filteredLeads, zoneNamesById])

  function applySuggestion(suggestion: Suggestion) {
    setSuggestionsOpen(false)
    if (suggestion.kind === 'zone') {
      setFilterZone(suggestion.zoneId)
      setFilterArea('all')
      setQuery('')
    } else if (suggestion.kind === 'area') {
      setFilterZone(suggestion.zoneId || 'all')
      setFilterArea(normalize(suggestion.area))
      setQuery('')
    } else if (suggestion.kind === 'address') {
      setQuery(suggestion.address)
    } else {
      setViewingLead(suggestion.lead)
    }
  }

  const hasLocationFilter = filterZone !== 'all' || filterArea !== 'all'

  function clearLocationFilters() {
    setFilterZone('all')
    setFilterArea('all')
  }

  const formAreaOptions = useMemo(() => {
    const zone = zones.find((item) => item.id === form.zoneId)
    const options = zoneSubZones(zone)
    // Keep an area saved earlier selectable even if it was removed from the zone since.
    if (form.area && !options.some((option) => normalize(option) === normalize(form.area))) options.push(form.area)
    return options
  }, [zones, form.zoneId, form.area])

  const metrics = useMemo(
    () => ({
      total: activeLeads.length,
      high: activeLeads.filter((lead) => lead.potential === 'high').length,
      medium: activeLeads.filter((lead) => lead.potential === 'medium').length,
      low: activeLeads.filter((lead) => lead.potential === 'low').length,
    }),
    [activeLeads]
  )

  async function handleApprove(lead: LeadRecord) {
    setFeedback(null)
    setIsReviewing(true)
    try {
      await reviewLead(lead.id, 'approve')
      setViewingLead(null)
      setFeedback(`${lead.shopName} approved. It is now an active lead.`)
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to approve lead.')
    } finally {
      setIsReviewing(false)
    }
  }

  function openRejectDialog(lead: LeadRecord) {
    setRejectingLead(lead)
    setRejectReason('')
  }

  async function handleReject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!rejectingLead) return
    setFeedback(null)
    setIsReviewing(true)
    try {
      await reviewLead(rejectingLead.id, 'reject', rejectReason)
      setFeedback(`${rejectingLead.shopName} rejected.`)
      setRejectingLead(null)
      setViewingLead(null)
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to reject lead.')
    } finally {
      setIsReviewing(false)
    }
  }

  /** Adds a topic heading to the notes on its own line, unless it is already there. */
  function insertNoteTopic(label: string) {
    setForm((current) => {
      if (current.notes.toLowerCase().includes(`${label.toLowerCase()}:`)) return current
      const prefix = current.notes && !current.notes.endsWith('\n') ? `${current.notes}\n` : current.notes
      return { ...current, notes: `${prefix}${label}: ` }
    })
  }

  function insertAllNoteTopics() {
    NOTE_TOPICS.forEach((topic) => insertNoteTopic(topic.label))
  }

  function updateForm<K extends keyof LeadFormState>(key: K, value: LeadFormState[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  type NumberListKey = 'phones' | 'whatsapps'

  function updateNumber(key: NumberListKey, index: number, value: string) {
    setForm((current) => ({ ...current, [key]: current[key].map((item, i) => (i === index ? value : item)) }))
  }

  function addNumber(key: NumberListKey) {
    setForm((current) => ({ ...current, [key]: [...current[key], ''] }))
  }

  function removeNumber(key: NumberListKey, index: number) {
    setForm((current) => {
      const next = current[key].filter((_, i) => i !== index)
      return { ...current, [key]: next.length ? next : [''] }
    })
  }

  function openCreateDialog() {
    setEditingLead(null)
    setForm({ ...emptyLeadForm(), zoneId: zoneOptions.length === 1 ? zoneOptions[0].id : '' })
    setPhotoUploads(emptyPhotoUploads())
    setFeedback(null)
    setFormError(null)
    setDialogOpen(true)
  }

  function openEditDialog(lead: LeadRecord) {
    setEditingLead(lead)
    setForm(formFromLead(lead))
    setPhotoUploads(emptyPhotoUploads())
    setFeedback(null)
    setFormError(null)
    setDialogOpen(true)
  }

  function handlePhotoChange(key: PhotoKey, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null
    if (!file) return

    setPhotoUploads((current) => ({
      ...current,
      [key]: {
        file,
        preview: URL.createObjectURL(file),
        pendingDeleteId: current[key].pendingDeleteId || form[`${key}PublicId`] || null,
      },
    }))
  }

  function handleRemovePhoto(key: PhotoKey) {
    setPhotoUploads((current) => ({
      ...current,
      [key]: { file: null, preview: null, pendingDeleteId: current[key].pendingDeleteId || form[`${key}PublicId`] || null },
    }))
    setForm((current) => ({ ...current, [`${key}Url`]: '', [`${key}PublicId`]: '' }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback(null)
    setFormError(null)
    setIsSaving(true)

    try {
      const finalForm = { ...form }
      const deletions: string[] = []

      for (const key of Object.keys(photoUploads) as PhotoKey[]) {
        const upload = photoUploads[key]
        if (upload.file) {
          const result = await uploadImageToCloudinary(upload.file, LEAD_PHOTO_FOLDER)
          finalForm[`${key}Url`] = result.imageUrl
          finalForm[`${key}PublicId`] = result.imagePublicId
        }
        if (upload.pendingDeleteId) deletions.push(upload.pendingDeleteId)
      }

      const [phone = '', ...extraPhones] = cleanNumbers(finalForm.phones)
      const [whatsapp = '', ...extraWhatsapps] = cleanNumbers(finalForm.whatsapps)

      const input: LeadInput = {
        shopName: finalForm.shopName,
        ownerName: finalForm.ownerName,
        businessType: finalForm.businessType,
        address: finalForm.address,
        phone,
        whatsapp,
        extraPhones,
        extraWhatsapps,
        bannerPhotoUrl: finalForm.bannerPhotoUrl,
        bannerPhotoPublicId: finalForm.bannerPhotoPublicId,
        visitingCardUrl: finalForm.visitingCardUrl,
        visitingCardPublicId: finalForm.visitingCardPublicId,
        reputation: finalForm.reputation,
        potential: finalForm.potential,
        notes: finalForm.notes,
        zoneId: finalForm.zoneId,
        area: finalForm.area,
      }

      await saveLead(input, editingLead?.id)
      await Promise.all(deletions.map((publicId) => deleteCloudinaryImage(publicId).catch(() => undefined)))

      setDialogOpen(false)
      setFeedback(
        canApprove
          ? editingLead
            ? 'Lead updated.'
            : 'New lead added.'
          : editingLead
            ? 'Lead updated and sent for approval. It becomes active once approved.'
            : 'Lead sent for approval. It becomes active once approved.'
      )
    } catch (reason) {
      setFormError(reason instanceof Error ? reason.message : 'Unable to save lead.')
    } finally {
      setIsSaving(false)
    }
  }

  async function handleDelete(lead: LeadRecord) {
    setFeedback(null)

    try {
      await deleteLead(lead.id)
      const photoIds = [lead.bannerPhotoPublicId, lead.visitingCardPublicId].filter(Boolean)
      await Promise.all(photoIds.map((publicId) => deleteCloudinaryImage(publicId).catch(() => undefined)))
      setFeedback(`${lead.shopName} removed from leads.`)
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to delete lead.')
    }
  }

  function exportRows() {
    return filteredLeads.map((lead) => [
      lead.shopName,
      lead.ownerName,
      businessTypeLabels[lead.businessType],
      lead.address,
      lead.area || '-',
      zoneNamesById.get(lead.zoneId ?? '') ?? '-',
      leadPhones(lead).join(', ') || '-',
      leadWhatsapps(lead).join(', ') || '-',
      lead.reputation || '-',
      potentialLabels[lead.potential],
      lead.notes || '-',
      lead.createdByName || '-',
      formatDate(lead.createdAt),
    ])
  }

  const exportHeaders = ['Shop', 'Owner', 'Business type', 'Address', 'Area', 'Zone', 'Phone', 'WhatsApp', 'Reputation', 'Potential', 'Notes', 'Visited by', 'Date']

  function renderPhotoField(key: PhotoKey) {
    const previewSrc = photoUploads[key].preview ?? form[`${key}Url`]

    return (
      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">{photoLabels[key]}</p>
        {previewSrc ? (
          <div className="flex items-center gap-3">
            <img src={previewSrc} alt={photoLabels[key]} className="h-20 w-28 rounded-xl border border-border/70 object-cover" />
            <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => handleRemovePhoto(key)}>
              Remove
            </Button>
          </div>
        ) : null}
        <Input type="file" accept="image/*" capture="environment" onChange={(event) => handlePhotoChange(key, event)} />
      </div>
    )
  }

  return (
    <AdminShell active="Leads">
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {[
            ['Active leads', metrics.total.toLocaleString('en-BD'), statusCounts.pending ? `${statusCounts.pending} awaiting approval` : 'Approved shops and areas'],
            ['High potential', metrics.high.toLocaleString('en-BD'), 'Most likely to work with us'],
            ['Medium potential', metrics.medium.toLocaleString('en-BD'), 'Worth a follow-up'],
            ['Low potential', metrics.low.toLocaleString('en-BD'), 'Unlikely for now'],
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
              <CardTitle>Leads</CardTitle>
              <CardDescription>Shops and areas officers visited: the pipeline for finding future customers.</CardDescription>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[minmax(200px,1fr)_auto_auto_auto_auto]">
              <div className="relative col-span-2 sm:col-span-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value)
                    setSuggestionsOpen(true)
                  }}
                  onFocus={() => setSuggestionsOpen(true)}
                  onBlur={() => setSuggestionsOpen(false)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setSuggestionsOpen(false)
                  }}
                  className="pl-9"
                  placeholder="Search shop, owner, phone, address, area, zone"
                />
                {suggestionsOpen && queryWords.length ? (
                  <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-96 overflow-y-auto rounded-xl border border-border/70 bg-popover p-1 text-sm shadow-lg sm:min-w-96">
                    {suggestions.length ? (
                      suggestions.map((suggestion, index) => {
                        const previous = suggestions[index - 1]
                        const heading =
                          previous?.kind === suggestion.kind
                            ? null
                            : { zone: 'Zones', area: 'Areas', address: 'Addresses', lead: 'Matching leads' }[suggestion.kind]
                        const Icon =
                          suggestion.kind === 'zone' ? MapIcon : suggestion.kind === 'lead' ? Store : MapPin
                        return (
                          <div key={`${suggestion.kind}-${index}`}>
                            {heading ? (
                              <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{heading}</p>
                            ) : null}
                            <button
                              type="button"
                              // Keep focus in the input so the click lands before the list closes.
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={() => applySuggestion(suggestion)}
                              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-muted"
                            >
                              <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                              <span className="min-w-0 flex-1">
                                <span className="block truncate">{suggestion.label}</span>
                                {'detail' in suggestion && suggestion.detail ? (
                                  <span className="block truncate text-xs text-muted-foreground">{suggestion.detail}</span>
                                ) : null}
                              </span>
                              {'count' in suggestion ? (
                                <span className="shrink-0 text-xs text-muted-foreground">
                                  {suggestion.count} {suggestion.count === 1 ? 'lead' : 'leads'}
                                </span>
                              ) : null}
                            </button>
                          </div>
                        )
                      })
                    ) : (
                      <p className="px-2 py-3 text-muted-foreground">No address, area, zone or lead matches “{query.trim()}”.</p>
                    )}
                  </div>
                ) : null}
              </div>
              <Select value={filterType} onValueChange={(value) => setFilterType(value as typeof filterType)}>
                <SelectTrigger className="h-10 w-full rounded-xl sm:w-40">
                  <SelectValue placeholder="All types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All types</SelectItem>
                  {(Object.keys(businessTypeLabels) as LeadBusinessType[]).map((type) => (
                    <SelectItem key={type} value={type}>
                      {businessTypeLabels[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button variant="outline" className="rounded-xl" onClick={() => void exportXlsx('leads.xlsx', 'Leads', exportHeaders, exportRows())}>
                Export Excel
              </Button>
              <Button variant="outline" className="rounded-xl" onClick={() => void exportPdf('leads.pdf', 'Leads', exportHeaders, exportRows())}>
                Export PDF
              </Button>
              {canCreate ? (
                <Button onClick={openCreateDialog} className="h-10 rounded-xl">
                  <Plus className="mr-2 h-4 w-4" />
                  Add lead
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <CardContent>
            <div className="mb-4 inline-flex flex-wrap items-center gap-1 rounded-2xl border border-border/70 bg-muted/30 p-1">
              {statusTabs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusTab(item.id)}
                  className={cn(
                    'flex items-center gap-2 whitespace-nowrap rounded-xl px-3 py-1.5 text-sm font-medium transition-colors',
                    statusTab === item.id ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {item.label}
                  {statusCounts[item.id] ? (
                    <span
                      className={cn(
                        'rounded-full px-1.5 text-xs font-semibold',
                        item.id === 'pending'
                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {statusCounts[item.id]}
                    </span>
                  ) : null}
                </button>
              ))}
            </div>
            {statusTab !== 'approved' ? (
              <p className="mb-4 rounded-lg border border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
                {statusTab === 'pending'
                  ? canApprove
                    ? 'These leads are not active yet. Approve a lead to add it to the system, or reject it with a reason.'
                    : 'Your leads waiting for approval. They become active once an approver accepts them.'
                  : 'Rejected leads are not active. Edit a lead to fix it and send it for approval again.'}
              </p>
            ) : null}
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <Select
                value={filterZone}
                onValueChange={(value) => {
                  setFilterZone(value)
                  setFilterArea('all')
                }}
              >
                <SelectTrigger className="h-9 w-full rounded-full sm:w-44">
                  <SelectValue placeholder="All zones" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All zones</SelectItem>
                  {zoneOptions.map((zone) => (
                    <SelectItem key={zone.id} value={zone.id}>
                      {zone.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={filterArea} onValueChange={setFilterArea}>
                <SelectTrigger className="h-9 w-full rounded-full sm:w-44">
                  <SelectValue placeholder="All areas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All areas</SelectItem>
                  {areaFilterOptions.map((area) => (
                    <SelectItem key={area.value} value={area.value}>
                      {area.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {hasLocationFilter ? (
                <Button variant="ghost" size="sm" className="rounded-full" onClick={clearLocationFilters}>
                  <X className="mr-1 h-4 w-4" />
                  Clear location
                </Button>
              ) : null}
              <span className="mx-1 hidden h-6 w-px bg-border sm:block" />
              <Button
                variant={filterPotential === 'all' ? 'default' : 'outline'}
                size="sm"
                className="rounded-full"
                onClick={() => setFilterPotential('all')}
              >
                All potential
              </Button>
              {(Object.keys(potentialLabels) as LeadPotential[]).map((potential) => (
                <Button
                  key={potential}
                  variant={filterPotential === potential ? 'default' : 'outline'}
                  size="sm"
                  className="rounded-full"
                  onClick={() => setFilterPotential(potential)}
                >
                  {potentialLabels[potential]} potential
                </Button>
              ))}
            </div>
            <div className="overflow-x-auto rounded-2xl border border-border/70">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead>Shop</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Location</TableHead>
                    <TableHead>Potential</TableHead>
                    <TableHead>Visited by</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLeads.map((lead) => (
                    <TableRow key={lead.id} className="cursor-pointer" onClick={() => setViewingLead(lead)}>
                      <TableCell className="min-w-56">
                        <div className="flex items-center gap-3">
                          {lead.bannerPhotoUrl ? (
                            <img src={lead.bannerPhotoUrl} alt={lead.shopName} className="h-10 w-14 rounded-lg border border-border/70 object-cover" />
                          ) : (
                            <div className="flex h-10 w-14 items-center justify-center rounded-lg border border-dashed border-border/70 bg-muted/30">
                              <Store className="h-4 w-4 text-muted-foreground" />
                            </div>
                          )}
                          <div>
                            <p className="font-medium">{lead.shopName}</p>
                            <p className="text-xs text-muted-foreground">{lead.ownerName || '-'}</p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>{businessTypeLabels[lead.businessType]}</TableCell>
                      <TableCell className="min-w-40">
                        {leadPhones(lead).map((number) => (
                          <p key={`p-${number}`}>{number}</p>
                        ))}
                        {leadWhatsapps(lead).length ? (
                          <p className="text-xs text-muted-foreground">WhatsApp: {leadWhatsapps(lead).join(', ')}</p>
                        ) : null}
                      </TableCell>
                      <TableCell className="min-w-36">
                        <p>{zoneName(lead.zoneId)}</p>
                        {lead.area ? <p className="text-xs text-muted-foreground">{lead.area}</p> : null}
                        {lead.address ? <p className="max-w-56 truncate text-xs text-muted-foreground">{lead.address}</p> : null}
                      </TableCell>
                      <TableCell>
                        <span className={cn('inline-flex rounded-full border px-3 py-1 text-xs font-medium', potentialToneClass(lead.potential))}>
                          {potentialLabels[lead.potential]}
                        </span>
                      </TableCell>
                      <TableCell className="min-w-36">
                        <p>{lead.createdByName || '-'}</p>
                        <p className="text-xs text-muted-foreground">{formatDate(lead.createdAt)}</p>
                        {leadStatus(lead) === 'rejected' && lead.rejectionReason ? (
                          <p className="mt-1 max-w-56 text-xs text-rose-600 dark:text-rose-400">Rejected: {lead.rejectionReason}</p>
                        ) : null}
                      </TableCell>
                      <TableCell onClick={(event) => event.stopPropagation()}>
                        <div className="flex justify-end gap-2">
                          {canApprove && leadStatus(lead) === 'pending' ? (
                            <>
                              <Button size="sm" className="h-9" disabled={isReviewing} onClick={() => void handleApprove(lead)}>
                                <Check className="mr-1 h-4 w-4" />
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-9 text-destructive hover:text-destructive"
                                disabled={isReviewing}
                                onClick={() => openRejectDialog(lead)}
                              >
                                Reject
                              </Button>
                            </>
                          ) : null}
                          {canEdit ? (
                            <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => openEditDialog(lead)} aria-label="Edit lead">
                              <Edit className="h-4 w-4" />
                            </Button>
                          ) : null}
                          {canDelete ? (
                            <Button
                              variant="outline"
                              size="icon"
                              className="h-9 w-9 text-destructive hover:text-destructive"
                              onClick={() => void handleDelete(lead)}
                              aria-label="Delete lead"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {filteredLeads.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-32 text-center text-sm text-muted-foreground">
                        {leads.length === 0
                          ? statusTab === 'pending'
                            ? 'No leads are waiting for approval.'
                            : statusTab === 'rejected'
                              ? 'No rejected leads.'
                              : 'No active leads yet. Add one after visiting a shop.'
                          : 'No leads match the current filter.'}
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      <Dialog open={dialogOpen} onOpenChange={(open) => !isSaving && setDialogOpen(open)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingLead ? 'Edit lead' : 'Add lead'}</DialogTitle>
            <DialogDescription>Fill this in when you visit a shop or area.</DialogDescription>
          </DialogHeader>
          <form className="space-y-5" onSubmit={handleSubmit}>
            {formError ? (
              <p className="rounded-xl border border-rose-200 bg-rose-500/10 p-3 text-sm text-rose-700 dark:border-rose-900 dark:text-rose-300">
                {formError}
              </p>
            ) : null}
            <div className="space-y-4 rounded-2xl border border-border/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Shop</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Shop name<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  <Input value={form.shopName} onChange={(event) => updateForm('shopName', event.target.value)} required />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">Owner name</p>
                  <Input value={form.ownerName} onChange={(event) => updateForm('ownerName', event.target.value)} />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">Business type</p>
                  <Select value={form.businessType} onValueChange={(value) => updateForm('businessType', value as LeadBusinessType)}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(businessTypeLabels) as LeadBusinessType[]).map((type) => (
                        <SelectItem key={type} value={type}>
                          {businessTypeLabels[type]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">Zone</p>
                  <Select
                    value={form.zoneId || undefined}
                    onValueChange={(value) => setForm((current) => ({ ...current, zoneId: value, area: value === current.zoneId ? current.area : '' }))}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select zone" />
                    </SelectTrigger>
                    <SelectContent>
                      {zoneOptions.map((zone) => (
                        <SelectItem key={zone.id} value={zone.id}>
                          {zone.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">Area</p>
                  {formAreaOptions.length ? (
                    <Select value={form.area || undefined} onValueChange={(value) => updateForm('area', value)}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Select area" />
                      </SelectTrigger>
                      <SelectContent>
                        {formAreaOptions.map((area) => (
                          <SelectItem key={area} value={area}>
                            {area}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      value={form.area}
                      placeholder={form.zoneId ? 'Area / locality' : 'Select a zone first, or type an area'}
                      onChange={(event) => updateForm('area', event.target.value)}
                    />
                  )}
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">Address</p>
                  <Input value={form.address} onChange={(event) => updateForm('address', event.target.value)} />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">
                    Phone numbers<span className="ml-0.5 text-rose-500">*</span>
                  </p>
                  {form.phones.map((number, index) => (
                    <div key={`phone-${index}`} className="flex items-center gap-2">
                      <Input
                        type="tel"
                        value={number}
                        placeholder={index === 0 ? 'Primary number' : 'Additional number'}
                        onChange={(event) => updateNumber('phones', index, event.target.value)}
                        required={index === 0}
                      />
                      {form.phones.length > 1 ? (
                        <Button type="button" variant="ghost" size="icon" aria-label="Remove phone number" onClick={() => removeNumber('phones', index)}>
                          <X className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </div>
                  ))}
                  <Button type="button" variant="outline" size="sm" onClick={() => addNumber('phones')}>
                    <Plus className="mr-1 h-4 w-4" />
                    Add phone number
                  </Button>
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium text-foreground">WhatsApp numbers (optional)</p>
                  {form.whatsapps.map((number, index) => (
                    <div key={`whatsapp-${index}`} className="flex items-center gap-2">
                      <Input
                        type="tel"
                        value={number}
                        placeholder={index === 0 ? 'Primary WhatsApp' : 'Additional WhatsApp'}
                        onChange={(event) => updateNumber('whatsapps', index, event.target.value)}
                      />
                      {form.whatsapps.length > 1 ? (
                        <Button type="button" variant="ghost" size="icon" aria-label="Remove WhatsApp number" onClick={() => removeNumber('whatsapps', index)}>
                          <X className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </div>
                  ))}
                  <Button type="button" variant="outline" size="sm" onClick={() => addNumber('whatsapps')}>
                    <Plus className="mr-1 h-4 w-4" />
                    Add WhatsApp number
                  </Button>
                </div>
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-border/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Photos</p>
              <div className="grid gap-4 sm:grid-cols-2">
                {renderPhotoField('bannerPhoto')}
                {renderPhotoField('visitingCard')}
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-border/70 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Assessment</p>
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Shop reputation</p>
                <Input
                  value={form.reputation}
                  onChange={(event) => updateForm('reputation', event.target.value)}
                  placeholder="e.g. Well known in the market, pays on time"
                />
              </div>
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Chance of working with us</p>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(potentialLabels) as LeadPotential[]).map((potential) => (
                    <Button
                      key={potential}
                      type="button"
                      variant="outline"
                      size="sm"
                      className={cn('rounded-full', form.potential === potential && potentialToneClass(potential))}
                      onClick={() => updateForm('potential', potential)}
                    >
                      {potentialLabels[potential]}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-foreground">Notes</p>
                  <Button type="button" variant="ghost" size="sm" className="h-7 rounded-lg px-2 text-xs" onClick={insertAllNoteTopics}>
                    Use all topics
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {NOTE_TOPICS.map((topic) => (
                    <button
                      key={topic.label}
                      type="button"
                      title={topic.hint}
                      onClick={() => insertNoteTopic(topic.label)}
                      className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/30 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground"
                    >
                      <Plus className="h-3 w-3" />
                      {topic.label}
                    </button>
                  ))}
                </div>
                <Textarea
                  value={form.notes}
                  onChange={(event) => updateForm('notes', event.target.value)}
                  rows={5}
                  placeholder={NOTES_PLACEHOLDER}
                />
                <ul className="grid gap-x-4 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-2">
                  {NOTE_TOPICS.map((topic) => (
                    <li key={topic.label}>
                      <span className="font-medium text-foreground/80">{topic.label}:</span> {topic.hint.toLowerCase()}
                    </li>
                  ))}
                </ul>
              </div>
              {!canApprove ? (
                <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:border-amber-900 dark:text-amber-200">
                  <Clock className="h-4 w-4 shrink-0" />
                  The lead goes for approval after you save it, and becomes active once it is approved.
                </p>
              ) : null}
            </div>
            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" className="rounded-xl" disabled={isSaving} onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="rounded-xl" disabled={isSaving}>
                {isSaving ? 'Saving...' : canApprove ? (editingLead ? 'Update lead' : 'Save lead') : 'Submit for approval'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(viewingLead)} onOpenChange={(open) => !open && setViewingLead(null)}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
          {viewingLead ? (
            <>
              <DialogHeader>
                <DialogTitle>{viewingLead.shopName}</DialogTitle>
                <DialogDescription>
                  {businessTypeLabels[viewingLead.businessType]} · visited by {viewingLead.createdByName || '-'} on{' '}
                  {formatDate(viewingLead.createdAt)}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                {leadStatus(viewingLead) !== 'approved' ? (
                  <div
                    className={cn(
                      'rounded-xl border px-3 py-2',
                      leadStatus(viewingLead) === 'pending'
                        ? 'border-amber-200 bg-amber-500/10 text-amber-800 dark:border-amber-900 dark:text-amber-200'
                        : 'border-rose-200 bg-rose-500/10 text-rose-800 dark:border-rose-900 dark:text-rose-200'
                    )}
                  >
                    {leadStatus(viewingLead) === 'pending'
                      ? 'Awaiting approval: this lead is not active yet.'
                      : `Rejected by ${viewingLead.reviewedByName || 'an approver'}${viewingLead.rejectionReason ? `: ${viewingLead.rejectionReason}` : '.'}`}
                  </div>
                ) : viewingLead.reviewedByName ? (
                  <p className="text-xs text-muted-foreground">
                    Approved by {viewingLead.reviewedByName}
                    {viewingLead.reviewedAt ? ` on ${formatDate(viewingLead.reviewedAt)}` : ''}
                  </p>
                ) : null}
                <div className="grid gap-3 sm:grid-cols-2">
                  <p>
                    <span className="text-muted-foreground">Owner: </span>
                    {viewingLead.ownerName || '-'}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Zone: </span>
                    {zoneName(viewingLead.zoneId)}
                    {viewingLead.area ? ` · ${viewingLead.area}` : ''}
                  </p>
                  <div className="flex items-start gap-2">
                    <Phone className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="flex flex-col">
                      {leadPhones(viewingLead).length
                        ? leadPhones(viewingLead).map((number) => (
                            <a key={`vp-${number}`} href={`tel:${number}`} className="hover:underline">
                              {number}
                            </a>
                          ))
                        : '-'}
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="flex flex-col">
                      {leadWhatsapps(viewingLead).length
                        ? leadWhatsapps(viewingLead).map((number) => (
                            <a
                              key={`vw-${number}`}
                              href={`https://wa.me/${number.replace(/\D/g, '')}`}
                              target="_blank"
                              rel="noreferrer"
                              className="hover:underline"
                            >
                              {number}
                            </a>
                          ))
                        : '-'}
                    </div>
                  </div>
                  <p className="flex items-center gap-2 sm:col-span-2">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    {viewingLead.address || '-'}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Reputation: </span>
                    {viewingLead.reputation || '-'}
                  </p>
                  <p>
                    <span className="text-muted-foreground">Potential: </span>
                    <span className={cn('inline-flex rounded-full border px-3 py-0.5 text-xs font-medium', potentialToneClass(viewingLead.potential))}>
                      {potentialLabels[viewingLead.potential]}
                    </span>
                  </p>
                </div>
                {viewingLead.notes ? <p className="whitespace-pre-wrap rounded-xl bg-muted/40 p-3">{viewingLead.notes}</p> : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  {(
                    [
                      ['bannerPhoto', viewingLead.bannerPhotoUrl],
                      ['visitingCard', viewingLead.visitingCardUrl],
                    ] as const
                  ).map(([key, url]) => (
                    <div key={key} className="space-y-2">
                      <p className="text-muted-foreground">{photoLabels[key]}</p>
                      {url ? (
                        <a href={url} target="_blank" rel="noreferrer">
                          <img src={url} alt={photoLabels[key]} className="w-full rounded-xl border border-border/70 object-cover" />
                        </a>
                      ) : (
                        <p>-</p>
                      )}
                    </div>
                  ))}
                </div>
                {canApprove && leadStatus(viewingLead) === 'pending' ? (
                  <div className="flex justify-end gap-3 border-t border-border/70 pt-4">
                    <Button
                      variant="outline"
                      className="rounded-xl text-destructive hover:text-destructive"
                      disabled={isReviewing}
                      onClick={() => openRejectDialog(viewingLead)}
                    >
                      Reject
                    </Button>
                    <Button className="rounded-xl" disabled={isReviewing} onClick={() => void handleApprove(viewingLead)}>
                      <Check className="mr-1 h-4 w-4" />
                      Approve lead
                    </Button>
                  </div>
                ) : null}
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(rejectingLead)} onOpenChange={(open) => !open && setRejectingLead(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject lead</DialogTitle>
            <DialogDescription>
              {rejectingLead?.shopName} will not be added. The officer who submitted it sees the reason.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReject} className="space-y-4">
            <Textarea
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              rows={3}
              placeholder="Why is this lead rejected?"
              required
            />
            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" className="rounded-xl" disabled={isReviewing} onClick={() => setRejectingLead(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" className="rounded-xl" disabled={isReviewing || !rejectReason.trim()}>
                Reject lead
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </AdminShell>
  )
}
