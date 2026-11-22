import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

/** `[label, value, note]` for one summary card. */
export type Metric = [label: string, value: string, note: string]

/** The row of summary cards at the top of a list page. `className` replaces the default grid. */
export function MetricCards({ metrics, className }: { metrics: Metric[]; className?: string }) {
  return (
    <div className={cn('grid grid-cols-2 gap-3 sm:gap-4', className ?? 'xl:grid-cols-4')}>
      {metrics.map(([label, value, note]) => (
        <Card key={label} className="border-border/70 shadow-sm">
          <CardContent className="p-4 sm:p-5">
            <p className="text-sm text-muted-foreground">{label}</p>
            <p className="mt-1.5 break-words text-lg font-semibold tracking-tight sm:mt-2 sm:text-2xl">{value}</p>
            <p className="mt-1 text-xs text-muted-foreground">{note}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
