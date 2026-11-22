import type { SettingsRecord } from './types'

/** Courier companies offered until an admin saves their own list in Central Management. */
export const DEFAULT_COURIER_COMPANIES = [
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

/** The courier companies every courier field in the ERP offers: the admin's list, or the defaults until one is saved. */
export function getCourierCompanies(settings?: Pick<SettingsRecord, 'courierCompanies'> | null) {
  return settings?.courierCompanies ?? DEFAULT_COURIER_COMPANIES
}

/** The managed list first, then any other names `used` on earlier records (deduplicated, case-insensitive). */
export function courierNameOptions(settings: Pick<SettingsRecord, 'courierCompanies'> | null | undefined, used: Array<string | undefined> = []) {
  const names = [...getCourierCompanies(settings)]
  used.forEach((name) => {
    const trimmed = name?.trim()
    if (trimmed && !names.some((item) => item.toLowerCase() === trimmed.toLowerCase())) names.push(trimmed)
  })
  return names
}
