import { cn } from '@/lib/utils'

export type Feedback = { tone: 'success' | 'error'; text: string } | null

/** The success or error message shown after a form is submitted. Renders nothing without feedback. */
export function FeedbackBanner({ feedback, className }: { feedback: Feedback; className?: string }) {
  if (!feedback) return null
  return (
    <p
      className={cn(
        'rounded-lg border px-4 py-3 text-sm',
        feedback.tone === 'success'
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
        className
      )}
    >
      {feedback.text}
    </p>
  )
}
