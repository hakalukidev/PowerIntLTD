/** A form field's label, marked required with a red asterisk unless `optional`. */
export function FieldLabel({ text, optional }: { text: string; optional?: boolean }) {
  return (
    <p className="text-sm font-medium">
      {text}
      {optional ? <span className="ml-1 font-normal text-muted-foreground">(optional)</span> : <span className="ml-0.5 text-rose-500">*</span>}
    </p>
  )
}
