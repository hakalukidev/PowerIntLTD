import type { ComboboxOption } from '@/components/ui/combobox'
import type { CustomerRecord, ProductRecord, SupplierRecord } from '@/lib/erp/types'
import { partyCode } from '@/lib/erp/utils'

const byName = <T extends { name: string }>(items: T[]) => [...items].sort((left, right) => left.name.localeCompare(right.name))

/** Dealers by name, as "Name (code)" with their phone underneath. */
export function toDealerOptions(customers: CustomerRecord[]): ComboboxOption[] {
  return byName(customers).map((item) => ({ value: item.id, label: `${item.name} (${partyCode(item)})`, sublabel: item.phone }))
}

/** Suppliers by name, as "Name (code)" with company and phone underneath. */
export function toSupplierOptions(suppliers: SupplierRecord[]): ComboboxOption[] {
  return byName(suppliers).map((item) => ({
    value: item.id,
    label: `${item.name} (${partyCode(item)})`,
    sublabel: [item.company, item.phone].filter(Boolean).join(' · '),
  }))
}

/** Products by name, with brand and SKU underneath. */
export function toProductOptions(products: ProductRecord[]): ComboboxOption[] {
  return byName(products).map((item) => ({ value: item.id, label: item.name, sublabel: [item.brand, item.sku].filter(Boolean).join(' · ') }))
}
