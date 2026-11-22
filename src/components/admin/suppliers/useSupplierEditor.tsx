"use client"

import { useState } from 'react'

import { SupplierDetailsDialog, SupplierFormDialog } from '@/components/admin/suppliers/SupplierDialogs'
import { useERP } from '@/lib/erp/provider'
import type { SupplierRecord } from '@/lib/erp/types'

/**
 * The add / edit / view / delete flow every supplier list shares: the form and details dialogs,
 * their open state, and the feedback line shown after a change. Render `dialogs` once in the page.
 */
export function useSupplierEditor() {
  const { data, deleteSupplier, changesNeedApproval, hasPermission } = useERP()
  const canEdit = hasPermission('suppliers.edit')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingSupplier, setEditingSupplier] = useState<SupplierRecord | null>(null)
  const [formKey, setFormKey] = useState(0)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [viewingSupplierId, setViewingSupplierId] = useState<string | null>(null)
  const viewingSupplier = viewingSupplierId ? (data?.suppliers[viewingSupplierId] ?? null) : null

  function openFormDialog(supplier: SupplierRecord | null) {
    setEditingSupplier(supplier)
    setFormKey((key) => key + 1)
    setFeedback(null)
    setViewingSupplierId(null)
    setDialogOpen(true)
  }

  const openCreateDialog = () => openFormDialog(null)
  const openEditDialog = (supplier: SupplierRecord) => openFormDialog(supplier)

  async function handleDelete(supplier: SupplierRecord) {
    setFeedback(null)

    try {
      await deleteSupplier(supplier.id)
      setFeedback(
        changesNeedApproval ? `Deleting ${supplier.name} was sent for approval (Authorizer, then Chairman).` : `${supplier.name} removed from supplier list.`
      )
    } catch (reason) {
      setFeedback(reason instanceof Error ? reason.message : 'Unable to delete supplier.')
    }
  }

  const dialogs = (
    <>
      <SupplierFormDialog key={formKey} open={dialogOpen} onOpenChange={setDialogOpen} supplier={editingSupplier} onSaved={setFeedback} />
      <SupplierDetailsDialog
        supplier={viewingSupplier}
        onOpenChange={(open) => (open ? null : setViewingSupplierId(null))}
        onEdit={canEdit ? openEditDialog : () => undefined}
      />
    </>
  )

  return { feedback, setFeedback, setViewingSupplierId, openCreateDialog, openEditDialog, handleDelete, dialogs }
}
