"use client"

import { useId, useMemo } from 'react'

import { Input } from '@/components/ui/input'
import { courierNameOptions } from '@/lib/erp/masterData'
import { useERP } from '@/lib/erp/provider'

/** A free-text courier field that suggests the courier companies managed in Central Management. */
export function CourierNameInput({
  value,
  onChange,
  used = [],
  placeholder = 'Select or type a courier',
  required,
}: {
  value: string
  onChange: (value: string) => void
  /** Names from earlier records, suggested after the managed list. */
  used?: Array<string | undefined>
  placeholder?: string
  required?: boolean
}) {
  const { data } = useERP()
  const listId = useId()
  const options = useMemo(() => courierNameOptions(data?.settings, used), [data?.settings, used])

  return (
    <>
      <Input list={listId} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} required={required} autoComplete="off" />
      <datalist id={listId}>
        {options.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
    </>
  )
}
