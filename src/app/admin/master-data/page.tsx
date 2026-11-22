"use client"

import { useMemo, useState, type FormEvent } from 'react'
import { Boxes, ListChecks, MapPinned, Pencil, Plus, Search, Settings2, Trash2, Truck, X } from 'lucide-react'

import { AdminShell } from '@/components/admin/AdminShell'
import { ZoneManagerDialog } from '@/components/admin/credit-sheet/ZoneManagerDialog'
import { QuickCreateProductDialog } from '@/components/admin/quick-create/QuickCreateProductDialog'
import { OrderStatusBadge, OrderStatusesDialog } from '@/components/admin/sales/OrderStatusesDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { DEFAULT_COURIER_COMPANIES, getCourierCompanies } from '@/lib/erp/masterData'
import { useERP } from '@/lib/erp/provider'
import type { ProductRecord, ZoneArea, ZoneRecord } from '@/lib/erp/types'
import { getOrderStatuses, toArray, userRoleIds } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'

type TabKey = 'products' | 'couriers' | 'statuses' | 'zones'

const TABS: Array<{ key: TabKey; label: string; icon: typeof Boxes }> = [
  { key: 'products', label: 'Products', icon: Boxes },
  { key: 'couriers', label: 'Courier companies', icon: Truck },
  { key: 'statuses', label: 'Statuses', icon: ListChecks },
  { key: 'zones', label: 'Zones & sub-zones', icon: MapPinned },
]

const sameName = (left: string, right: string) => left.trim().toLowerCase() === right.trim().toLowerCase()

function errorText(reason: unknown, fallback: string) {
  return reason instanceof Error ? reason.message : fallback
}

function Feedback({ message, tone = 'info' }: { message: string | null; tone?: 'info' | 'error' }) {
  if (!message) return null
  return (
    <p
      className={cn(
        'rounded-xl border p-3 text-sm',
        tone === 'error'
          ? 'border-rose-200 bg-rose-500/10 text-rose-700 dark:border-rose-900 dark:text-rose-300'
          : 'border-primary/20 bg-primary/5 text-primary'
      )}
    >
      {message}
    </p>
  )
}

/* ------------------------------------------------------------------ Products */

type ProductForm = { name: string; brand: string; category: string; sku: string }

function ProductsPanel() {
  const { data, saveProduct, hasPermission } = useERP()
  const canCreate = hasPermission('inventory.create')
  const canEdit = hasPermission('inventory.edit')
  const products = useMemo(() => toArray(data?.products).sort((left, right) => left.name.localeCompare(right.name)), [data?.products])
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<ProductRecord | null>(null)
  const [form, setForm] = useState<ProductForm>({ name: '', brand: '', category: '', sku: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  const brands = useMemo(() => Array.from(new Set(products.map((product) => product.brand).filter(Boolean))).sort(), [products])
  const categories = useMemo(() => Array.from(new Set(products.map((product) => product.category).filter(Boolean))).sort(), [products])
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return products
    return products.filter((product) => [product.name, product.sku, product.brand, product.category].join(' ').toLowerCase().includes(normalized))
  }, [products, query])

  function startEdit(product: ProductRecord) {
    setEditing(product)
    setForm({ name: product.name, brand: product.brand ?? '', category: product.category ?? '', sku: product.sku ?? '' })
    setError(null)
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editing) return
    const name = form.name.trim()
    if (products.some((product) => product.id !== editing.id && sameName(product.name, name))) {
      setError(`Another product is already called "${name}".`)
      return
    }
    setBusy(true)
    setError(null)
    try {
      // Only the identity fields change; prices, stock settings and the rest are kept as they are.
      await saveProduct(
        {
          name,
          brand: form.brand,
          category: form.category,
          sku: form.sku,
          serialNumber: editing.serialNumber,
          warrantyMonths: editing.warrantyMonths,
          warehouseId: editing.warehouseId,
          supplierId: editing.supplierId,
          purchasePrice: editing.purchasePrice,
          sellingPrice: editing.sellingPrice,
          wholesalePrice: editing.wholesalePrice,
          minStock: editing.minStock,
          maxStock: editing.maxStock,
          description: editing.description,
          imageUrl: editing.imageUrl,
          imagePublicId: editing.imagePublicId,
        },
        editing.id
      )
      setFeedback(`Updated ${name}. Every form, list and report now shows the new details.`)
      setEditing(null)
    } catch (reason) {
      setError(errorText(reason, 'Unable to update the product.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="border-border/70 shadow-sm">
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
        <div>
          <CardTitle>Products</CardTitle>
          <CardDescription>
            Add products and keep their names, brands and categories up to date. Prices and stock stay in Inventory.
          </CardDescription>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(event) => setQuery(event.target.value)} className="pl-9" placeholder="Search name, SKU, brand..." />
          </div>
          {canCreate ? (
            <Button className="gap-2" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" />
              Add product
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <Feedback message={feedback} />
        <div className="overflow-x-auto rounded-2xl border border-border/70">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>Product name</TableHead>
                <TableHead>SKU / model</TableHead>
                <TableHead>Brand</TableHead>
                <TableHead>Category</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead className="text-right">Stock</TableHead>
                {canEdit ? <TableHead className="text-right">Edit</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((product) => (
                <TableRow key={product.id}>
                  <TableCell className="font-medium">{product.name}</TableCell>
                  <TableCell>{product.sku || '—'}</TableCell>
                  <TableCell>{product.brand || '—'}</TableCell>
                  <TableCell>{product.category || '—'}</TableCell>
                  <TableCell>{data?.suppliers[product.supplierId]?.name ?? '—'}</TableCell>
                  <TableCell className="text-right tabular-nums">{product.stockQty}</TableCell>
                  {canEdit ? (
                    <TableCell className="text-right">
                      <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => startEdit(product)} aria-label={`Edit ${product.name}`}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={canEdit ? 7 : 6} className="h-24 text-center text-muted-foreground">
                    {products.length ? 'No products match the search.' : 'No products yet.'}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">{products.length.toLocaleString('en-BD')} products in total.</p>
      </CardContent>

      <QuickCreateProductDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(productId) => setFeedback(`Added ${data?.products[productId]?.name ?? 'the product'}. It can now be picked everywhere in the ERP.`)}
      />

      <Dialog open={Boolean(editing)} onOpenChange={(open) => (open ? null : setEditing(null))}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit product</DialogTitle>
            <DialogDescription>The change shows everywhere the product is listed or picked.</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={handleSave}>
            <Feedback message={error} tone="error" />
            <label className="block space-y-2">
              <span className="text-sm font-medium">
                Product name<span className="ml-0.5 text-rose-500">*</span>
              </span>
              <Input value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} required />
            </label>
            <label className="block space-y-2">
              <span className="text-sm font-medium">
                SKU / model code<span className="ml-0.5 text-rose-500">*</span>
              </span>
              <Input value={form.sku} onChange={(event) => setForm((current) => ({ ...current, sku: event.target.value }))} required />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2">
                <span className="text-sm font-medium">Brand</span>
                <Input list="master-brand-options" value={form.brand} onChange={(event) => setForm((current) => ({ ...current, brand: event.target.value }))} />
                <datalist id="master-brand-options">
                  {brands.map((brand) => (
                    <option key={brand} value={brand} />
                  ))}
                </datalist>
              </label>
              <label className="block space-y-2">
                <span className="text-sm font-medium">Category</span>
                <Input
                  list="master-category-options"
                  value={form.category}
                  onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))}
                />
                <datalist id="master-category-options">
                  {categories.map((category) => (
                    <option key={category} value={category} />
                  ))}
                </datalist>
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Saving...' : 'Save changes'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

/* ------------------------------------------------------------ Courier companies */

function CouriersPanel({ isAdmin }: { isAdmin: boolean }) {
  const { data, updateSettings } = useERP()
  const companies = getCourierCompanies(data?.settings)
  const usage = useMemo(() => {
    const counts = new Map<string, number>()
    toArray(data?.couriers).forEach((courier) => {
      const key = courier.courierName?.trim().toLowerCase()
      if (key) counts.set(key, (counts.get(key) ?? 0) + 1)
    })
    return counts
  }, [data?.couriers])
  const [draft, setDraft] = useState('')
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(next: string[]) {
    setBusy(true)
    setError(null)
    try {
      await updateSettings({ courierCompanies: next })
      return true
    } catch (reason) {
      setError(errorText(reason, 'Unable to save courier companies.'))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draft.trim()
    if (!name) return
    if (companies.some((company) => sameName(company, name))) {
      setError(`"${name}" is already in the list.`)
      return
    }
    if (await save([...companies, name])) setDraft('')
  }

  async function handleRename(index: number) {
    const name = editDraft.trim()
    if (!name) return
    if (companies.some((company, position) => position !== index && sameName(company, name))) {
      setError(`"${name}" is already in the list.`)
      return
    }
    if (await save(companies.map((company, position) => (position === index ? name : company)))) setEditingIndex(null)
  }

  async function handleRemove(index: number) {
    if (!window.confirm(`Remove ${companies[index]} from the courier list? Earlier records keep the name.`)) return
    await save(companies.filter((_, position) => position !== index))
  }

  return (
    <Card className="border-border/70 shadow-sm">
      <CardHeader>
        <CardTitle>Courier companies</CardTitle>
        <CardDescription>
          Offered on every courier field: Courier Update, Replacement, Replacement Return, Supplier returns and order approvals.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Feedback message={error} tone="error" />
        {!isAdmin ? <Feedback message="Only an admin can change the courier list." /> : null}
        {isAdmin ? (
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={handleAdd}>
            <Input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="New courier company name" className="sm:max-w-sm" />
            <Button type="submit" className="gap-2" disabled={busy || !draft.trim()}>
              <Plus className="h-4 w-4" />
              Add courier
            </Button>
          </form>
        ) : null}
        <div className="overflow-x-auto rounded-2xl border border-border/70">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>Courier company</TableHead>
                <TableHead className="text-right">Shipments</TableHead>
                {isAdmin ? <TableHead className="text-right">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {companies.map((company, index) => (
                <TableRow key={`${company}-${index}`}>
                  <TableCell className="font-medium">
                    {editingIndex === index ? (
                      <form
                        className="flex gap-2"
                        onSubmit={(event) => {
                          event.preventDefault()
                          void handleRename(index)
                        }}
                      >
                        <Input autoFocus value={editDraft} onChange={(event) => setEditDraft(event.target.value)} className="h-8 max-w-xs" />
                        <Button type="submit" size="sm" disabled={busy}>
                          Save
                        </Button>
                        <Button type="button" size="sm" variant="ghost" onClick={() => setEditingIndex(null)}>
                          Cancel
                        </Button>
                      </form>
                    ) : (
                      company
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{usage.get(company.trim().toLowerCase()) ?? 0}</TableCell>
                  {isAdmin ? (
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => {
                            setEditingIndex(index)
                            setEditDraft(company)
                            setError(null)
                          }}
                          aria-label={`Rename ${company}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive"
                          onClick={() => void handleRemove(index)}
                          disabled={busy}
                          aria-label={`Remove ${company}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
              {companies.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={isAdmin ? 3 : 2} className="h-24 text-center text-muted-foreground">
                    No courier companies. Add one above.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
        {isAdmin && !data?.settings.courierCompanies ? (
          <p className="text-xs text-muted-foreground">
            Showing the {DEFAULT_COURIER_COMPANIES.length} starting couriers. Your first change saves them as your own list.
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------ Statuses */

function StatusesPanel({ isAdmin }: { isAdmin: boolean }) {
  const { data } = useERP()
  const statuses = useMemo(() => getOrderStatuses(data?.settings), [data?.settings])
  const usage = useMemo(() => {
    const counts = new Map<string, number>()
    toArray(data?.orders).forEach((order) => counts.set(order.status, (counts.get(order.status) ?? 0) + 1))
    return counts
  }, [data?.orders])
  const [open, setOpen] = useState(false)

  return (
    <Card className="border-border/70 shadow-sm">
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
        <div>
          <CardTitle>Order statuses</CardTitle>
          <CardDescription>
            The workflow steps used on orders, sales, approvals and reports. Add, rename, recolour, reorder or remove them here.
          </CardDescription>
        </div>
        {isAdmin ? (
          <Button className="gap-2" onClick={() => setOpen(true)}>
            <Settings2 className="h-4 w-4" />
            Manage statuses
          </Button>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {!isAdmin ? <Feedback message="Only an admin can change statuses." /> : null}
        <div className="overflow-x-auto rounded-2xl border border-border/70">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="w-12">#</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Behaviour</TableHead>
                <TableHead className="text-right">Orders</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {statuses.map((status, index) => (
                <TableRow key={status.id}>
                  <TableCell className="tabular-nums text-muted-foreground">{index + 1}</TableCell>
                  <TableCell>
                    <OrderStatusBadge status={status.id} />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {[status.isFinal && 'Closes the order', status.isDelivered && 'Marks delivered', status.isCancelled && 'Cancels & frees stock']
                      .filter(Boolean)
                      .join(' · ') || 'Open step'}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{usage.get(status.id) ?? 0}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
      {isAdmin ? <OrderStatusesDialog open={open} onOpenChange={setOpen} /> : null}
    </Card>
  )
}

/* -------------------------------------------------------- Zones & sub-zones */

function ZoneRow({ zone, canEdit }: { zone: ZoneRecord; canEdit: boolean }) {
  const { data, saveZone } = useERP()
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function saveThanas(thanas: ZoneArea[]) {
    setBusy(true)
    setError(null)
    try {
      await saveZone({ name: zone.name, thanas, districts: zone.districts, managerIds: zone.managerIds }, zone.id)
      return true
    } catch (reason) {
      setError(errorText(reason, 'Unable to save the sub-zone.'))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draft.trim()
    if (!name) return
    if (zone.thanas.some((area) => sameName(area.thana, name))) {
      setError(`${zone.name} already has "${name}".`)
      return
    }
    const owner = toArray(data?.zones).find((other) => other.id !== zone.id && other.thanas.some((area) => sameName(area.thana, name)))
    if (owner && !window.confirm(`"${name}" is already a sub-zone of ${owner.name}. Add it to ${zone.name} too?`)) return
    if (await saveThanas([...zone.thanas, { district: '', thana: name }])) setDraft('')
  }

  async function handleRemove(area: ZoneArea) {
    if (!window.confirm(`Remove sub-zone ${area.thana} from ${zone.name}?`)) return
    await saveThanas(zone.thanas.filter((item) => !(item.thana === area.thana && item.district === area.district)))
  }

  return (
    <TableRow className="align-top">
      <TableCell className="font-medium">{zone.name}</TableCell>
      <TableCell className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {zone.thanas.map((area) => (
            <span key={`${area.district}|${area.thana}`} className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/40 px-2.5 py-0.5 text-xs">
              {area.thana}
              {canEdit ? (
                <button
                  type="button"
                  className="rounded-full text-muted-foreground hover:text-destructive"
                  onClick={() => void handleRemove(area)}
                  disabled={busy}
                  aria-label={`Remove ${area.thana}`}
                >
                  <X className="h-3 w-3" />
                </button>
              ) : null}
            </span>
          ))}
          {zone.thanas.length === 0 ? <span className="text-xs text-muted-foreground">No sub-zones yet</span> : null}
        </div>
        {canEdit ? (
          <form className="flex max-w-sm gap-2" onSubmit={handleAdd}>
            <Input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Add sub-zone" className="h-8" />
            <Button type="submit" size="sm" variant="outline" className="h-8 gap-1" disabled={busy || !draft.trim()}>
              <Plus className="h-3.5 w-3.5" />
              Add
            </Button>
          </form>
        ) : null}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </TableCell>
      <TableCell className="text-right tabular-nums">{zone.thanas.length}</TableCell>
      <TableCell className="text-right tabular-nums">{zone.managerIds.length}</TableCell>
    </TableRow>
  )
}

function ZonesPanel() {
  const { data, hasPermission } = useERP()
  const canCreate = hasPermission('zones.create')
  const canEdit = hasPermission('zones.edit')
  const zones = useMemo(() => toArray(data?.zones).sort((left, right) => left.name.localeCompare(right.name)), [data?.zones])
  const [dialog, setDialog] = useState<{ newZone: boolean } | null>(null)

  return (
    <Card className="border-border/70 shadow-sm">
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
        <div>
          <CardTitle>Zones & sub-zones</CardTitle>
          <CardDescription>
            Zones and their sub-zones feed dealer forms, zone prices, the credit sheet, damage reports and every zone filter.
          </CardDescription>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          {canEdit ? (
            <Button variant="outline" className="gap-2" onClick={() => setDialog({ newZone: false })}>
              <Settings2 className="h-4 w-4" />
              Rename / managers
            </Button>
          ) : null}
          {canCreate ? (
            <Button className="gap-2" onClick={() => setDialog({ newZone: true })}>
              <Plus className="h-4 w-4" />
              New zone
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto rounded-2xl border border-border/70">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead>Zone</TableHead>
                <TableHead>Sub-zones</TableHead>
                <TableHead className="text-right">Sub-zones</TableHead>
                <TableHead className="text-right">Managers</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {zones.map((zone) => (
                <ZoneRow key={zone.id} zone={zone} canEdit={canEdit} />
              ))}
              {zones.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="h-24 text-center text-muted-foreground">
                    No zones yet.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
      </CardContent>
      {dialog ? (
        <ZoneManagerDialog open startWithNewZone={dialog.newZone} onOpenChange={(open) => (open ? null : setDialog(null))} />
      ) : null}
    </Card>
  )
}

/* ---------------------------------------------------------------------- Page */

export default function MasterDataPage() {
  const { data, currentUser } = useERP()
  const isAdmin = currentUser ? userRoleIds(currentUser).includes('admin') : false
  const [tab, setTab] = useState<TabKey>('products')

  const counts: Record<TabKey, number> = {
    products: toArray(data?.products).length,
    couriers: getCourierCompanies(data?.settings).length,
    statuses: getOrderStatuses(data?.settings).length,
    zones: toArray(data?.zones).length,
  }

  return (
    <AdminShell active="Central Management">
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Central Management</h1>
          <p className="text-sm text-muted-foreground">
            The common data the whole ERP uses, managed in one place. A change here shows up straight away in every form, table and filter.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" role="tablist">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                'flex items-center gap-3 rounded-2xl border p-3 text-left transition-colors',
                tab === key ? 'border-primary bg-primary/5' : 'border-border/70 hover:bg-muted/40'
              )}
            >
              <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', tab === key ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{label}</span>
                <span className="block text-xs text-muted-foreground tabular-nums">{counts[key].toLocaleString('en-BD')}</span>
              </span>
            </button>
          ))}
        </div>

        {tab === 'products' ? <ProductsPanel /> : null}
        {tab === 'couriers' ? <CouriersPanel isAdmin={isAdmin} /> : null}
        {tab === 'statuses' ? <StatusesPanel isAdmin={isAdmin} /> : null}
        {tab === 'zones' ? <ZonesPanel /> : null}
      </div>
    </AdminShell>
  )
}
