"use client"

import { useState } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { formatCurrency } from '@/lib/erp/utils'
import { cn } from '@/lib/utils'

export type PieSlice = { key: string; label: string; value: number }

/**
 * Categorical slots, in fixed order. Light mode uses the app's --chart-1…5 steps; dark mode uses the same hues
 * stepped into the dark lightness band (all validated for colour-blind separation against the card surface).
 * "Other" is a neutral grey, never a sixth hue.
 */
const SLOT_CLASSES =
  '[--pie-1:#1c925b] [--pie-2:#3077e8] [--pie-3:#f58c14] [--pie-4:#9252e0] [--pie-5:#e2365e] [--pie-other:#94a3b8] ' +
  'dark:[--pie-1:#279b65] dark:[--pie-2:#4786eb] dark:[--pie-3:#d0700a] dark:[--pie-4:#a26ae7] dark:[--pie-5:#e64c70] dark:[--pie-other:#64748b]'

export const PIE_MAX_SLICES = 5

function sliceColor(slice: PieSlice, index: number) {
  return slice.key === 'other' ? 'var(--pie-other)' : `var(--pie-${(index % PIE_MAX_SLICES) + 1})`
}

function percent(value: number, total: number) {
  if (!total) return '0%'
  const share = (value / total) * 100
  return `${share < 10 && share > 0 ? share.toFixed(1) : Math.round(share)}%`
}

/** Keeps the largest slices and folds the rest into "Other", so there are never more hues than slots. */
export function foldSlices(slices: PieSlice[], max = PIE_MAX_SLICES): PieSlice[] {
  const sorted = slices.filter((slice) => slice.value > 0).sort((left, right) => right.value - left.value)
  if (sorted.length <= max) return sorted
  const kept = sorted.slice(0, max - 1)
  const rest = sorted.slice(max - 1).reduce((sum, slice) => sum + slice.value, 0)
  return [...kept, { key: 'other', label: `Other (${sorted.length - kept.length})`, value: rest }]
}

/** A donut with the total in the middle and, beside it, every slice's amount and share. */
export function FinancePieChart({
  title,
  description,
  slices,
  currency,
  emptyText = 'No data for this period.',
}: {
  title: string
  description: string
  slices: PieSlice[]
  currency?: string
  emptyText?: string
}) {
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const shown = slices.filter((slice) => slice.value > 0)
  const total = shown.reduce((sum, slice) => sum + slice.value, 0)
  const active = shown.find((slice) => slice.key === activeKey)

  return (
    <Card className={cn('border-border/70 shadow-sm', SLOT_CLASSES)}>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
        <div className="relative h-44 w-44 shrink-0" role="img" aria-label={`${title}: ${shown.map((slice) => `${slice.label} ${percent(slice.value, total)}`).join(', ') || emptyText}`}>
          {total > 0 ? (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={shown}
                  dataKey="value"
                  nameKey="label"
                  innerRadius="62%"
                  outerRadius="100%"
                  paddingAngle={0}
                  startAngle={90}
                  endAngle={-270}
                  stroke="hsl(var(--card))"
                  strokeWidth={2}
                  isAnimationActive={false}
                  onMouseEnter={(_, index) => setActiveKey(shown[index]?.key ?? null)}
                  onMouseLeave={() => setActiveKey(null)}
                >
                  {shown.map((slice, index) => (
                    <Cell
                      key={slice.key}
                      fill={sliceColor(slice, index)}
                      opacity={activeKey && activeKey !== slice.key ? 0.45 : 1}
                    />
                  ))}
                </Pie>
                <Tooltip
                  cursor={false}
                  content={({ active: isActive, payload }) => {
                    const item = isActive ? (payload?.[0]?.payload as PieSlice | undefined) : undefined
                    if (!item) return null
                    return (
                      <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
                        <p className="font-medium">{item.label}</p>
                        <p className="mt-0.5 tabular-nums">
                          {formatCurrency(item.value, currency)} · {percent(item.value, total)}
                        </p>
                      </div>
                    )
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full w-full rounded-full border-[14px] border-muted" />
          )}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center">
            <span className="text-[11px] text-muted-foreground">{active ? active.label : 'Total'}</span>
            <span className="break-all text-sm font-semibold tabular-nums">{formatCurrency(active ? active.value : total, currency)}</span>
            {active ? <span className="text-[11px] text-muted-foreground tabular-nums">{percent(active.value, total)}</span> : null}
          </div>
        </div>

        <div className="w-full min-w-0 flex-1">
          {total > 0 ? (
            <ul className="space-y-1">
              {shown.map((slice, index) => (
                <li
                  key={slice.key}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors',
                    activeKey === slice.key && 'bg-muted'
                  )}
                  onMouseEnter={() => setActiveKey(slice.key)}
                  onMouseLeave={() => setActiveKey(null)}
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: sliceColor(slice, index) }} aria-hidden />
                  <span className="min-w-0 flex-1 truncate" title={slice.label}>
                    {slice.label}
                  </span>
                  <span className="shrink-0 tabular-nums">{formatCurrency(slice.value, currency)}</span>
                  <span className="w-12 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{percent(slice.value, total)}</span>
                </li>
              ))}
              <li className="mt-1 flex items-center gap-2 border-t border-border/70 px-2 pt-2 text-sm font-semibold">
                <span className="flex-1">Total</span>
                <span className="tabular-nums">{formatCurrency(total, currency)}</span>
                <span className="w-12 text-right text-xs text-muted-foreground">100%</span>
              </li>
            </ul>
          ) : (
            <p className="text-center text-sm text-muted-foreground sm:text-left">{emptyText}</p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
