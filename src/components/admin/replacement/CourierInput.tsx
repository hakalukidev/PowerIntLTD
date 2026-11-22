"use client"

import { useMemo, useState } from 'react'

import { Input } from '@/components/ui/input'
import { useERP } from '@/lib/erp/provider'
import { courierNameOptions, DEFAULT_COURIER_COMPANIES } from '@/lib/erp/masterData'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** @deprecated Use the managed list (`getCourierCompanies`) instead. */
export const COURIER_SUGGESTIONS = DEFAULT_COURIER_COMPANIES

const NONE = '__none__'
const OTHER = '__other__'

/**
 * Pick a courier from the managed courier companies, or choose "Other" and type any name.
 * Names already used on earlier forms are offered too, so a custom courier only needs typing once.
 */
export function CourierInput({ value, onChange, used = [] }: { value: string; onChange: (value: string) => void; used?: string[] }) {
  const { data } = useERP()
  // The courier companies managed in Central Management, then names used on earlier forms.
  const options = useMemo(() => courierNameOptions(data?.settings, used), [data?.settings, used])

  const known = options.includes(value)
  const [typing, setTyping] = useState(() => Boolean(value) && !known)
  const selectValue = typing ? OTHER : value ? (known ? value : OTHER) : NONE

  return (
    <div className="space-y-2">
      <Select
        value={selectValue}
        onValueChange={(next) => {
          if (next === OTHER) {
            setTyping(true)
            onChange('')
          } else {
            setTyping(false)
            onChange(next === NONE ? '' : next)
          }
        }}
      >
        <SelectTrigger>
          <SelectValue placeholder="Select courier" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No courier</SelectItem>
          {options.map((name) => (
            <SelectItem key={name} value={name}>
              {name}
            </SelectItem>
          ))}
          <SelectItem value={OTHER}>Other / Custom courier name…</SelectItem>
        </SelectContent>
      </Select>
      {typing || (value && !known) ? (
        <Input autoFocus value={value} onChange={(event) => onChange(event.target.value)} placeholder="Type the courier name" aria-label="Custom courier name" />
      ) : null}
    </div>
  )
}
