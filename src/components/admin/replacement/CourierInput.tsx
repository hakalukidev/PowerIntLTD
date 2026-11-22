"use client"

import { useMemo, useState } from 'react'

import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'

/** Courier services offered as suggestions on the replacement and return forms. */
export const COURIER_SUGGESTIONS = [
  'Sundarban Courier Service',
  'SA Paribahan',
  'Janani Express',
  'Korotoa Courier Service',
  'Continental Courier Service',
  'Raj Courier Service',
  'Steadfast Courier',
  'Pathao Courier',
  'RedX',
]

const NONE = '__none__'
const OTHER = '__other__'

/**
 * Pick a courier from the suggestions, or choose "Other" and type any name.
 * Names already used on earlier forms are offered too, so a custom courier only needs typing once.
 */
export function CourierInput({ value, onChange, used = [] }: { value: string; onChange: (value: string) => void; used?: string[] }) {
  const options = useMemo(() => {
    const names = [...COURIER_SUGGESTIONS]
    used.forEach((name) => {
      const trimmed = name?.trim()
      if (trimmed && !names.some((item) => item.toLowerCase() === trimmed.toLowerCase())) names.push(trimmed)
    })
    return names
  }, [used])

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
